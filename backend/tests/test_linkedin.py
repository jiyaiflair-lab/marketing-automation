from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch
import uuid
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
import httpx
import pytest

from app import config
from app.database import SessionLocal, init_db
from app.main import app
from app.models import Campaign, ContentItem, LinkedInConnection, OAuthState
from app.services.linkedin import publish_due_linkedin_posts
from tests.auth_helpers import get_or_create_user_headers


@pytest.fixture()
def client():
    init_db()
    headers = get_or_create_user_headers()
    with TestClient(app, headers=headers) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def preserve_linkedin_connection():
    """Preserves any live user LinkedIn connection across test runs."""
    snapshot = None
    db = SessionLocal()
    try:
        existing = db.get(LinkedInConnection, "default")
        if existing:
            snapshot = {
                "id": existing.id,
                "member_id": existing.member_id,
                "member_name": existing.member_name,
                "member_email": existing.member_email,
                "profile_picture": existing.profile_picture,
                "access_token": existing.access_token,
                "refresh_token": existing.refresh_token,
                "token_expires_at": existing.token_expires_at,
                "scope": existing.scope,
            }
    finally:
        db.close()

    try:
        yield
    finally:
        restore_db = SessionLocal()
        try:
            restore_db.query(LinkedInConnection).delete()
            restore_db.query(OAuthState).delete()
            if snapshot:
                restore_db.add(LinkedInConnection(**snapshot))
            restore_db.commit()
        finally:
            restore_db.close()


def _http_resp(status_code: int, payload: dict | None = None, headers: dict | None = None):
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.json.return_value = payload or {}
    resp.headers = headers or {}
    resp.text = ""
    if status_code >= 400:
        req = httpx.Request("POST", "https://api.linkedin.com")
        resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            f"HTTP {status_code}", request=req, response=resp
        )
    else:
        resp.raise_for_status.return_value = None
    return resp


def test_linkedin_oauth_connect_schedule_and_auto_publish(client, monkeypatch):
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_ID", "li-client-id")
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_SECRET", "li-client-secret")
    monkeypatch.setattr(
        config, "LINKEDIN_REDIRECT_URI", "http://localhost:8000/api/linkedin/callback"
    )
    monkeypatch.setattr(config, "FRONTEND_APP_URL", "http://localhost:5173")

    db = SessionLocal()
    try:
        db.query(LinkedInConnection).delete()
        db.query(OAuthState).delete()
        db.commit()
    finally:
        db.close()

    # 1. Initially disconnected
    st = client.get("/api/linkedin/status")
    assert st.status_code == 200
    assert st.json()["configured"] is True
    assert st.json()["connected"] is False

    # 2. Generate OAuth URL
    auth_resp = client.get(
        "/api/linkedin/auth-url",
        params={"redirect": "http://localhost:5173/settings"},
    )
    assert auth_resp.status_code == 200
    auth_url = auth_resp.json()["authUrl"]
    parsed_qs = parse_qs(urlparse(auth_url).query)
    state = parsed_qs["state"][0]
    assert parsed_qs["client_id"][0] == "li-client-id"
    assert "w_member_social" in parsed_qs["scope"][0]

    posted_bodies = []

    class FakeLinkedInHttpClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, data=None, headers=None, json=None):
            if "linkedin.com/oauth/v2/accessToken" in url:
                return _http_resp(
                    200,
                    {
                        "access_token": "li-access-token-123",
                        "expires_in": 5184000,
                        "scope": "openid profile email w_member_social",
                    },
                )
            if "api.linkedin.com/v2/ugcPosts" in url:
                posted_bodies.append(json)
                return _http_resp(
                    201,
                    {"id": "urn:li:share:99887766"},
                    headers={"x-restli-id": "urn:li:share:99887766"},
                )
            raise AssertionError(f"Unexpected POST {url}")

        def get(self, url, headers=None):
            if "api.linkedin.com/v2/userinfo" in url:
                return _http_resp(
                    200,
                    {
                        "sub": "member-abc-123",
                        "name": "Jiya Sharma",
                        "email": "jiya@example.com",
                        "picture": "https://media.licdn.com/avatar.jpg",
                    },
                )
            raise AssertionError(f"Unexpected GET {url}")

    campaign_id = f"cmp-li-{uuid.uuid4().hex[:8]}"
    due_linkedin_id = f"cnt-li-due-{uuid.uuid4().hex[:8]}"
    future_linkedin_id = f"cnt-li-fut-{uuid.uuid4().hex[:8]}"
    due_instagram_id = f"cnt-ig-due-{uuid.uuid4().hex[:8]}"

    with patch("app.services.linkedin.httpx.Client", FakeLinkedInHttpClient):
        # 3. OAuth callback saves connection
        cb_resp = client.get(
            "/api/linkedin/callback",
            params={"code": "li-code-999", "state": state},
            follow_redirects=False,
        )
        assert cb_resp.status_code in (302, 307)
        assert "linkedin=connected" in cb_resp.headers["location"]

        st_conn = client.get("/api/linkedin/status")
        assert st_conn.status_code == 200
        assert st_conn.json()["connected"] is True
        assert st_conn.json()["memberName"] == "Jiya Sharma"
        assert st_conn.json()["memberEmail"] == "jiya@example.com"

        # 4. Seed campaign + 3 scheduled items (1 due LinkedIn, 1 future LinkedIn, 1 due Instagram)
        now_utc = datetime.now(timezone.utc)
        due_local = (now_utc - timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M")
        future_local = (now_utc + timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M")

        db = SessionLocal()
        try:
            db.add(
                Campaign(
                    campaign_id=campaign_id,
                    campaign_name="LinkedIn Launch",
                    product_name="MarketFlow",
                    product_description="Auto-publishing test",
                    target_audience="Founders",
                    objective="Product Launch",
                    key_messages="",
                    tone="Professional",
                    channels=["LinkedIn", "Instagram"],
                    additional_instructions="",
                    sheet_synced=True,
                )
            )
            db.flush()
            db.add_all(
                [
                    ContentItem(
                        content_id=due_linkedin_id,
                        campaign_id=campaign_id,
                        title="Due LinkedIn Post",
                        campaign_name="LinkedIn Launch",
                        platform="LinkedIn",
                        date="Dec 18, 2026",
                        status="Approved",
                        text="Launching MarketFlow AI auto-publishing today!",
                        generated_text="Launching MarketFlow AI auto-publishing today!",
                        variation_index=0,
                        is_edited=False,
                        reviewer_comments=[],
                        activity_history=[],
                    ),
                    ContentItem(
                        content_id=future_linkedin_id,
                        campaign_id=campaign_id,
                        title="Future LinkedIn Post",
                        campaign_name="LinkedIn Launch",
                        platform="LinkedIn",
                        date="Dec 18, 2026",
                        status="Approved",
                        text="Later LinkedIn update",
                        generated_text="Later LinkedIn update",
                        variation_index=0,
                        is_edited=False,
                        reviewer_comments=[],
                        activity_history=[],
                    ),
                    ContentItem(
                        content_id=due_instagram_id,
                        campaign_id=campaign_id,
                        title="Due Instagram Post",
                        campaign_name="LinkedIn Launch",
                        platform="Instagram",
                        date="Dec 18, 2026",
                        status="Approved",
                        text="Instagram caption",
                        generated_text="Instagram caption",
                        variation_index=0,
                        is_edited=False,
                        reviewer_comments=[],
                        activity_history=[],
                    ),
                ]
            )
            db.commit()
        finally:
            db.close()

        # Schedule via API
        for cid, slot in [
            (due_linkedin_id, due_local),
            (future_linkedin_id, future_local),
            (due_instagram_id, due_local),
        ]:
            resp = client.post(
                f"/api/content/{cid}/schedule",
                json={"scheduledAt": slot, "timeZone": "UTC", "actor": "Jiya"},
            )
            assert resp.status_code == 200
            assert resp.json()["scheduledTimeZone"] == "UTC"

        # 5. Run auto-publisher -> only due LinkedIn post is published
        pub_result = publish_due_linkedin_posts(SessionLocal, now_utc=now_utc)
        assert pub_result["publishedCount"] == 1
        assert pub_result["failedCount"] == 0
        assert pub_result["processedIds"] == [due_linkedin_id]
        assert len(posted_bodies) == 1
        assert posted_bodies[0]["author"] == "urn:li:person:member-abc-123"
        assert (
            posted_bodies[0]["specificContent"]["com.linkedin.ugc.ShareContent"][
                "shareCommentary"
            ]["text"]
            == "Launching MarketFlow AI auto-publishing today!"
        )

        # Running again does NOT double-post
        pub_result_again = publish_due_linkedin_posts(SessionLocal, now_utc=now_utc)
        assert pub_result_again["publishedCount"] == 0
        assert len(posted_bodies) == 1

        # Verify DB states
        db = SessionLocal()
        try:
            due_li = db.get(ContentItem, due_linkedin_id)
            fut_li = db.get(ContentItem, future_linkedin_id)
            due_ig = db.get(ContentItem, due_instagram_id)
            assert due_li.status == "Published"
            assert due_li.linkedin_post_id == "urn:li:share:99887766"
            assert "urn:li:share:99887766" in due_li.linkedin_post_url
            assert fut_li.status == "Scheduled"
            assert due_ig.status == "Scheduled"
        finally:
            db.close()

        # 6. Disconnect -> next due post fails cleanly with helpful error & can be retried
        disc_resp = client.post("/api/linkedin/disconnect")
        assert disc_resp.status_code == 200
        assert disc_resp.json()["connected"] is False

        fail_result = publish_due_linkedin_posts(
            SessionLocal, now_utc=now_utc + timedelta(hours=4)
        )
        assert fail_result["publishedCount"] == 0
        assert fail_result["failedCount"] == 1

        db = SessionLocal()
        try:
            fut_li = db.get(ContentItem, future_linkedin_id)
            assert fut_li.status == "Failed"
            assert "not connected" in (fut_li.publish_error or "").lower()
        finally:
            db.close()

    # Cleanup
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(LinkedInConnection).delete()
        db.query(OAuthState).delete()
        db.commit()
    finally:
        db.close()


def test_linkedin_timezone_scheduling_and_manual_publish_now(client, monkeypatch):
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_ID", "li-client-id")
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_SECRET", "li-client-secret")

    campaign_id = f"cmp-tz-{uuid.uuid4().hex[:8]}"
    content_id = f"cnt-tz-{uuid.uuid4().hex[:8]}"

    db = SessionLocal()
    try:
        db.query(LinkedInConnection).delete()
        db.add(
            LinkedInConnection(
                id="default",
                member_id="member-tz-1",
                member_name="Maya Lin",
                access_token="valid-token",
                token_expires_at=datetime.now(timezone.utc) + timedelta(days=30),
            )
        )
        db.add(
            Campaign(
                campaign_id=campaign_id,
                campaign_name="TZ Test",
                product_name="MarketFlow",
                product_description="Timezone check",
                target_audience="Marketers",
                objective="Brand Awareness",
                key_messages="",
                tone="Professional",
                channels=["LinkedIn"],
                additional_instructions="",
                sheet_synced=True,
            )
        )
        db.flush()
        db.add(
            ContentItem(
                content_id=content_id,
                campaign_id=campaign_id,
                title="IST Scheduled Post",
                campaign_name="TZ Test",
                platform="LinkedIn",
                date="Dec 18, 2026",
                status="Approved",
                text="Hello from IST!",
                generated_text="Hello from IST!",
                variation_index=0,
                is_edited=False,
                reviewer_comments=[],
                activity_history=[],
            )
        )
        db.commit()
    finally:
        db.close()

    # Schedule for 15:30 Asia/Kolkata (= 10:00 UTC)
    sched_resp = client.post(
        f"/api/content/{content_id}/schedule",
        json={"scheduledAt": "2026-12-20T15:30", "timeZone": "Asia/Kolkata", "actor": "Maya Lin"},
    )
    assert sched_resp.status_code == 200
    assert sched_resp.json()["scheduledTimeZone"] == "Asia/Kolkata"

    class FakePublishClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            return _http_resp(
                201,
                {"id": "urn:li:share:tz-99"},
                headers={"x-restli-id": "urn:li:share:tz-99"},
            )

    with patch("app.services.linkedin.httpx.Client", FakePublishClient):
        # At 09:59 UTC (15:29 IST) -> NOT due yet
        before = publish_due_linkedin_posts(
            SessionLocal, now_utc=datetime(2026, 12, 20, 9, 59, tzinfo=timezone.utc)
        )
        assert before["publishedCount"] == 0

        # Manual Publish Now works immediately
        now_resp = client.post(
            f"/api/content/{content_id}/publish-linkedin",
            json={"actor": "Maya Lin"},
        )
        assert now_resp.status_code == 200
        assert now_resp.json()["status"] == "Published"
        assert now_resp.json()["linkedinPostId"] == "urn:li:share:tz-99"

    # Cleanup
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(LinkedInConnection).delete()
        db.commit()
    finally:
        db.close()


def test_linkedin_expiry_warning_and_audit_log(client, monkeypatch):
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_ID", "li-client-id")
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_SECRET", "li-client-secret")
    monkeypatch.setattr(config, "LINKEDIN_EXPIRY_WARNING_DAYS", 7)

    campaign_id = f"cmp-aud-{uuid.uuid4().hex[:8]}"
    content_id = f"cnt-aud-{uuid.uuid4().hex[:8]}"

    db = SessionLocal()
    try:
        db.query(LinkedInConnection).delete()
        db.add(
            LinkedInConnection(
                id="default",
                member_id="member-exp-1",
                member_name="Jiya Sharma",
                access_token="expiring-soon-token",
                token_expires_at=datetime.now(timezone.utc) + timedelta(days=3),
            )
        )
        db.add(
            Campaign(
                campaign_id=campaign_id,
                campaign_name="Audit Campaign",
                product_name="MarketFlow",
                product_description="Audit test",
                target_audience="Marketers",
                objective="Product Launch",
                key_messages="",
                tone="Professional",
                channels=["LinkedIn"],
                additional_instructions="",
                sheet_synced=True,
            )
        )
        db.flush()
        db.add(
            ContentItem(
                content_id=content_id,
                campaign_id=campaign_id,
                title="Audit Campaign — LinkedIn",
                campaign_name="Audit Campaign",
                platform="LinkedIn",
                date="Dec 18, 2026",
                status="Pending Approval",
                text="Audit trail verification post",
                generated_text="Audit trail verification post",
                variation_index=0,
                is_edited=False,
                reviewer_comments=[],
                activity_history=[],
            )
        )
        db.commit()
    finally:
        db.close()

    # 1. Verify expiry warning metadata
    status_resp = client.get("/api/linkedin/status")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["connected"] is True
    assert status_data["expiringSoon"] is True
    assert 2 <= status_data["daysUntilExpiry"] <= 4

    # 2. Approve as Alex Rivera, then publish as Maya Lin
    approve_resp = client.post(
        f"/api/approvals/{content_id}/review",
        json={"decision": "approve", "actor": "Alex Rivera", "comment": "Looks great"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["status"] == "Approved"

    class FakePublishClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            return _http_resp(
                201,
                {"id": "urn:li:share:aud-1"},
                headers={"x-restli-id": "urn:li:share:aud-1"},
            )

    with patch("app.services.linkedin.httpx.Client", FakePublishClient):
        pub_resp = client.post(
            f"/api/content/{content_id}/publish-linkedin",
            json={"actor": "Maya Lin"},
        )
        assert pub_resp.status_code == 200
        assert pub_resp.json()["status"] == "Published"

    # 3. Query audit log & verify both approval and publishing actors appear
    audit_resp = client.get("/api/audit-log", params={"search": "Audit Campaign"})
    assert audit_resp.status_code == 200
    audit_data = audit_resp.json()
    assert audit_data["summary"]["approvals"] >= 1
    assert audit_data["summary"]["publishes"] >= 1
    actions_by_actor = [(e["actor"], e["action"]) for e in audit_data["entries"]]
    assert ("Test Approver", "Approved") in actions_by_actor
    assert ("Test Approver", "Published to LinkedIn") in actions_by_actor

    pub_only = client.get(
        "/api/audit-log",
        params={"category": "publishing", "search": "Audit Campaign"},
    )
    assert pub_only.status_code == 200
    assert len(pub_only.json()["entries"]) == 1
    assert pub_only.json()["entries"][0]["actor"] == "Test Approver"

    # Cleanup
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(LinkedInConnection).delete()
        db.commit()
    finally:
        db.close()
