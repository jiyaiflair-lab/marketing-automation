import os
import time
import uuid

os.environ["GENERATION_DELAY_SECONDS"] = "0.05"

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402

from app.main import app  # noqa: E402
from app.database import SessionLocal, init_db  # noqa: E402
from app.models import Campaign, ContentItem, GenerationRequest  # noqa: E402


@pytest.fixture()
def client():
    init_db()
    with TestClient(app) as test_client:
        yield test_client


def test_health_check(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["database"] == "connected"


def test_invalid_campaign_and_request_ids(client):
    resp_get = client.get("/api/campaigns/cmp-does-not-exist")
    assert resp_get.status_code == 404

    resp_gen = client.post(
        "/api/content/generate",
        json={
            "campaign_id": "cmp-does-not-exist",
            "channels": ["LinkedIn"],
            "additional_instructions": "",
            "idempotency_key": f"idem-{uuid.uuid4().hex}",
        },
    )
    assert resp_gen.status_code == 404

    resp_req = client.get("/api/content/generation/req-does-not-exist")
    assert resp_req.status_code == 404


def test_campaign_submission_generation_polling_idempotency_and_crud(client):
    campaign_id = f"cmp-test-{uuid.uuid4().hex[:8]}"
    idem_key = f"idem-{uuid.uuid4().hex}"

    # 1. Submit campaign brief to PostgreSQL
    camp_resp = client.post(
        "/api/campaigns",
        json={
            "campaign_id": campaign_id,
            "campaignName": "Pytest Launch",
            "productName": "MarketFlow Core",
            "productDescription": "End-to-end marketing operations workspace.",
            "targetAudience": "Marketing Directors",
            "objective": "Product Launch",
            "keyMessages": "Fast approvals\nUnified calendar",
            "tone": "Professional",
            "channels": ["LinkedIn", "Instagram"],
            "additionalInstructions": "Include Q1 beta link.",
            "sheetSynced": True,
        },
    )
    assert camp_resp.status_code == 200
    assert camp_resp.json()["campaign_id"] == campaign_id

    # 2. Retrieve campaign
    detail_resp = client.get(f"/api/campaigns/{campaign_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["campaign"]["campaignName"] == "Pytest Launch"

    # 3. Trigger generation
    gen_resp = client.post(
        "/api/content/generate",
        json={
            "campaign_id": campaign_id,
            "channels": ["LinkedIn", "Instagram"],
            "additional_instructions": "Mention early access.",
            "idempotency_key": idem_key,
        },
    )
    assert gen_resp.status_code == 202
    first_data = gen_resp.json()
    request_id = first_data["request_id"]
    assert first_data["duplicate"] is False
    assert first_data["status"] in {"Queued", "Processing", "Completed"}

    # 4. Duplicate submission with same idempotency_key returns same request_id
    dup_resp = client.post(
        "/api/content/generate",
        json={
            "campaign_id": campaign_id,
            "channels": ["LinkedIn", "Instagram"],
            "additional_instructions": "Mention early access.",
            "idempotency_key": idem_key,
        },
    )
    assert dup_resp.status_code == 202
    dup_data = dup_resp.json()
    assert dup_data["request_id"] == request_id
    assert dup_data["duplicate"] is True

    # 5. Poll status until Completed
    final_data = None
    for _ in range(30):
        poll_resp = client.get(f"/api/content/generation/{request_id}")
        assert poll_resp.status_code == 200
        body = poll_resp.json()
        if body["status"] == "Completed":
            final_data = body
            break
        time.sleep(0.05)

    assert final_data is not None
    assert final_data["status"] == "Completed"
    assert len(final_data["results"]) == 2
    platforms = {item["platform"] for item in final_data["results"]}
    assert platforms == {"LinkedIn", "Instagram"}

    # 6. Verify campaign retrieval now includes generated content items
    detail_after = client.get(f"/api/campaigns/{campaign_id}")
    assert detail_after.status_code == 200
    assert len(detail_after.json()["contents"]) == 2

    # 7. Test update, regenerate, and delete content item
    target = final_data["results"][0]
    update_resp = client.put(
        f"/api/content/{target['content_id']}",
        json={
            **target,
            "text": "Edited copy in PostgreSQL",
            "status": "Pending Approval",
            "isEdited": True,
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["status"] == "Pending Approval"
    assert update_resp.json()["text"] == "Edited copy in PostgreSQL"

    regen_resp = client.post(
        f"/api/content/{target['content_id']}/regenerate",
        json={"additional_instructions": "Keep it concise."},
    )
    assert regen_resp.status_code == 200
    assert regen_resp.json()["variationIndex"] == 1
    assert regen_resp.json()["isEdited"] is False

    del_resp = client.delete(f"/api/content/{target['content_id']}")
    assert del_resp.status_code == 204

    # 8. Verify Failed status reporting via GET /api/content/generation/{request_id}
    db = SessionLocal()
    try:
        count = (
            db.query(GenerationRequest)
            .filter(GenerationRequest.idempotency_key == idem_key)
            .count()
        )
        assert count == 1

        failed_id = f"req-failed-{uuid.uuid4().hex[:8]}"
        failed_req = GenerationRequest(
            request_id=failed_id,
            campaign_id=campaign_id,
            idempotency_key=f"idem-fail-{uuid.uuid4().hex}",
            channels=["LinkedIn"],
            additional_instructions="",
            status="Failed",
            error_message="Simulated provider error",
        )
        db.add(failed_req)
        db.commit()

        failed_resp = client.get(f"/api/content/generation/{failed_id}")
        assert failed_resp.status_code == 200
        assert failed_resp.json()["status"] == "Failed"
        assert failed_resp.json()["error_message"] == "Simulated provider error"

        # Cleanup test rows so seeded DB stays clean
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(GenerationRequest).filter(GenerationRequest.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.commit()
    finally:
        db.close()
