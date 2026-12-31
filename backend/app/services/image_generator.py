import base64
import io
import logging
from pathlib import Path
import re
import uuid
import httpx
from PIL import Image, ImageOps

from .. import config
from ..models import Campaign, ContentItem
from .ai_router import generate_with_routing, has_configured_ai_provider

logger = logging.getLogger(__name__)

VISUAL_DIRECTOR_SYSTEM_PROMPT = """You are a senior commercial art director turning a marketing post or campaign brief into ONE concrete visual scene prompt for an AI image generator (Flux).

Return ONLY the finished visual prompt (55 to 110 words) — no labels, no quotes, no commentary, no bullet points.

<rules>
1. Translate abstract concepts into concrete, physical, photographable subjects, props, people, actions, environment, lighting, camera framing, and color palette.
   - Example: "manual spreadsheets stepping aside for automation" -> "A calm marketing strategist at a sunlit minimalist oak desk where messy stacks of paper forms and sticky notes on the left give way to a sleek, softly glowing laptop and tidy workspace on the right, warm editorial daylight, shallow depth of field."
2. Prioritize the generated post text when provided, grounded with the product and audience context. If no post copy exists yet, translate the full campaign brief into a compelling scene.
3. Always incorporate the user's additional image instructions into the visual scene (interpreting goals like "catchy / scroll-stopping" visually via bold contrast, expressive framing, or focal drama — NEVER repeat meta-phrases like "catchy image", "stop scrolling", or "convert leads").
4. When Framing is landscape, compose a wide horizontal shot with the main subject vertically centered in the middle band so wide cropping keeps the entire focal subject intact.
5. CRITICAL ANTI-GIBBERISH RULE: Never include words like "text", "words", "letters", "headline", "caption", "typography", "logo", "watermark", "no text", numbers, dates, years (such as 2026), hashtags, or emojis in your prompt. Describe clean blank screens, unlabelled surfaces, or pure photography/illustration so the image model never renders garbled letters.
</rules>"""

THEME_SCENE_TEMPLATES = (
    (
        ("spreadsheet", "manual", "automation", "workflow", "repetitive", "approval", "process"),
        "Modern sunlit minimalist desk where scattered paper checklists on one side give way to a sleek glowing laptop workspace and tidy espresso cup on the other, crisp editorial commercial photography, warm natural light, shallow depth of field",
    ),
    (
        ("team", "collaboration", "leadership", "meeting", "culture", "announcement"),
        "Marketing leaders collaborating around a bright modern studio table with natural daylight, warm wooden tones, authentic candid commercial photography, crisp focus",
    ),
    (
        ("launch", "release", "new", "announce", "product", "feature"),
        "Hero commercial studio composition featuring a sleek glowing glass interface floating above a minimalist architectural pedestal, dramatic soft rim lighting, clean editorial aesthetic",
    ),
    (
        ("growth", "analytics", "strategy", "planning", "quarter", "results"),
        "Focused strategist reviewing a clean luminous visual board in a glass-walled modern office at golden hour, balanced composition, crisp editorial photography",
    ),
)

DEFAULT_SCENE_TEMPLATE = (
    "Clean modern commercial editorial photography of an authentic workspace bathed in warm natural daylight, sleek laptop and subtle architectural depth, crisp focus, rich balanced color palette"
)

CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4/accounts"

CHANNEL_DEFAULT_RATIOS = {
    "LinkedIn": "landscape",
    "Instagram": "square",
    "Email": "landscape",
    "Internal Announcement": "landscape",
}

ASPECT_DIMENSIONS = {
    "landscape": (1200, 628),
    "square": (1024, 1024),
    "portrait": (864, 1080),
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


def _strip_non_visual_noise(raw: str) -> str:
    cleaned = re.sub(r"#\S+", "", raw or "")
    cleaned = re.sub(r"\b(?:19|20)\d{2}\b", "", cleaned)
    cleaned = re.sub(r"\b(?:no text|no watermarks?|no logos?|stop scrolling|scroll-stopping)\b", "", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip(" ,.-")


def _build_visual_director_input(
    item: ContentItem,
    campaign: Campaign | None = None,
    *,
    custom_prompt: str | None = None,
    style: str = "",
    aspect_ratio: str | None = None,
) -> str:
    post_text = (item.text or "").strip()
    has_post_copy = bool(post_text)

    product = (campaign.product_name if campaign else item.campaign_name) or item.campaign_name
    audience = (campaign.target_audience if campaign else "") or "marketing professionals"
    tone = (campaign.tone if campaign else "") or "Professional"
    ratio = (aspect_ratio or "").strip().lower() or CHANNEL_DEFAULT_RATIOS.get(
        item.platform, "square"
    )

    sections = [
        f"Target Platform: {item.platform} (Framing: {ratio})",
        f"Tone: {tone}",
    ]

    if has_post_copy:
        sections.append(f"Primary Context — Generated Post Copy:\n{post_text}")
        sections.append(
            "Supporting Brand Context:\n"
            f"- Product/Service: {product}\n"
            f"- Target Audience: {audience}"
        )
        if campaign and campaign.objective:
            sections.append(f"- Objective: {campaign.objective}")
    else:
        sections.append(
            "Primary Context — Campaign Brief (post copy not generated yet):\n"
            f"- Campaign Name: {(campaign.campaign_name if campaign else item.campaign_name) or ''}\n"
            f"- Product/Service: {product}\n"
            f"- Description: {(campaign.product_description if campaign else '') or 'Modern marketing solution'}\n"
            f"- Target Audience: {audience}\n"
            f"- Objective: {(campaign.objective if campaign else '') or 'Brand Awareness'}\n"
            f"- Key Messages: {(campaign.key_messages if campaign else '') or 'None'}"
        )

    clean_user_notes = (custom_prompt or "").strip()
    sections.append(
        f"User's Additional Image Details:\n{clean_user_notes if clean_user_notes else 'None'}"
    )
    if (style or "").strip():
        sections.append(f"Requested Visual Style: {style.strip()}")

    return "\n\n".join(sections)


def _fallback_scene_prompt(
    item: ContentItem,
    campaign: Campaign | None = None,
    *,
    custom_prompt: str | None = None,
    style: str = "",
) -> str:
    combined_source = " ".join(
        [
            item.text or "",
            campaign.product_description if campaign else "",
            campaign.objective if campaign else "",
            campaign.key_messages if campaign else "",
        ]
    ).lower()

    scene = DEFAULT_SCENE_TEMPLATE
    for keywords, template in THEME_SCENE_TEMPLATES:
        if any(kw in combined_source for kw in keywords):
            scene = template
            break

    parts = [scene]
    clean_custom = _strip_non_visual_noise(custom_prompt or "")
    if clean_custom:
        parts.append(clean_custom)
    if (style or "").strip():
        parts.append(f"{style.strip()} aesthetic")
    return ". ".join(parts)


def build_image_prompt(
    item: ContentItem,
    campaign: Campaign | None = None,
    *,
    custom_prompt: str | None = None,
    style: str = "",
    aspect_ratio: str | None = None,
) -> str:
    """
    Translates post copy (or campaign brief when copy isn't generated yet) + user image details
    into a concrete visual scene prompt via the AI router, with a clean theme-based fallback.
    """
    if has_configured_ai_provider():
        director_input = _build_visual_director_input(
            item,
            campaign,
            custom_prompt=custom_prompt,
            style=style,
            aspect_ratio=aspect_ratio,
        )
        try:
            scene_prompt, provider_name, _ = generate_with_routing(
                director_input,
                system_prompt=VISUAL_DIRECTOR_SYSTEM_PROMPT,
            )
            cleaned = _strip_non_visual_noise(scene_prompt)
            if cleaned:
                logger.info("Built visual director image prompt via %s", provider_name)
                return cleaned
        except Exception as exc:
            logger.warning("Visual director prompt translation failed, using fallback: %s", exc)

    return _fallback_scene_prompt(
        item,
        campaign,
        custom_prompt=custom_prompt,
        style=style,
    )


def _detect_mime_type(data: bytes, content_type_header: str = "") -> str:
    ct = (content_type_header or "").split(";")[0].strip().lower()
    if ct in ("image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"):
        return "image/jpeg" if ct == "image/jpg" else ct
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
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


def fit_image_to_dimensions(
    image_bytes: bytes, mime_type: str, *, width: int, height: int
) -> tuple[bytes, str]:
    """
    Center-crops and resizes a generated image to exact target dimensions (e.g. 1200x628 for LinkedIn)
    so social feeds display it edge-to-edge without black letterbox/pillarbox bars.
    """
    if width <= 0 or height <= 0:
        return image_bytes, mime_type

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            if img.size == (width, height):
                return image_bytes, mime_type

            fitted = ImageOps.fit(
                img,
                (width, height),
                method=Image.Resampling.LANCZOS,
                centering=(0.5, 0.5),
            )
            out_buf = io.BytesIO()
            fmt = {
                "image/jpeg": "JPEG",
                "image/webp": "WEBP",
                "image/png": "PNG",
            }.get(mime_type, "PNG")

            if fmt == "JPEG":
                if fitted.mode in ("RGBA", "LA", "P"):
                    fitted = fitted.convert("RGB")
                fitted.save(out_buf, format="JPEG", quality=92, optimize=True)
                return out_buf.getvalue(), "image/jpeg"
            if fmt == "WEBP":
                fitted.save(out_buf, format="WEBP", quality=92)
                return out_buf.getvalue(), "image/webp"
            fitted.save(out_buf, format="PNG", optimize=True)
            return out_buf.getvalue(), "image/png"
    except Exception:
        # Preserve raw bytes if input isn't a decodable raster image (e.g. synthetic test payloads)
        return image_bytes, mime_type


def generate_image_bytes(
    prompt: str, *, width: int = 1200, height: int = 628
) -> tuple[bytes, str]:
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

    raw_bytes, mime_type = _extract_image_from_response(resp)
    return fit_image_to_dimensions(raw_bytes, mime_type, width=width, height=height)


def save_generated_image(content_id: str, image_bytes: bytes, mime_type: str) -> str:
    """Saves generated image bytes to backend/media/generated and returns its /api/media/... URL."""
    ext = {
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp",
        "image/gif": "gif",
    }.get(mime_type, "png")

    media_dir = Path(config.MEDIA_DIR)
    media_dir.mkdir(parents=True, exist_ok=True)
    safe_cid = re.sub(r"[^a-zA-Z0-9_-]", "", content_id) or "img"
    filename = f"{safe_cid}-{uuid.uuid4().hex[:8]}.{ext}"
    (media_dir / filename).write_bytes(image_bytes)
    return f"/api/media/{filename}"


MAX_UPLOAD_IMAGE_BYTES = 8 * 1024 * 1024
MAX_UPLOAD_IMAGE_DIMENSION = 2048


def process_uploaded_image(image_data: str) -> tuple[bytes, str]:
    """Validates and normalizes a user-uploaded base64/data-URL image."""
    raw = (image_data or "").strip()
    if "," in raw and raw.lower().startswith("data:"):
        header, b64_part = raw.split(",", 1)
        if not header.lower().startswith("data:image/"):
            raise ImageGenerationError("Uploaded file must be an image (PNG, JPEG, WebP, or GIF).")
    else:
        b64_part = raw

    try:
        decoded = base64.b64decode(b64_part, validate=True)
    except Exception as exc:
        raise ImageGenerationError("Invalid base64 image data.") from exc

    if not decoded:
        raise ImageGenerationError("Uploaded image file is empty.")
    if len(decoded) > MAX_UPLOAD_IMAGE_BYTES:
        raise ImageGenerationError("Image must be 8 MB or smaller.")

    try:
        with Image.open(io.BytesIO(decoded)) as img:
            img_format = (img.format or "").upper()
            if img_format not in ("PNG", "JPEG", "JPG", "WEBP", "GIF"):
                raise ImageGenerationError(
                    "Unsupported image format. Upload a PNG, JPEG, WebP, or GIF image."
                )
            if img_format == "GIF":
                if max(img.size) > MAX_UPLOAD_IMAGE_DIMENSION:
                    raise ImageGenerationError(
                        f"GIF dimensions must be {MAX_UPLOAD_IMAGE_DIMENSION}px or smaller."
                    )
                return decoded, "image/gif"
            img = ImageOps.exif_transpose(img)
            if max(img.size) > MAX_UPLOAD_IMAGE_DIMENSION:
                img.thumbnail((MAX_UPLOAD_IMAGE_DIMENSION, MAX_UPLOAD_IMAGE_DIMENSION))

            out = io.BytesIO()
            if img_format in ("JPEG", "JPG"):
                if img.mode in ("RGBA", "LA", "P"):
                    img = img.convert("RGB")
                img.save(out, format="JPEG", quality=90, optimize=True)
                return out.getvalue(), "image/jpeg"
            if img_format == "WEBP":
                if img.mode not in ("RGB", "RGBA"):
                    img = img.convert("RGBA")
                img.save(out, format="WEBP", quality=90)
                return out.getvalue(), "image/webp"
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA")
            img.save(out, format="PNG", optimize=True)
            return out.getvalue(), "image/png"
    except ImageGenerationError:
        raise
    except Exception as exc:
        raise ImageGenerationError("Could not read uploaded image. Try another PNG, JPEG, or WebP file.") from exc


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
        ".gif": "image/gif",
    }.get(ext, _detect_mime_type(data))
    return data, mime


def delete_media_file(image_url: str | None) -> None:
    path = resolve_media_path(image_url)
    if path:
        try:
            path.unlink()
        except Exception as exc:
            logger.warning("Could not delete media file %s: %s", path, exc)
