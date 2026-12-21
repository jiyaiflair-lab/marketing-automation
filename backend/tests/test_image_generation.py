import base64
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch
import uuid

from fastapi.testclient import TestClient
import httpx
import pytest

from app import config
from app.database import SessionLocal, init_db
from app.main import app
from app.models import Campaign, ContentItem, LinkedInConnection, User
from app.services.image_generator import delete_media_file
from tests.auth_helpers import get_or_create_user_headers


@pytest.fixture()
def client():
    init_db()
    headers = get_or_create_user_headers()
    with TestClient(app, headers=headers) as test_client:
        yield test_client


def _fake_png_bytes() -> bytes:
    # Minimal valid PNG signature + payload bytes for test assertions
    return b"\x89PNG\r\n\x1a\n" + b"test-image-data"


def test_cloudflare_image_generation_rbac_and_linkedin_media_publish(
    client, monkeypatch, tmp_path
):
    monkeypatch.setattr(config, "MEDIA_DIR", tmp_path)
    monkeypatch.setattr(config, "CLOUDFLARE_ACCOUNT_ID", "cf-acct-123")
    monkeypatch.setattr(config, "CLOUDFLARE_API_TOKEN", "cf-token-xyz")
    monkeypatch.setattr(
        config, "CLOUDFLARE_IMAGE_MODEL", "@cf/black-forest-labs/flux-1-schnell"
    )
    monkeypatch.setattr(config, "CLOUDFLARE_WORKER_URL", "")

    creator_headers = get_or_create_user_headers(
        email="creator-img@marketflow.test",
        name="Image Creator",
        role="creator",
    )

    cfg_resp = client.get("/api/content/image-config", headers=creator_headers)
    assert cfg_resp.status_code == 200
    assert cfg_resp.json()["configured"] is True
    assert cfg_resp.json()["mode"] == "workers_ai_api"

    campaign_id = f"cmp-img-{uuid.uuid4().hex[:8]}"
    content_id = f"cnt-img-{uuid.uuid4().hex[:8]}"

    db = SessionLocal()
    try:
        db.query(LinkedInConnection).delete()
        db.add(
            LinkedInConnection(
                id="default",
                member_id="member-img-1",
                member_name="Alex Approver",
                access_token="li-valid-token",
                token_expires_at=datetime.now(timezone.utc) + timedelta(days=30),
            )
        )
        db.add(
            Campaign(
                campaign_id=campaign_id,
                campaign_name="Visual Launch",
                product_name="MarketFlow Vision",
                product_description="Automated marketing visuals",
                target_audience="B2B teams",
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
                title="Visual Launch — LinkedIn",
                campaign_name="Visual Launch",
                platform="LinkedIn",
                date="Dec 18, 2026",
                status="Draft",
                text="Check out our newest release!",
                generated_text="Check out our newest release!",
                variation_index=0,
                is_edited=False,
                reviewer_comments=[],
                activity_history=[],
            )
        )
        db.commit()
    finally:
        db.close()

    png_bytes = _fake_png_bytes()
    b64_png = base64.b64encode(png_bytes).decode("ascii")

    class FakeCloudflareClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            assert "api.cloudflare.com/client/v4/accounts/cf-acct-123/ai/run/" in url
            assert headers["Authorization"] == "Bearer cf-token-xyz"
            resp = MagicMock(spec=httpx.Response)
            resp.status_code = 200
            resp.headers = {"content-type": "application/json"}
            resp.json.return_value = {"success": True, "result": {"image": b64_png}}
            return resp

    with patch("app.services.image_generator.httpx.Client", FakeCloudflareClient):
        gen_resp = client.post(
            f"/api/content/{content_id}/generate-image",
            headers=creator_headers,
            json={"style": "Modern SaaS Editorial", "aspectRatio": "landscape"},
        )
        assert gen_resp.status_code == 200
        body = gen_resp.json()
        first_url = body["imageUrl"]
        assert first_url.startswith(f"/api/media/{content_id}-")
        assert "Modern SaaS Editorial" in body["imagePrompt"]

    # Media endpoint serves exact bytes
    media_resp = client.get(first_url)
    assert media_resp.status_code == 200
    assert media_resp.content == png_bytes
    assert media_resp.headers["content-type"] == "image/png"

    # Regenerate via custom Worker URL returning raw binary PNG -> deletes old file
    monkeypatch.setattr(config, "CLOUDFLARE_WORKER_URL", "https://img.example.workers.dev")

    class FakeWorkerClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            assert url == "https://img.example.workers.dev"
            resp = MagicMock(spec=httpx.Response)
            resp.status_code = 200
            resp.headers = {"content-type": "image/png"}
            resp.content = png_bytes
            return resp

    with patch("app.services.image_generator.httpx.Client", FakeWorkerClient):
        regen_resp = client.post(
            f"/api/content/{content_id}/generate-image",
            headers=creator_headers,
            json={"prompt": "Minimalist desk with analytics screen"},
        )
        assert regen_resp.status_code == 200
        second_url = regen_resp.json()["imageUrl"]
        assert second_url != first_url
        assert not (Path(tmp_path) / first_url.split("/")[-1]).exists()
        assert (Path(tmp_path) / second_url.split("/")[-1]).exists()

    # Submit for approval -> Creator cannot change or delete image once Pending Approval (403)
    sub_resp = client.put(
        f"/api/content/{content_id}",
        headers=creator_headers,
        json={**regen_resp.json(), "status": "Pending Approval"},
    )
    assert sub_resp.status_code == 200
    assert sub_resp.json()["imageUrl"] == second_url
    assert (
        client.post(
            f"/api/content/{content_id}/generate-image",
            headers=creator_headers,
            json={"prompt": "Blocked"},
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/content/{content_id}/image", headers=creator_headers).status_code
        == 403
    )

    # Approver approves & publishes to LinkedIn -> uploads image asset + posts shareMediaCategory=IMAGE
    app_resp = client.post(
        f"/api/approvals/{content_id}/review",
        json={"decision": "approve", "comment": "Visual looks sharp"},
    )
    assert app_resp.status_code == 200

    uploaded_bytes = []
    published_payloads = []

    class FakeLinkedInMediaClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            resp = MagicMock(spec=httpx.Response)
            if "assets?action=registerUpload" in url:
                resp.status_code = 200
                resp.json.return_value = {
                    "value": {
                        "asset": "urn:li:digitalmediaAsset:asset-777",
                        "uploadMechanism": {
                            "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest": {
                                "uploadUrl": "https://api.linkedin.com/mediaUpload/asset-777"
                            }
                        },
                    }
                }
                return resp
            if "ugcPosts" in url:
                published_payloads.append(json)
                resp.status_code = 201
                resp.headers = {"x-restli-id": "urn:li:share:img-post-1"}
                resp.json.return_value = {"id": "urn:li:share:img-post-1"}
                return resp
            raise AssertionError(f"Unexpected POST {url}")

        def put(self, url, headers=None, content=None):
            assert url == "https://api.linkedin.com/mediaUpload/asset-777"
            assert headers["Content-Type"] == "image/png"
            uploaded_bytes.append(content)
            resp = MagicMock(spec=httpx.Response)
            resp.status_code = 201
            return resp

    with patch("app.services.linkedin.httpx.Client", FakeLinkedInMediaClient):
        pub_resp = client.post(f"/api/content/{content_id}/publish-linkedin")
        assert pub_resp.status_code == 200
        assert pub_resp.json()["status"] == "Published"
        assert uploaded_bytes == [png_bytes]
        assert len(published_payloads) == 1
        share_content = published_payloads[0]["specificContent"][
            "com.linkedin.ugc.ShareContent"
        ]
        assert share_content["shareMediaCategory"] == "IMAGE"
        assert share_content["media"][0]["media"] == "urn:li:digitalmediaAsset:asset-777"

    # Cleanup
    delete_media_file(second_url)
    db = SessionLocal()
    try:
        db.query(ContentItem).filter(ContentItem.campaign_id == campaign_id).delete()
        db.query(Campaign).filter(Campaign.campaign_id == campaign_id).delete()
        db.query(LinkedInConnection).delete()
        db.commit()
    finally:
        db.close()
