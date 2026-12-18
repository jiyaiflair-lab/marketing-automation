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
from app.models import Campaign, ContentItem, GoogleCalendarConnection, OAuthState
from tests.auth_helpers import get_or_create_user_headers


@pytest.fixture()
def client():
    init_db()
    headers = get_or_create_user_headers()
    with TestClient(app, headers=headers) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def preserve_real_google_connection():
    """Preserves any live user Google Calendar connection and content Google links across test runs."""
    snapshot = None
    content_links = []
    db = SessionLocal()
    try:
        existing = db.get(GoogleCalendarConnection, "default")
        if existing:
            snapshot = {
                "id": existing.id,
                "account_email": existing.account_email,
                "access_token": existing.access_token,
                "refresh_token": existing.refresh_token,
                "token_expires_at": existing.token_expires_at,
                "selected_calendar_id": existing.selected_calendar_id,
                "selected_calendar_name": existing.selected_calendar_name,
            }
        content_links = [
            (item.content_id, item.google_event_id, item.google_calendar_id)
            for item in db.query(ContentItem).all()
        ]
    finally:
        db.close()

    try:
        yield
    finally:
        restore_db = SessionLocal()
        try:
            for cid, geid, gcid in content_links:
                row = restore_db.get(ContentItem, cid)
                if row:
                    row.google_event_id = geid
                    row.google_calendar_id = gcid
            restore_db.query(GoogleCalendarConnection).delete()
            restore_db.query(OAuthState).delete()
            if snapshot:
                restore_db.add(GoogleCalendarConnection(**snapshot))
            restore_db.commit()
        finally:
            restore_db.close()


def _http_resp(status_code: int, payload: dict | None = None):
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.json.return_value = payload or {}
    if status_code >= 400:
        req = httpx.Request("GET", "https://www.googleapis.com")
        resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            f"HTTP {status_code}", request=req, response=resp
        )
    else:
        resp.raise_for_status.return_value = None
    return resp


def test_google_calendar_oauth_and_two_way_schedule_sync(client, monkeypatch):
    monkeypatch.setattr(config, "GOOGLE_CLIENT_ID", "gcal-client-id")
    monkeypatch.setattr(config, "GOOGLE_CLIENT_SECRET", "gcal-client-secret")
    monkeypatch.setattr(
        config, "GOOGLE_REDIRECT_URI", "http://localhost:8000/api/google-calendar/callback"
    )
    monkeypatch.setattr(config, "FRONTEND_APP_URL", "http://localhost:5173")

    # Clean any existing connection before test
    db = SessionLocal()
    try:
        db.query(GoogleCalendarConnection).delete()
        db.query(OAuthState).delete()
        db.commit()
    finally:
        db.close()

    # 1. Status initially disconnected
    st = client.get("/api/google-calendar/status")
    assert st.status_code == 200
    assert st.json()["configured"] is True
    assert st.json()["connected"] is False

    # 2. Generate OAuth URL
    auth_resp = client.get(
        "/api/google-calendar/auth-url",
        params={"redirect": "http://localhost:5173/calendar"},
    )
    assert auth_resp.status_code == 200
    auth_url = auth_resp.json()["authUrl"]
    parsed_qs = parse_qs(urlparse(auth_url).query)
    state = parsed_qs["state"][0]
    assert parsed_qs["client_id"][0] == "gcal-client-id"
    assert parsed_qs["access_type"][0] == "offline"

    # 3. OAuth callback exchanges code & stores tokens
    def fake_post(self, url, data=None, headers=None, json=None, params=None):
        if "oauth2.googleapis.com/token" in url:
            if data and data.get("grant_type") == "refresh_token":
                return _http_resp(
                    200, {"access_token": "refreshed-access-token", "expires_in": 3600}
                )
            return _http_resp(
                200,
                {
                    "access_token": "initial-access-token",
                    "refresh_token": "persist-refresh-token",
                    "expires_in": 3600,
                },
            )
        if "/events" in url:
            assert json["start"]["timeZone"] == "America/New_York"
            return _http_resp(201, {"id": "g-ev-101"})
        if "oauth2.googleapis.com/revoke" in url:
            return _http_resp(200, {})
        raise AssertionError(f"Unexpected POST {url}")

    def fake_get(self, url, headers=None, params=None):
        if "userinfo" in url:
            return _http_resp(200, {"email": "maya@marketflow.io"})
        if url.endswith("/events"):
            return _http_resp(
                200,
                {
                    "items": [
                        {
                            "id": "g-ev-existing",
                            "summary": "Team Sync",
                            "start": {"dateTime": "2026-12-20T09:00:00Z"},
                            "end": {"dateTime": "2026-12-20T09:30:00Z"},
                            "htmlLink": "https://calendar.google.com/event?eid=1",
                        }
                    ]
                },
            )
        if url.endswith("/calendars/primary"):
            return _http_resp(200, {"id": "maya@marketflow.io", "summary": "Maya Primary"})
        if "/calendarList" in url:
            return _http_resp(
                200,
                {
                    "items": [
                        {
                            "id": "primary",
                            "summary": "Maya Primary",
                            "primary": True,
                            "timeZone": "America/New_York",
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected GET {url}")

    def fake_patch(self, url, headers=None, json=None):
        assert "g-ev-101" in url
        return _http_resp(200, {"id": "g-ev-101"})

    def fake_delete(self, url, headers=None):
        assert "g-ev-101" in url
        return _http_resp(204, {})

    class FakeGoogleHttpClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, data=None, headers=None, json=None, params=None):
            return fake_post(self, url, data=data, headers=headers, json=json, params=params)

        def get(self, url, headers=None, params=None):
            return fake_get(self, url, headers=headers, params=params)

        def patch(self, url, headers=None, json=None):
            return fake_patch(self, url, headers=headers, json=json)

        def delete(self, url, headers=None):
            return fake_delete(self, url, headers=headers)

    campaign_id = f"cmp-gcal-{uuid.uuid4().hex[:8]}"
    content_id = f"cnt-gcal-{uuid.uuid4().hex[:8]}"

    with patch("app.services.google_calendar.httpx.Client", FakeGoogleHttpClient):
        cb_resp = client.get(
            "/api/google-calendar/callback",
            params={"code": "auth-code-123", "state": state},
            follow_redirects=False,
        )
        assert cb_resp.status_code in (302, 307)
        assert "gcal=connected" in cb_resp.headers["location"]

        st_conn = client.get("/api/google-calendar/status")
        assert st_conn.status_code == 200
        assert st_conn.json()["connected"] is True
        assert st_conn.json()["accountEmail"] == "maya@marketflow.io"

        # Force token expiry to test automatic refresh_token flow
        db = SessionLocal()
        try:
            conn = db.get(GoogleCalendarConnection, "default")
            conn.token_expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
            db.commit()
        finally:
            db.close()

        ev_resp = client.get(
            "/api/google-calendar/events",
            params={
                "start": "2026-12-01T00:00:00Z",
                "end": "2026-12-31T23:59:59Z",
            },
        )
        assert ev_resp.status_code == 200
        assert len(ev_resp.json()) == 1
        assert ev_resp.json()[0]["title"] == "Team Sync"

        # Create campaign + Approved content item to test two-way schedule sync
        db = SessionLocal()
        try:
            db.add(
                Campaign(
                    campaign_id=campaign_id,
                    campaign_name="GCal Sync Campaign",
                    product_name="MarketFlow",
                    product_description="Sync test",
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
                    title="GCal Sync Campaign — LinkedIn",
                    campaign_name="GCal Sync Campaign",
                    platform="LinkedIn",
                    date="Dec 17, 2026",
                    status="Approved",
                    text="Launch post copy",
                    generated_text="Launch post copy",
                    variation_index=0,
                    is_edited=False,
                    reviewer_comments=[],
                    activity_history=[],
                )
            )
            db.commit()
        finally:
            db.close()

        # Schedule -> creates g-ev-101
        sched_resp = client.post(
            f"/api/content/{content_id}/schedule",
            json={
                "scheduledAt": "2026-12-22T10:00",
                "timeZone": "America/New_York",
                "actor": "Maya Lin",
            },
        )
        assert sched_resp.status_code == 200
        assert sched_resp.json()["status"] == "Scheduled"
        assert sched_resp.json()["googleEventId"] == "g-ev-101"

        # Reschedule -> patches g-ev-101
        resched_resp = client.post(
            f"/api/content/{content_id}/schedule",
            json={
                "scheduledAt": "2026-12-23T14:30",
                "timeZone": "America/New_York",
                "actor": "Maya Lin",
            },
        )
        assert resched_resp.status_code == 200
        assert resched_resp.json()["scheduledAt"] == "2026-12-23T14:30"

        # Cancel -> returns to Approved & deletes g-ev-101
        cancel_resp = client.post(
            f"/api/content/{content_id}/cancel-schedule",
            json={"actor": "Maya Lin"},
        )
        assert cancel_resp.status_code == 200
        assert cancel_resp.json()["status"] == "Approved"
        assert cancel_resp.json()["googleEventId"] is None

        # Backfill endpoint test: set item back to Scheduled without google_event_id and sync
        db = SessionLocal()
        try:
            row = db.get(ContentItem, content_id)
            row.status = "Scheduled"
            row.scheduled_at = "2026-12-25T12:05"
            row.google_event_id = None
            row.google_calendar_id = None
            db.commit()
        finally:
            db.close()

        sync_resp = client.post(
            "/api/google-calendar/sync-scheduled",
            params={"timeZone": "America/New_York"},
        )
        assert sync_resp.status_code == 200
        assert sync_resp.json()["syncedCount"] >= 1

        db = SessionLocal()
        try:
            synced_row = db.get(ContentItem, content_id)
            assert synced_row.google_event_id == "g-ev-101"
        finally:
            db.close()

        # Disconnect -> clears connection cleanly
        disc_resp = client.post("/api/google-calendar/disconnect")
        assert disc_resp.status_code == 200
        assert disc_resp.json()["connected"] is False

    # Cleanup
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(GoogleCalendarConnection).delete()
        db.query(OAuthState).delete()
        db.commit()
    finally:
        db.close()
