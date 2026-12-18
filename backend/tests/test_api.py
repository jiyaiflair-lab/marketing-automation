import os
import time
import uuid

os.environ["GENERATION_DELAY_SECONDS"] = "0.05"

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402

from app.main import app  # noqa: E402
from app.database import SessionLocal, init_db  # noqa: E402
from app.models import Campaign, ContentItem, GenerationRequest  # noqa: E402
from app.services import draft_generator  # noqa: E402
from tests.auth_helpers import get_or_create_user_headers  # noqa: E402


@pytest.fixture()
def client():
    init_db()
    headers = get_or_create_user_headers()
    with TestClient(app, headers=headers) as test_client:
        yield test_client


def test_health_check_and_no_demo_seed_rows(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["database"] == "connected"

    db = SessionLocal()
    try:
        seed_camps = db.query(Campaign).filter(Campaign.campaign_id.like("cmp-seed-%")).count()
        seed_items = db.query(ContentItem).filter(ContentItem.content_id.like("cnt-seed-%")).count()
        assert seed_camps == 0
        assert seed_items == 0
    finally:
        db.close()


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


def test_campaign_generation_approval_queue_and_cleanup(client, monkeypatch):
    monkeypatch.setattr(
        draft_generator,
        "generate_with_routing",
        lambda prompt: (f"Mock AI copy for test\n\n{prompt[:40]}", "nvidia", "meta/llama-3.1-70b-instruct"),
    )
    campaign_id = f"cmp-test-{uuid.uuid4().hex[:8]}"
    idem_key = f"idem-{uuid.uuid4().hex}"

    # 1. Submit campaign brief to PostgreSQL
    camp_resp = client.post(
        "/api/campaigns",
        json={
            "campaign_id": campaign_id,
            "campaignName": "Pytest Approval Flow",
            "productName": "MarketFlow Core",
            "productDescription": "End-to-end marketing operations workspace.",
            "targetAudience": "Marketing Directors",
            "objective": "Product Launch",
            "keyMessages": "Fast approvals\nUnified calendar",
            "tone": ["Professional", "Friendly"],
            "channels": ["LinkedIn", "Instagram"],
            "additionalInstructions": "Include Q1 beta link.",
            "sheetSynced": True,
        },
    )
    assert camp_resp.status_code == 200
    assert camp_resp.json()["campaign_id"] == campaign_id
    assert camp_resp.json()["tone"] == ["Professional", "Friendly"]

    # 2. Trigger generation & verify duplicate protection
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
    request_id = gen_resp.json()["request_id"]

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
    assert dup_resp.json()["request_id"] == request_id
    assert dup_resp.json()["duplicate"] is True

    # 3. Poll until Completed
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
    assert len(final_data["results"]) == 2
    linkedin_item = next(i for i in final_data["results"] if i["platform"] == "LinkedIn")
    ig_item = next(i for i in final_data["results"] if i["platform"] == "Instagram")

    # 4. Submit both for approval
    for item in (linkedin_item, ig_item):
        sub_resp = client.put(
            f"/api/content/{item['content_id']}",
            json={
                **item,
                "status": "Pending Approval",
                "submittedAt": "Dec 17, 2026",
            },
        )
        assert sub_resp.status_code == 200
        assert sub_resp.json()["status"] == "Pending Approval"

    # 5. Fetch real Approval Queue from PostgreSQL
    queue_resp = client.get("/api/approvals", params={"search": "Pytest Approval Flow"})
    assert queue_resp.status_code == 200
    q_data = queue_resp.json()
    assert len(q_data["items"]) == 2
    assert campaign_id in q_data["campaigns"]
    assert q_data["counts"]["pendingApproval"] >= 2

    # 6. Validation: Reject without reason & Request Changes without comment fail with 422
    bad_rej = client.post(
        f"/api/approvals/{linkedin_item['content_id']}/review",
        json={"decision": "reject", "comment": "   "},
    )
    assert bad_rej.status_code == 422

    bad_req = client.post(
        f"/api/approvals/{linkedin_item['content_id']}/review",
        json={"decision": "request_changes", "comment": ""},
    )
    assert bad_req.status_code == 422

    # 7. Request Changes with comment -> verify DB status & reviewerComments
    chg_resp = client.post(
        f"/api/approvals/{linkedin_item['content_id']}/review",
        json={
            "decision": "request_changes",
            "text": "Updated preview copy",
            "comment": "Add pricing link",
            "actor": "Reviewer One",
        },
    )
    assert chg_resp.status_code == 200
    assert chg_resp.json()["status"] == "Changes Requested"
    assert chg_resp.json()["text"] == "Updated preview copy"
    assert chg_resp.json()["reviewerComments"][-1]["text"] == "Add pricing link"

    # 8. Approve second item
    app_resp = client.post(
        f"/api/approvals/{ig_item['content_id']}/review",
        json={"decision": "approve", "comment": "Ready to go"},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "Approved"

    # 9. Non-pending item cannot be reviewed again (409)
    conflict_resp = client.post(
        f"/api/approvals/{ig_item['content_id']}/review",
        json={"decision": "reject", "comment": "Too late"},
    )
    assert conflict_resp.status_code == 409

    # Cleanup test rows
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(GenerationRequest).filter(GenerationRequest.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.commit()
    finally:
        db.close()
