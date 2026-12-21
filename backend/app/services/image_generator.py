import base64
import logging
from pathlib import Path
import re
import uuid
import httpx

from .. import config
from ..models import Campaign, ContentItem

logger = logging.getLogger(__name__)

CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4/accounts"

CHANNEL_DEFAULT_RATIOS = {
    "LinkedIn": "landscape",
    "Instagram": "square",
    "Internal Announcement": "landscape",
}

ASPECT_DIMENSIONS = {
    "landscape": (1024, 768),
    "square": (1024, 1024),
    "portrait": (768, 1024),
}


class ImageGenerationNotConfiguredError(RuntimeError):
    """Raised when Cloudflare Workers AI credentials or Worker URL are missing."""


class ImageGenerationError(RuntimeError):
    """Raised when Cloudflare Workers AI fails to generate an image."""


def is_cloudflare_image_configured() -> bool:
    return bool(config.CLOUDFLARE_WORKER_URL) or bool(
        config.CLOUDFLARE_ACCOUNT_ID and config.CLOUDFLARE_API_TOKEN
    )


def get_image_mode() -> str:
    if config.CLOUDFLARE_WORKER_URL:
        return "worker_url"
    if config.CLOUDFLARE_ACCOUNT_ID and config.CLOUDFLARE_API_TOKEN:
        return "workers_ai_api"
    return "unconfigured"


def get_channel_dimensions(platform: str, aspect_ratio: str | None = None) -> tuple[int, int]:
    ratio = (aspect_ratio or "").strip().lower() or CHANNEL_DEFAULT_RATIOS.get(
        platform, "square"
    )
    return ASPECT_DIMENSIONS.get(ratio, ASPECT_DIMENSIONS["square"])


def build_image_prompt(
    item: ContentItem,
    campaign: Campaign | None = None,
    *,
    custom_prompt: str | None = None,
    style: str = "",
) -> str:
    """Builds a clean visual prompt from custom input or from the campaign brief and post copy."""
    clean_custom = (custom_prompt or "").strip()
    clean_style = (style or "").strip()

    if clean_custom:
        base_prompt = clean_custom
    else:
        product = (campaign.product_name if campaign else item.campaign_name) or "modern SaaS product"
        desc = (campaign.product_description if campaign else "") or ""
        audience = (campaign.target_audience if campaign else "") or "marketing teams"
        objective = (campaign.objective if campaign else "") or "brand awareness"
        excerpt = re.sub(r"\s+", " ", (item.text or "").strip())[:180]

        parts = [
            f"Editorial marketing visual for {product}",
            f"for {audience}" if audience else "",
            f"highlighting {objective.lower()}" if objective else "",
        ]
        if desc:
            parts.append(desc[:160])
        elif excerpt:
            parts.append(excerpt)

        base_prompt = ", ".join(p for p in parts if p)
        base_prompt = (
            f"{base_prompt}. High-craft modern commercial photography and clean abstract UI composition, "
            "balanced lighting, crisp details, no embedded text, no watermarks, no logos."
        )

    if clean_style:
        return f"{base_prompt}. Visual style: {clean_style}"
    return base_prompt


def _detect_mime_type(data: bytes, content_type_header: str = "") -> str:
    ct = (content_type_header or "").split(";")[0].strip().lower()
    if ct in ("image/png", "image/jpeg", "image/jpg", "image/webp"):
        return "image/jpeg" if ct == "image/jpg" else ct
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/png"


def _decode_base64_image(raw_value: str) -> bytes:
    cleaned = raw_value.strip()
    if cleaned.startswith("data:") and "," in cleaned:
        cleaned = cleaned.split(",", 1)[1]
    return base64.b64decode(cleaned)


def _extract_image_from_response(resp: httpx.Response) -> tuple[bytes, str]:
    content_type = (resp.headers.get("content-type") or "").lower()
    if content_type.startswith("image/") or content_type == "application/octet-stream":
        if not resp.content:
            raise ImageGenerationError("Cloudflare Workers AI returned an empty image.")
        return resp.content, _detect_mime_type(resp.content, content_type)

    try:
        data = resp.json()
    except Exception as exc:
        raise ImageGenerationError("Cloudflare Workers AI returned an unreadable response.") from exc

    if isinstance(data, dict):
        if data.get("success") is False:
            errors = data.get("errors") or []
            msg = (
                errors[0].get("message")
                if errors and isinstance(errors[0], dict)
                else str(errors or data.get("message") or "Generation rejected")
            )
            raise ImageGenerationError(f"Cloudflare Workers AI error: {msg}")

        result = data.get("result")
        b64_candidate = None
        if isinstance(result, dict):
            b64_candidate = result.get("image") or result.get("b64_json")
        elif isinstance(result, str):
            b64_candidate = result
        if not b64_candidate:
            b64_candidate = data.get("image") or data.get("b64_json")

        if isinstance(b64_candidate, str) and b64_candidate.strip():
            raw_bytes = _decode_base64_image(b64_candidate)
            return raw_bytes, _detect_mime_type(raw_bytes)

    raise ImageGenerationError("Cloudflare Workers AI response did not contain image data.")


def generate_image_bytes(prompt: str, *, width: int = 1024, height: int = 768) -> tuple[bytes, str]:
    """Calls Cloudflare Workers AI (custom Worker URL or direct REST API) and returns (bytes, mime_type)."""
    if not is_cloudflare_image_configured():
        raise ImageGenerationNotConfiguredError(
            "Cloudflare Workers AI is not configured. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (or CLOUDFLARE_WORKER_URL) to backend/.env."
        )

    headers: dict[str, str] = {"Content-Type": "application/json"}
    if config.CLOUDFLARE_API_TOKEN:
        headers["Authorization"] = f"Bearer {config.CLOUDFLARE_API_TOKEN}"

    if config.CLOUDFLARE_WORKER_URL:
        url = config.CLOUDFLARE_WORKER_URL
        payload: dict = {"prompt": prompt, "width": width, "height": height}
    else:
        model = config.CLOUDFLARE_IMAGE_MODEL or "@cf/black-forest-labs/flux-1-schnell"
        url = f"{CLOUDFLARE_API_BASE}/{config.CLOUDFLARE_ACCOUNT_ID}/ai/run/{model}"
        if "flux" in model.lower():
            payload = {"prompt": prompt, "steps": 4}
        else:
            payload = {"prompt": prompt, "width": width, "height": height}

    with httpx.Client(timeout=config.IMAGE_TIMEOUT_SECONDS) as client:
        resp = client.post(url, headers=headers, json=payload)
        # Fallback if a custom Worker or model rejects width/height/steps extras
        if resp.status_code == 400 and set(payload.keys()) != {"prompt"}:
            resp = client.post(url, headers=headers, json={"prompt": prompt})

    if resp.status_code == 401 or resp.status_code == 403:
        raise ImageGenerationError(
            "Cloudflare Workers AI rejected authentication. Check CLOUDFLARE_API_TOKEN in backend/.env."
        )
    if resp.status_code >= 400:
        detail = ""
        try:
            err_json = resp.json()
            errors = err_json.get("errors") or []
            if errors and isinstance(errors[0], dict):
                detail = errors[0].get("message", "")
            else:
                detail = err_json.get("message") or err_json.get("error") or ""
        except Exception:
            detail = (resp.text or "").strip()[:200]
        raise ImageGenerationError(
            f"Cloudflare Workers AI failed (HTTP {resp.status_code})"
            + (f": {detail}" if detail else ".")
        )

    return _extract_image_from_response(resp)


def save_generated_image(content_id: str, image_bytes: bytes, mime_type: str) -> str:
    """Saves generated image bytes to backend/media/generated and returns its /api/media/... URL."""
    ext = {
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp",
    }.get(mime_type, "png")

    media_dir = Path(config.MEDIA_DIR)
    media_dir.mkdir(parents=True, exist_ok=True)
    safe_cid = re.sub(r"[^a-zA-Z0-9_-]", "", content_id) or "img"
    filename = f"{safe_cid}-{uuid.uuid4().hex[:8]}.{ext}"
    (media_dir / filename).write_bytes(image_bytes)
    return f"/api/media/{filename}"


def resolve_media_path(filename_or_url: str | None) -> Path | None:
    if not filename_or_url:
        return None
    raw = str(filename_or_url).strip()
    if raw.startswith("/api/media/"):
        raw = raw[len("/api/media/") :]
    if not raw or "/" in raw or "\\" in raw or ".." in raw:
        return None
    media_dir = Path(config.MEDIA_DIR).resolve()
    target = (media_dir / raw).resolve()
    if target.parent != media_dir or not target.is_file():
        return None
    return target


def read_media_file(filename_or_url: str | None) -> tuple[bytes, str] | None:
    path = resolve_media_path(filename_or_url)
    if not path:
        return None
    data = path.read_bytes()
    ext = path.suffix.lower()
    mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
    }.get(ext, _detect_mime_type(data))
    return data, mime


def delete_media_file(image_url: str | None) -> None:
    path = resolve_media_path(image_url)
    if path:
        try:
            path.unlink()
        except Exception as exc:
            logger.warning("Could not delete media file %s: %s", path, exc)
