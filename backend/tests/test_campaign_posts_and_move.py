import os
import time
import uuid

os.environ["GENERATION_DELAY_SECONDS"] = "0.05"

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402

from app.database import SessionLocal, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Campaign, ContentItem, GenerationRequest  # noqa: E402
from app.routes import content as content_routes  # noqa: E402
from app.services import draft_generator  # noqa: E402
from tests.auth_helpers import get_or_create_user_headers  # noqa: E402


@pytest.fixture()
def approver_client():
    init_db()
    headers = get_or_create_user_headers(
        email="approver-move@marketflow.test",
        name="Approver Move",
        role="approver",
    )
    with TestClient(app, headers=headers) as client:
        yield client


@pytest.fixture()
def creator_client():
    init_db()
    headers = get_or_create_user_headers(
        email="creator-move@marketflow.test",
        name="Creator Move",
        role="creator",
    )
    with TestClient(app, headers=headers) as client:
        yield client


def _create_campaign(client, name: str, assigned_approver_id: str | None = None) -> str:
    campaign_id = f"cmp-{uuid.uuid4().hex[:8]}"
    resp = client.post(
        "/api/campaigns",
        json={
            "campaign_id": campaign_id,
            "campaignName": name,
            "productName": "MarketFlow Core",
            "productDescription": "Automated marketing workflows.",
            "targetAudience": "Marketing Teams",
            "objective": "Brand Awareness",
            "keyMessages": "Fast reviews\nMulti-post campaigns",
            "tone": ["Professional"],
            "channels": ["LinkedIn"],
            "additionalInstructions": "Highlight automation speed.",
            "sheetSynced": True,
            "assignedApproverId": assigned_approver_id,
        },
    )
    assert resp.status_code == 200
    return campaign_id


def _wait_for_generation(client, request_id: str) -> dict:
    for _ in range(30):
        resp = client.get(f"/api/content/generation/{request_id}")
        assert resp.status_code == 200
        data = resp.json()
        if data["status"] in ("Completed", "Failed"):
            return data
        time.sleep(0.05)
    raise AssertionError("Timed out waiting for background generation")


def test_append_multiple_posts_and_replace_draft_preserves_published(approver_client, monkeypatch):
    counter = {"n": 0}

    def fake_gen(prompt: str):
        counter["n"] += 1
        return (f"Generated post body #{counter['n']}", "nvidia", "mock-model")

    monkeypatch.setattr(draft_generator, "generate_with_routing", fake_gen)

    campaign_id = _create_campaign(approver_client, "Q1 Automation Drive")
    try:
        # First generation
        gen1 = approver_client.post(
            "/api/content/generate",
            json={
                "campaign_id": campaign_id,
                "channels": ["LinkedIn"],
                "additional_instructions": "Post 1 focus",
                "idempotency_key": f"idem-{uuid.uuid4().hex}",
            },
        )
        assert gen1.status_code == 202
        res1 = _wait_for_generation(approver_client, gen1.json()["request_id"])
        assert res1["status"] == "Completed"
        first_item = res1["results"][0]
        assert first_item["title"] == "Q1 Automation Drive — LinkedIn"

        # Simulate first post already being Published
        db = SessionLocal()
        try:
            row = db.get(ContentItem, first_item["content_id"])
            row.status = "Published"
            row.linkedin_post_url = "https://www.linkedin.com/feed/update/urn:li:share:123"
            db.commit()
        finally:
            db.close()

        # Follow-up generation (default mode="append") creates #2 without touching Published #1
        gen2 = approver_client.post(
            "/api/content/generate",
            json={
                "campaign_id": campaign_id,
                "channels": ["LinkedIn"],
                "additional_instructions": "Post 2 follow-up angle",
                "idempotency_key": f"idem-{uuid.uuid4().hex}",
                "mode": "append",
            },
        )
        assert gen2.status_code == 202
        res2 = _wait_for_generation(approver_client, gen2.json()["request_id"])
        assert res2["status"] == "Completed"
        second_item = res2["results"][0]
        assert second_item["content_id"] != first_item["content_id"]
        assert second_item["title"] == "Q1 Automation Drive — LinkedIn #2"
        assert second_item["status"] == "Draft"

        detail = approver_client.get(f"/api/campaigns/{campaign_id}").json()
        contents = detail["contents"]
        assert len(contents) == 2
        by_id = {c["content_id"]: c for c in contents}
        assert by_id[first_item["content_id"]]["status"] == "Published"
        assert by_id[first_item["content_id"]]["text"] == "Generated post body #1"
        assert by_id[second_item["content_id"]]["status"] == "Draft"

        # mode="replace_draft" updates Draft (#2) in place and still preserves Published (#1)
        gen3 = approver_client.post(
            "/api/content/generate",
            json={
                "campaign_id": campaign_id,
                "channels": ["LinkedIn"],
                "additional_instructions": "Post 2 revised brief",
                "idempotency_key": f"idem-{uuid.uuid4().hex}",
                "mode": "replace_draft",
            },
        )
        assert gen3.status_code == 202
        res3 = _wait_for_generation(approver_client, gen3.json()["request_id"])
        assert res3["status"] == "Completed"

        detail_after_replace = approver_client.get(f"/api/campaigns/{campaign_id}").json()
        contents_after = detail_after_replace["contents"]
        assert len(contents_after) == 2
        ids_after = {c["content_id"]: c for c in contents_after}
        assert first_item["content_id"] in ids_after
        assert ids_after[first_item["content_id"]]["status"] == "Published"
        assert ids_after[first_item["content_id"]]["text"] == "Generated post body #1"
        assert second_item["content_id"] in ids_after
        assert ids_after[second_item["content_id"]]["title"] == "Q1 Automation Drive — LinkedIn #2"
        assert ids_after[second_item["content_id"]]["text"] == "Generated post body #3"
    finally:
        db = SessionLocal()
        try:
            db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
            db.query(GenerationRequest).filter(GenerationRequest.campaign_id == campaign_id).delete()
            db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
            db.commit()
        finally:
            db.close()


def test_move_content_between_campaigns_rbac_gcal_and_audit(
    approver_client, creator_client, monkeypatch
):
    # Create an extra approver so we verify assignedApproverId updates on Draft move
    get_or_create_user_headers(
        email="target-approver@marketflow.test",
        name="Target Lead",
        role="approver",
    )
    users_resp = approver_client.get("/api/users/approvers")
    assert users_resp.status_code == 200
    target_approver = next(u for u in users_resp.json() if u["email"] == "target-approver@marketflow.test")

    source_campaign_id = _create_campaign(creator_client, "Source Campaign")
    target_campaign_id = _create_campaign(
        approver_client, "Destination Campaign", assigned_approver_id=target_approver["user_id"]
    )

    draft_id = f"cnt-{uuid.uuid4().hex[:8]}"
    created_new_campaign_id = None
    try:
        upsert_resp = creator_client.put(
            f"/api/content/{draft_id}",
            json={
                "content_id": draft_id,
                "campaign_id": source_campaign_id,
                "campaignName": "Source Campaign",
                "title": "Source Campaign — LinkedIn Post #2",
                "platform": "LinkedIn",
                "text": "Post body stays identical across campaign move.",
                "generatedText": "Post body stays identical across campaign move.",
                "status": "Draft",
                "date": "2026-12-21",
            },
        )
        assert upsert_resp.status_code == 200

        # Creator can move a Draft to another existing campaign
        move_draft_resp = creator_client.post(
            f"/api/content/{draft_id}/move-campaign",
            json={
                "targetCampaignId": target_campaign_id,
                "updateTitlePrefix": True,
            },
        )
        assert move_draft_resp.status_code == 200
        moved = move_draft_resp.json()
        assert moved["campaign_id"] == target_campaign_id
        assert moved["campaignName"] == "Destination Campaign"
        assert moved["title"] == "Destination Campaign — LinkedIn Post #2"
        assert moved["text"] == "Post body stays identical across campaign move."
        assert moved["assignedApproverId"] == target_approver["user_id"]
        assert any(entry["action"] == "Moved campaign" for entry in moved["activityHistory"])

        old_detail = creator_client.get(f"/api/campaigns/{source_campaign_id}").json()
        new_detail = creator_client.get(f"/api/campaigns/{target_campaign_id}").json()
        assert all(c["content_id"] != draft_id for c in old_detail["contents"])
        assert any(c["content_id"] == draft_id for c in new_detail["contents"])

        # Move item into Scheduled state with a google_event_id
        db = SessionLocal()
        try:
            row = db.get(ContentItem, draft_id)
            row.status = "Scheduled"
            row.scheduled_at = "2026-12-30T14:00:00Z"
            row.scheduled_timezone = "UTC"
            row.google_event_id = "gcal-evt-999"
            db.commit()
        finally:
            db.close()

        # Creator is blocked (403) from moving Scheduled / Published posts
        blocked_resp = creator_client.post(
            f"/api/content/{draft_id}/move-campaign",
            json={"newCampaignName": "Should Fail For Creator"},
        )
        assert blocked_resp.status_code == 403

        # Approver can move Scheduled post into a newly created campaign, syncing Google Calendar
        gcal_calls = []

        def fake_gcal_sync(db_sess, item, scheduled_at, time_zone):
            gcal_calls.append((item.content_id, item.campaign_name, scheduled_at))
            return item

        monkeypatch.setattr(content_routes, "sync_scheduled_event_to_google", fake_gcal_sync)

        move_sched_resp = approver_client.post(
            f"/api/content/{draft_id}/move-campaign",
            json={
                "newCampaignName": "Brand New Q1 Series",
                "updateTitlePrefix": True,
            },
        )
        assert move_sched_resp.status_code == 200
        moved_sched = move_sched_resp.json()
        created_new_campaign_id = moved_sched["campaign_id"]
        assert moved_sched["campaignName"] == "Brand New Q1 Series"
        assert moved_sched["campaign_id"] != target_campaign_id
        assert moved_sched["title"] == "Brand New Q1 Series — LinkedIn Post #2"
        assert moved_sched["status"] == "Scheduled"
        assert len(gcal_calls) == 1
        assert gcal_calls[0][1] == "Brand New Q1 Series"

        # Old target campaign no longer holds it; new campaign holds it; audit log shows Moved campaign
        old_target_detail = approver_client.get(f"/api/campaigns/{target_campaign_id}").json()
        new_camp_detail = approver_client.get(f"/api/campaigns/{moved_sched['campaign_id']}").json()
        assert all(c["content_id"] != draft_id for c in old_target_detail["contents"])
        assert any(c["content_id"] == draft_id for c in new_camp_detail["contents"])
        assert new_camp_detail["campaign"]["productName"] == "MarketFlow Core"

        audit_resp = approver_client.get("/api/audit-log", params={"search": "Brand New Q1 Series"})
        assert audit_resp.status_code == 200
        assert any(
            entry["content_id"] == draft_id and entry["action"] == "Moved campaign"
            for entry in audit_resp.json()["entries"]
        )
    finally:
        db = SessionLocal()
        try:
            db.query(ContentItem).filter(ContentItem.content_id == draft_id).delete()
            camp_ids = [c for c in (source_campaign_id, target_campaign_id, created_new_campaign_id) if c]
            db.query(Campaign).filter(Campaign.campaign_id.in_(camp_ids)).delete()
            db.commit()
        finally:
            db.close()
