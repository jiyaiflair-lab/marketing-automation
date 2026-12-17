from unittest.mock import MagicMock, patch
import httpx

from app import config
from app.services import ai_router


def _mock_response(status_code: int, json_body: dict):
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.json.return_value = json_body
    if status_code >= 400:
        req = httpx.Request("POST", "https://example.com")
        resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            f"HTTP {status_code}", request=req, response=resp
        )
    else:
        resp.raise_for_status.return_value = None
    return resp


def test_routing_order_nvidia_first(monkeypatch):
    monkeypatch.setattr(config, "NVIDIA_API_KEY", "nv-test")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "gem-test")
    monkeypatch.setattr(config, "MISTRAL_API_KEY", "mis-test")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "oa-test")

    called_urls = []

    def fake_post(self, url, headers=None, json=None):
        called_urls.append(url)
        assert json["messages"][0]["content"] == ai_router.SYSTEM_PROMPT
        return _mock_response(
            200, {"choices": [{"message": {"content": "Fresh LinkedIn copy from NVIDIA."}}]}
        )

    with patch.object(httpx.Client, "post", fake_post):
        text, provider, model = ai_router.generate_with_routing("Channel: LinkedIn")

    assert text == "Fresh LinkedIn copy from NVIDIA."
    assert provider == "nvidia"
    assert model == config.NVIDIA_MODEL
    assert called_urls == ["https://integrate.api.nvidia.com/v1/chat/completions"]


def test_routing_fallback_nvidia_to_gemini_to_mistral_to_openai(monkeypatch):
    monkeypatch.setattr(config, "NVIDIA_API_KEY", "nv-test")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "gem-test")
    monkeypatch.setattr(config, "MISTRAL_API_KEY", "mis-test")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "oa-test")

    called_urls = []

    def fake_post(self, url, headers=None, json=None):
        called_urls.append(url)
        if "nvidia" in url:
            return _mock_response(503, {"error": "overloaded"})
        if "generativelanguage" in url:
            assert json["system_instruction"]["parts"][0]["text"] == ai_router.SYSTEM_PROMPT
            return _mock_response(429, {"error": "rate limited"})
        if "mistral" in url:
            return _mock_response(500, {"error": "server error"})
        if "openai" in url:
            return _mock_response(
                200, {"choices": [{"message": {"content": '"OpenAI fallback copy"'}}]}
            )
        raise AssertionError(f"Unexpected URL: {url}")

    with patch.object(httpx.Client, "post", fake_post):
        text, provider, model = ai_router.generate_with_routing("Channel: Instagram")

    assert text == "OpenAI fallback copy"
    assert provider == "openai"
    assert model == config.OPENAI_MODEL
    assert len(called_urls) == 4
    assert "nvidia" in called_urls[0]
    assert "generativelanguage" in called_urls[1]
    assert "mistral" in called_urls[2]
    assert "openai" in called_urls[3]
