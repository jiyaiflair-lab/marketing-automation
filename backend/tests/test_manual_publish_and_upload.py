import base64
from datetime import datetime, timedelta, timezone
import io

from PIL import Image
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Campaign, ContentItem, User
from app.services import manual_publish, notifications
from app.services.image_generator import ImageGenerationError, process_uploaded_image


@pytest.fixture
def session_factory():
    engine = create_engine("sqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    try:
        yield Session
    finally:
        engine.dispose()


def _make_image_data_url(fmt="PNG", size=(400, 200)) -> str:
    buf = io.BytesIO()
    Image.new("RGB", size, (80, 120, 200)).save(buf, format=fmt)
    mime = "image/jpeg" if fmt == "JPEG" else f"image/{fmt.lower()}"
    return f"data:{mime};base64,{base64.b64encode(buf.getvalue()).decode()}"


def test_process_due_manual_posts_transitions_only_due_manual(session_factory, monkeypatch):
    past = (datetime.now(timezone.utc) - timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M")
    future = (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M")

    with session_factory() as db:
        db.add(
            Campaign(
                campaign_id="cmp-1",
                campaign_name="Holiday",
                product_name="MarketFlow",
                product_description="Tool",
                target_audience="SMB",
                objective="Brand Awareness",
                tone="Friendly",
                channels=["Instagram", "LinkedIn", "Internal Announcement"],
            )
        )
        db.add_all(
            [
                ContentItem(
                    content_id="cnt-ig-due",
                    campaign_id="cmp-1",
                    title="IG Due",
                    campaign_name="Holiday",
                    platform="Instagram",
                    date="Dec 24, 2026",
                    scheduled_at=past,
                    scheduled_timezone="UTC",
                    status="Scheduled",
                    text="Post caption here",
                ),
                ContentItem(
                    content_id="cnt-ig-future",
                    campaign_id="cmp-1",
                    title="IG Future",
                    campaign_name="Holiday",
                    platform="Instagram",
                    date="Dec 26, 2026",
                    scheduled_at=future,
                    scheduled_timezone="UTC",
                    status="Scheduled",
                    text="Future caption",
                ),
                ContentItem(
                    content_id="cnt-li-due",
                    campaign_id="cmp-1",
                    title="LI Due",
                    campaign_name="Holiday",
                    platform="LinkedIn",
                    date="Dec 24, 2026",
                    scheduled_at=past,
                    scheduled_timezone="UTC",
                    status="Scheduled",
                    text="Auto-publish platform should be skipped",
                ),
            ]
        )
        db.commit()

    dispatched = []
    monkeypatch.setattr(
        manual_publish,
        "dispatch_notification",
        lambda db, event_name, **kw: dispatched.append((event_name, kw["item"].content_id)),
    )

    result = manual_publish.process_due_manual_posts(session_factory)
    assert result["remindedCount"] == 1
    assert result["processedIds"] == ["cnt-ig-due"]
    assert dispatched == [("manual_publish_due", "cnt-ig-due")]

    with session_factory() as db:
        assert db.get(ContentItem, "cnt-ig-due").status == "Ready to Publish"
        assert db.get(ContentItem, "cnt-ig-future").status == "Scheduled"
        assert db.get(ContentItem, "cnt-li-due").status == "Scheduled"


def test_process_uploaded_image_validates_and_resizes():
    png_url = _make_image_data_url("PNG", (2600, 1300))
    out_bytes, mime = process_uploaded_image(png_url)
    assert mime == "image/png"
    with Image.open(io.BytesIO(out_bytes)) as img:
        assert max(img.size) <= 2048
        assert img.size[0] == 2 * img.size[1]  # aspect ratio preserved

    jpg_bytes, jpg_mime = process_uploaded_image(_make_image_data_url("JPEG", (300, 300)))
    assert jpg_mime == "image/jpeg" and len(jpg_bytes) > 0

    with pytest.raises(ImageGenerationError):
        process_uploaded_image("data:text/plain;base64,aGVsbG8=")

    with pytest.raises(ImageGenerationError):
        process_uploaded_image("data:image/png;base64,not-valid-base64!!!")

    huge = "data:image/png;base64," + base64.b64encode(b"0" * (8 * 1024 * 1024 + 10)).decode()
    with pytest.raises(ImageGenerationError):
        process_uploaded_image(huge)


def test_in_app_notifications_role_filtering_and_read_state(session_factory):
    with session_factory() as db:
        approver = User(user_id="u-app", name="App", email="a@t.com", password_hash="x", role="approver")
        creator = User(user_id="u-cre", name="Cre", email="c@t.com", password_hash="x", role="creator")
        db.add_all([approver, creator])
        db.commit()

        # Record even without Slack configured
        notifications._record_in_app_notification(
            db,
            event_name="submitted_for_approval",
            target_audience="approvers",
            severity="info",
            headline="Awaiting review",
            summary="Post submitted",
            content_id="cnt-1",
        )
        notifications._record_in_app_notification(
            db,
            event_name="content_approved",
            target_audience="team",
            severity="success",
            headline="Post approved",
            summary="Ready to schedule",
            content_id="cnt-1",
        )

        app_list = notifications.list_in_app_notifications(db, approver)
        cre_list = notifications.list_in_app_notifications(db, creator)
        assert app_list["unreadCount"] == 2
        assert cre_list["unreadCount"] == 1
        assert cre_list["items"][0]["event"] == "content_approved"

        first_id = app_list["items"][0]["id"]
        assert notifications.mark_in_app_notification_read(db, first_id, approver.user_id) is True
        assert notifications.list_in_app_notifications(db, approver)["unreadCount"] == 1

        updated = notifications.mark_all_in_app_notifications_read(db, approver)
        assert updated == 1
        assert notifications.list_in_app_notifications(db, approver)["unreadCount"] == 0
        # Creator's read state is independent
        assert notifications.list_in_app_notifications(db, creator)["unreadCount"] == 1
