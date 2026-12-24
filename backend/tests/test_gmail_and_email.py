import base64
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import config
from app.database import Base
from app.models import Campaign, ContentItem, EmailContact, EmailSend, GmailConnection
from app.services import gmail


@pytest.fixture
def sqlite_db():
    engine = create_engine("sqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db = Session()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


def _seed_connected_gmail(db):
    conn = GmailConnection(
        id="default",
        account_email="sender@marketflow.test",
        sender_name="MarketFlow",
        access_token="tok-valid",
        refresh_token="ref-valid",
        token_expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
    )
    db.add(conn)
    db.commit()
    return conn


def _seed_email_item(db, *, status="Approved", subject=None, tags=None, text="Subject: Hello {{name}}\n\nWelcome from {{company}}!"):
    camp = Campaign(
        campaign_id="cmp-1",
        campaign_name="Test Camp",
        product_name="MarketFlow",
        product_description="Automation",
        target_audience="Founders",
        objective="Lead Generation",
        tone="Professional",
        channels=["Email"],
    )
    item = ContentItem(
        content_id="cnt-email-1",
        campaign_id="cmp-1",
        title="Launch Email",
        campaign_name="Test Camp",
        platform="Email",
        date="Dec 24, 2026",
        status=status,
        text=text,
        email_subject=subject,
        email_target_tags=tags or [],
    )
    db.add_all([camp, item])
    db.commit()
    db.refresh(item)
    return item


def test_email_and_tag_helpers():
    assert gmail.normalize_email("  Alice@Example.COM ") == "alice@example.com"
    assert gmail.is_valid_email("alice@example.com") is True
    assert gmail.is_valid_email("not-an-email") is False
    assert gmail.normalize_tags("leads, VIP; leads, q4 ") == ["leads", "VIP", "q4"]


def test_personalization_and_subject_extraction(sqlite_db):
    assert gmail.render_personalization("Hi {{name}} at {{company}}", name="Jiya", company="Acme") == "Hi Jiya at Acme"
    assert gmail.render_personalization("Hi {{name}} from {{company}}", name="", company="") == "Hi there from your team"

    item = _seed_email_item(sqlite_db)
    subj, body = gmail.extract_subject_and_body(item)
    assert subj == "Hello {{name}}"
    assert body == "Welcome from {{company}}!"

    subj2, body2 = gmail.extract_subject_and_body(item, override_subject="Custom Subj")
    assert subj2 == "Custom Subj"
    assert body2.startswith("Subject: Hello")


def test_unsubscribe_token_roundtrip_and_tamper():
    token = gmail.make_unsubscribe_token("ctc-abc123")
    assert gmail.verify_unsubscribe_token(token) == "ctc-abc123"
    assert gmail.verify_unsubscribe_token(token + "z") is None
    assert gmail.verify_unsubscribe_token("bad-token") is None


def test_mime_message_contains_unsubscribe_and_html():
    raw_b64 = gmail.build_raw_mime_message(
        sender_email="sender@example.com",
        sender_name="MarketFlow",
        to_email="lead@example.com",
        subject="Year-End Update",
        body_text="Line 1\n\nLine 2",
        unsubscribe_url="https://app.example.com/api/gmail/unsubscribe?token=abc",
    )
    decoded = base64.urlsafe_b64decode(raw_b64.encode()).decode("utf-8", errors="replace")
    assert "List-Unsubscribe: <https://app.example.com/api/gmail/unsubscribe?token=abc>" in decoded
    assert "text/plain" in decoded
    assert "text/html" in decoded
    assert "Unsubscribe" in decoded


def test_import_contacts_from_csv(sqlite_db):
    csv_text = (
        "email,name,company,tags\n"
        'alice@acme.com,Alice,Acme,"leads, vip"\n'
        "invalid-email,Bad,Co,leads\n"
        "bob@beta.io,Bob,Beta,prospects\n"
    )
    res1 = gmail.import_contacts_from_csv(sqlite_db, csv_text=csv_text, default_tags=["dec-2026"])
    assert res1["added"] == 2
    assert res1["updated"] == 0
    assert res1["skipped"] == 1
    assert len(res1["errors"]) == 1

    # Re-import updates existing row and merges tags
    res2 = gmail.import_contacts_from_csv(
        sqlite_db,
        csv_text="email,name,company,tags\nalice@acme.com,Alice Updated,Acme,newsletter\n",
    )
    assert res2["added"] == 0
    assert res2["updated"] == 1
    alice = sqlite_db.query(EmailContact).filter_by(email="alice@acme.com").one()
    assert alice.name == "Alice Updated"
    assert set(alice.tags) == {"dec-2026", "leads", "vip", "newsletter"}


def test_send_email_campaign_skips_unsubscribed_and_deduplicates(sqlite_db, monkeypatch):
    monkeypatch.setattr(config, "GMAIL_SEND_DELAY_SECONDS", 0.0)
    _seed_connected_gmail(sqlite_db)
    item = _seed_email_item(sqlite_db, tags=["leads"])

    c1 = EmailContact(contact_id="ctc-1", email="a@test.com", name="Alice", company="Acme", tags=["leads"], subscribed=True)
    c2 = EmailContact(contact_id="ctc-2", email="b@test.com", name="Bob", company="Beta", tags=["leads"], subscribed=False)
    c3 = EmailContact(contact_id="ctc-3", email="c@test.com", name="Carol", company="Gamma", tags=["other"], subscribed=True)
    c4 = EmailContact(contact_id="ctc-4", email="d@test.com", name="Dan", company="Delta", tags=["leads"], subscribed=True)
    sqlite_db.add_all([c1, c2, c3, c4])
    sqlite_db.commit()

    sent_raws = []
    notifications = []

    def fake_send_raw(client, token, raw_b64):
        sent_raws.append(base64.urlsafe_b64decode(raw_b64.encode()).decode("utf-8", errors="replace"))
        return f"gmail-msg-{len(sent_raws)}"

    monkeypatch.setattr(gmail, "_send_raw_via_gmail", fake_send_raw)
    monkeypatch.setattr(gmail, "dispatch_notification", lambda db, ev, **kw: notifications.append(ev))

    updated = gmail.send_email_campaign(sqlite_db, item, actor="Jiya")
    assert updated.status == "Published"
    assert updated.email_sent_count == 2
    assert updated.email_failed_count == 0
    assert notifications == ["email_sent"]
    assert len(sent_raws) == 2
    assert any("To: a@test.com" in r for r in sent_raws)
    assert any("To: d@test.com" in r for r in sent_raws)
    assert not any("b@test.com" in r or "c@test.com" in r for r in sent_raws)

    # Retry should skip already-sent rows (zero duplicate sends)
    gmail.send_email_campaign(sqlite_db, updated, actor="Jiya")
    assert len(sent_raws) == 2
    assert sqlite_db.query(EmailSend).filter_by(content_id=item.content_id, status="sent").count() == 2
