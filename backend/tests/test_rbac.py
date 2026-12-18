from datetime import datetime, timedelta, timezone
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient
import pytest

from app import config
from app.database import SessionLocal, init_db
from app.main import app
from app.models import Campaign, ContentItem, GenerationRequest, User
from app.services import draft_generator


@pytest.fixture()
def client():
    init_db()
    with TestClient(app) as test_client:
        yield test_client


def _clean_users():
    db = SessionLocal()
    try:
        db.query(User).delete()
        db.commit()
    finally:
        db.close()


def test_auth_bootstrap_login_and_team_management(client):
    _clean_users()

    # 1. Unauthenticated access is blocked (401)
    unauth = client.get("/api/campaigns")
    assert unauth.status_code == 401

    # 2. Setup status reports needsSetup=True when 0 users exist
    setup_before = client.get("/api/auth/setup-status")
    assert setup_before.status_code == 200
    assert setup_before.json()["needsSetup"] is True

    # 3. Bootstrap first Approver
    boot = client.post(
        "/api/auth/bootstrap",
        json={
            "name": "Alex Rivera",
            "email": "alex@marketflow.io",
            "password": "StrongPassword123",
            "jobTitle": "VP Marketing",
        },
    )
    assert boot.status_code == 201
    approver_token = boot.json()["accessToken"]
    approver_headers = {"Authorization": f"Bearer {approver_token}"}
    assert boot.json()["user"]["role"] == "approver"

    # Second bootstrap is rejected (409)
    boot_again = client.post(
        "/api/auth/bootstrap",
        json={
            "name": "Another",
            "email": "other@marketflow.io",
            "password": "StrongPassword123",
        },
    )
    assert boot_again.status_code == 409

    # 4. Approver creates a Creator account
    create_creator = client.post(
        "/api/users",
        headers=approver_headers,
        json={
            "name": "Jiya Creator",
            "email": "jiya@marketflow.io",
            "password": "CreatorPassword123",
            "role": "creator",
            "jobTitle": "Content Specialist",
        },
    )
    assert create_creator.status_code == 201
    creator_id = create_creator.json()["user_id"]
    assert create_creator.json()["role"] == "creator"

    # 5. Creator signs in
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "jiya@marketflow.io", "password": "CreatorPassword123"},
    )
    assert login_resp.status_code == 200
    creator_headers = {"Authorization": f"Bearer {login_resp.json()['accessToken']}"}

    # Creator cannot list or create users (403)
    assert client.get("/api/users", headers=creator_headers).status_code == 403
    assert (
        client.post(
            "/api/users",
            headers=creator_headers,
            json={
                "name": "Sneaky",
                "email": "sneaky@marketflow.io",
                "password": "Password123",
                "role": "approver",
            },
        ).status_code
        == 403
    )

    # Approver cannot demote the last active Approver (409)
    approver_id = boot.json()["user"]["user_id"]
    demote_last = client.patch(
        f"/api/users/{approver_id}",
        headers=approver_headers,
        json={"role": "creator"},
    )
    assert demote_last.status_code == 409

    # Approver can toggle creator active status
    deact = client.patch(
        f"/api/users/{creator_id}",
        headers=approver_headers,
        json={"isActive": False},
    )
    assert deact.status_code == 200
    assert deact.json()["isActive"] is False
    assert client.get("/api/auth/me", headers=creator_headers).status_code == 401

    _clean_users()


def test_creator_vs_approver_workflow_permissions(client, monkeypatch):
    _clean_users()
    monkeypatch.setattr(
        draft_generator,
        "generate_with_routing",
        lambda prompt: ("Generated RBAC copy", "nvidia", "test-model"),
    )
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_ID", "li-id")
    monkeypatch.setattr(config, "LINKEDIN_CLIENT_SECRET", "li-sec")

    boot = client.post(
        "/api/auth/bootstrap",
        json={
            "name": "Alex Approver",
            "email": "approver@rbac.test",
            "password": "Password123!",
        },
    )
    approver_headers = {"Authorization": f"Bearer {boot.json()['accessToken']}"}

    client.post(
        "/api/users",
        headers=approver_headers,
        json={
            "name": "Jiya Creator",
            "email": "creator@rbac.test",
            "password": "Password123!",
            "role": "creator",
        },
    )
    creator_login = client.post(
        "/api/auth/login",
        json={"email": "creator@rbac.test", "password": "Password123!"},
    )
    creator_headers = {"Authorization": f"Bearer {creator_login.json()['accessToken']}"}

    campaign_id = f"cmp-rbac-{uuid.uuid4().hex[:8]}"

    # 1. Creator CAN submit campaign, generate draft, edit draft, and submit for approval
    camp_resp = client.post(
        "/api/campaigns",
        headers=creator_headers,
        json={
            "campaign_id": campaign_id,
            "campaignName": "RBAC Campaign",
            "productName": "MarketFlow",
            "productDescription": "RBAC verification",
            "targetAudience": "Teams",
            "objective": "Product Launch",
            "keyMessages": "",
            "tone": ["Professional"],
            "channels": ["LinkedIn"],
            "additionalInstructions": "",
            "sheetSynced": True,
        },
    )
    assert camp_resp.status_code == 200
    assert camp_resp.json()["createdByName"] == "Jiya Creator"

    gen_resp = client.post(
        "/api/content/generate",
        headers=creator_headers,
        json={
            "campaign_id": campaign_id,
            "channels": ["LinkedIn"],
            "additional_instructions": "",
            "idempotency_key": f"idem-{uuid.uuid4().hex}",
        },
    )
    assert gen_resp.status_code == 202
    req_id = gen_resp.json()["request_id"]
    poll = client.get(f"/api/content/generation/{req_id}", headers=creator_headers)
    assert poll.status_code == 200
    item = poll.json()["results"][0]
    cid = item["content_id"]
    assert item["createdByName"] == "Jiya Creator"

    # Creator cannot directly set status to Approved via PUT (403)
    self_approve = client.put(
        f"/api/content/{cid}",
        headers=creator_headers,
        json={**item, "status": "Approved"},
    )
    assert self_approve.status_code == 403

    # Creator submits for approval -> Pending Approval
    sub_resp = client.put(
        f"/api/content/{cid}",
        headers=creator_headers,
        json={**item, "status": "Pending Approval", "submittedAt": "Dec 18, 2026"},
    )
    assert sub_resp.status_code == 200

    # Once Pending Approval, Creator CANNOT edit, regenerate, or delete (403)
    assert (
        client.put(
            f"/api/content/{cid}",
            headers=creator_headers,
            json={**sub_resp.json(), "text": "Sneaky edit"},
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/content/{cid}/regenerate", headers=creator_headers).status_code == 403
    )
    assert client.delete(f"/api/content/{cid}", headers=creator_headers).status_code == 403

    # Creator CANNOT review (approve/reject/request_changes), connect socials, or schedule (403)
    assert (
        client.post(
            f"/api/approvals/{cid}/review",
            headers=creator_headers,
            json={"decision": "approve"},
        ).status_code
        == 403
    )
    assert client.get("/api/linkedin/auth-url", headers=creator_headers).status_code == 403
    assert client.post("/api/linkedin/disconnect", headers=creator_headers).status_code == 403
    assert client.get("/api/google-calendar/auth-url", headers=creator_headers).status_code == 403
    assert (
        client.post(
            f"/api/content/{cid}/schedule",
            headers=creator_headers,
            json={"scheduledAt": "2026-12-25T10:00", "timeZone": "UTC"},
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/content/{cid}/publish-linkedin", headers=creator_headers).status_code
        == 403
    )

    # 2. Approver requests changes -> Creator can edit again & resubmit
    req_chg = client.post(
        f"/api/approvals/{cid}/review",
        headers=approver_headers,
        json={"decision": "request_changes", "comment": "Tighten CTA"},
    )
    assert req_chg.status_code == 200
    assert req_chg.json()["status"] == "Changes Requested"

    resub = client.put(
        f"/api/content/{cid}",
        headers=creator_headers,
        json={**req_chg.json(), "text": "Revised copy with CTA", "status": "Pending Approval"},
    )
    assert resub.status_code == 200

    # 3. Approver approves & schedules & generates too
    app_resp = client.post(
        f"/api/approvals/{cid}/review",
        headers=approver_headers,
        json={"decision": "approve", "comment": "Approved!"},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "Approved"

    # Approver can also generate drafts directly (use Instagram so LinkedIn Approved item isn't overwritten)
    approver_gen = client.post(
        "/api/content/generate",
        headers=approver_headers,
        json={
            "campaign_id": campaign_id,
            "channels": ["Instagram"],
            "additional_instructions": "Approver draft",
            "idempotency_key": f"idem-{uuid.uuid4().hex}",
        },
    )
    assert approver_gen.status_code == 202

    # Approver schedules (Google Calendar unconfigured -> skips GCal, saves Scheduled)
    sched = client.post(
        f"/api/content/{cid}/schedule",
        headers=approver_headers,
        json={"scheduledAt": "2026-12-25T10:00", "timeZone": "UTC"},
    )
    assert sched.status_code == 200
    assert sched.json()["status"] == "Scheduled"

    # Audit log attributes real authenticated actor ("Alex Approver")
    audit = client.get("/api/audit-log", headers=creator_headers, params={"search": "RBAC Campaign"})
    assert audit.status_code == 200
    actors = [(e["actor"], e["action"]) for e in audit.json()["entries"]]
    assert ("Alex Approver", "Approved") in actors
    assert ("Alex Approver", "Scheduled") in actors

    # Cleanup
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(GenerationRequest).filter(GenerationRequest.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(User).delete()
        db.commit()
    finally:
        db.close()
