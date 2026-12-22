import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import pytest

from app import config
from app.database import SessionLocal, init_db
from app.main import app
from app.models import Campaign, ContentItem, LinkedInConnection, NotificationSettings
from app.services import linkedin as linkedin_service
from app.services import notifications as notif_service
from tests.auth_helpers import get_or_create_user_headers


@pytest.fixture()
def approver_client():
    init_db()
    headers = get_or_create_user_headers(
        email="approver-notif@marketflow.test",
        name="Approver Notif",
        role="approver",
    )
    with TestClient(app, headers=headers) as client:
        yield client


@pytest.fixture()
def creator_client():
    init_db()
    headers = get_or_create_user_headers(
        email="creator-notif@marketflow.test",
        name="Creator Notif",
        role="creator",
    )
    with TestClient(app, headers=headers) as client:
        yield client


def _reset_notification_row():
    db = SessionLocal()
    try:
        db.query(NotificationSettings).filter(NotificationSettings.id == "default").delete()
        db.commit()
    finally:
        db.close()


def test_notification_settings_rbac_and_env_only_config(approver_client, creator_client, monkeypatch):
    _reset_notification_row()
    try:
        # Creator is blocked from updating settings; removed test endpoint returns 404/405
        assert (
            creator_client.put(
                "/api/notifications/settings",
                json={"enabled": True},
            ).status_code
            == 403
        )
        assert approver_client.post("/api/notifications/test", json={"targetAudience": "both"}).status_code in (404, 405)

        # Creator GET shows only enabled/configured status & event preferences (never URL/secret)
        monkeypatch.setattr(config, "N8N_WEBHOOK_URL", "")
        assert creator_client.get("/api/notifications/settings").json()["configured"] is False

        # Configure webhook URL & secret strictly via env (config)
        monkeypatch.setattr(config, "N8N_WEBHOOK_URL", "http://localhost:5678/webhook/slack-router")
        monkeypatch.setattr(config, "N8N_WEBHOOK_SECRET", "super-secret-123")

        save_resp = approver_client.put(
            "/api/notifications/settings",
            json={
                "enabled": True,
                "events": {"submitted": True, "approved": True, "failed": True},
            },
        )
        assert save_resp.status_code == 200
        data = save_resp.json()
        assert data["configured"] is True
        assert data["enabled"] is True
        assert "webhookUrl" not in data

        # Creator GET still never exposes webhookUrl or secret
        creator_get = creator_client.get("/api/notifications/settings")
        assert creator_get.status_code == 200
        assert creator_get.json()["configured"] is True
        assert creator_get.json()["enabled"] is True
        assert "webhookUrl" not in creator_get.json()
    finally:
        _reset_notification_row()


def test_workflow_events_route_to_team_and_approvers_channels(
    approver_client, creator_client, monkeypatch
):
    _reset_notification_row()
    delivered = []

    def capture_delivery(url, secret, payload):
        delivered.append((url, secret, payload))

    monkeypatch.setattr(config, "N8N_WEBHOOK_URL", "http://localhost:5678/webhook/slack-router")
    monkeypatch.setattr(config, "N8N_WEBHOOK_SECRET", "sec-abc")
    monkeypatch.setattr(notif_service, "_deliver_payload", capture_delivery)

    # Enable notifications with all events enabled
    approver_client.put(
        "/api/notifications/settings",
        json={
            "enabled": True,
            "events": {
                "draftsGenerated": True,
                "submitted": True,
                "approved": True,
                "rejected": True,
                "changesRequested": True,
                "scheduled": True,
                "published": True,
                "failed": True,
                "linkedinExpiry": True,
            },
        },
    )

    campaign_id = f"cmp-{uuid.uuid4().hex[:8]}"
    content_id = f"cnt-{uuid.uuid4().hex[:8]}"

    try:
        camp_resp = creator_client.post(
            "/api/campaigns",
            json={
                "campaign_id": campaign_id,
                "campaignName": "Slack Routing Test",
                "productName": "MarketFlow Core",
                "productDescription": "Team collaboration for B2B launches.",
                "targetAudience": "Marketing Leads",
                "objective": "Lead Generation",
                "keyMessages": "Fast reviews",
                "tone": ["Professional"],
                "channels": ["LinkedIn"],
                "sheetSynced": True,
            },
        )
        assert camp_resp.status_code == 200

        # 1. Submit for approval -> Approvers-only channel
        submit_resp = creator_client.put(
            f"/api/content/{content_id}",
            json={
                "content_id": content_id,
                "campaign_id": campaign_id,
                "campaignName": "Slack Routing Test",
                "title": "Slack Routing Test — LinkedIn",
                "platform": "LinkedIn",
                "text": "Post ready for review",
                "generatedText": "Post ready for review",
                "status": "Pending Approval",
                "date": "2026-12-21",
            },
        )
        assert submit_resp.status_code == 200
        assert len(delivered) == 1
        sub_evt = delivered[-1][2]
        assert sub_evt["event"] == "submitted_for_approval"
        assert sub_evt["targetAudience"] == "approvers"
        assert sub_evt["notifyApproversChannel"] is True
        assert sub_evt["notifyTeamChannel"] is False
        assert "/approvals" in sub_evt["actionUrl"]
        assert sub_evt["message"].startswith(":bell: *")
        assert "*Feedback:*" not in sub_evt["message"]
        assert "*Error:*" not in sub_evt["message"]

        # 2. Request changes -> Team channel (includes feedback note)
        chg_resp = approver_client.post(
            f"/api/approvals/{content_id}/review",
            json={"decision": "request_changes", "comment": "Tighten CTA in paragraph 2"},
        )
        assert chg_resp.status_code == 200
        chg_evt = delivered[-1][2]
        assert chg_evt["event"] == "changes_requested"
        assert chg_evt["targetAudience"] == "team"
        assert chg_evt["notifyTeamChannel"] is True
        assert chg_evt["notifyApproversChannel"] is False
        assert "Tighten CTA" in chg_evt["comment"]
        assert "*Feedback:* Tighten CTA in paragraph 2" in chg_evt["message"]

        # 3. Re-submit and Approve -> Team channel
        resub = creator_client.put(
            f"/api/content/{content_id}",
            json={
                "content_id": content_id,
                "campaign_id": campaign_id,
                "campaignName": "Slack Routing Test",
                "title": "Slack Routing Test — LinkedIn",
                "platform": "LinkedIn",
                "text": "Updated post with tighter CTA",
                "generatedText": "Post ready for review",
                "status": "Pending Approval",
                "date": "2026-12-21",
            },
        )
        assert resub.status_code == 200
        assert delivered[-1][2]["event"] == "submitted_for_approval"

        app_resp = approver_client.post(
            f"/api/approvals/{content_id}/review",
            json={"decision": "approve", "comment": "Looks great!"},
        )
        assert app_resp.status_code == 200
        app_evt = delivered[-1][2]
        assert app_evt["event"] == "content_approved"
        assert app_evt["targetAudience"] == "team"
        assert app_evt["message"].startswith(":white_check_mark: *")

        # 4. LinkedIn publish failure -> Team channel; success -> Team channel
        monkeypatch.setattr(
            linkedin_service,
            "publish_text_post_to_linkedin",
            lambda db, text, image_url=None: (_ for _ in ()).throw(RuntimeError("Token revoked")),
        )
        fail_resp = approver_client.post(f"/api/content/{content_id}/publish-linkedin")
        assert fail_resp.status_code == 200
        assert fail_resp.json()["status"] == "Failed"
        fail_evt = delivered[-1][2]
        assert fail_evt["event"] == "linkedin_publish_failed"
        assert fail_evt["targetAudience"] == "team"
        assert fail_evt["notifyTeamChannel"] is True
        assert fail_evt["notifyApproversChannel"] is False
        assert "Token revoked" in fail_evt["error"]
        assert fail_evt["message"].startswith(":rotating_light: *")
        assert "*Error:* Token revoked" in fail_evt["message"]

        monkeypatch.setattr(
            linkedin_service,
            "publish_text_post_to_linkedin",
            lambda db, text, image_url=None: (
                "urn:li:share:999",
                "https://www.linkedin.com/feed/update/urn:li:share:999",
            ),
        )
        ok_resp = approver_client.post(f"/api/content/{content_id}/publish-linkedin")
        assert ok_resp.status_code == 200
        assert ok_resp.json()["status"] == "Published"
        ok_evt = delivered[-1][2]
        assert ok_evt["event"] == "linkedin_published"
        assert ok_evt["targetAudience"] == "team"
        assert "urn:li:share:999" in ok_evt["linkedinPostUrl"]
        assert "|View Live on LinkedIn>" in ok_evt["message"]

        # 5. LinkedIn token expiring soon -> Approvers-only, throttled to once per 24h
        db = SessionLocal()
        try:
            db.query(LinkedInConnection).delete()
            db.add(
                LinkedInConnection(
                    id="default",
                    member_id="m1",
                    member_name="Jiya Test",
                    access_token="tok",
                    token_expires_at=datetime.now(timezone.utc) + timedelta(days=3),
                )
            )
            db.commit()
        finally:
            db.close()

        count_before = len(delivered)
        assert approver_client.get("/api/linkedin/status").status_code == 200
        assert len(delivered) == count_before + 1
        exp_evt = delivered[-1][2]
        assert exp_evt["event"] == "linkedin_token_expiring"
        assert exp_evt["targetAudience"] == "approvers"
        assert exp_evt["notifyApproversChannel"] is True
        assert exp_evt["notifyTeamChannel"] is False

        # Second call within 24h is throttled
        assert approver_client.get("/api/linkedin/status").status_code == 200
        assert len(delivered) == count_before + 1
    finally:
        db = SessionLocal()
        try:
            db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
            db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
            db.query(LinkedInConnection).delete()
            db.commit()
        finally:
            db.close()
        _reset_notification_row()
