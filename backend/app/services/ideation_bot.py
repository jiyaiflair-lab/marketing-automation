import json
import logging
import re
import uuid

import httpx

from .. import config
from .ai_router import generate_with_routing, has_configured_ai_provider
from .trend_sources import gather_trends

logger = logging.getLogger(__name__)

IDEATION_SYSTEM_PROMPT = """You are MarketFlow AI's conversational Content Ideation Strategist.
Your job is to brainstorm sharp, timely, channel-specific marketing content ideas grounded in the provided live trend signals and/or web search results.

Return ONLY valid JSON with this exact shape (no markdown fences, no commentary outside JSON):
{
  "reply": "A concise, helpful conversational response (2-4 sentences). If the user asked a follow-up question or requested refinement, address it directly.",
  "ideas": [
    {
      "title": "Short punchy idea title",
      "channel": "LinkedIn | Instagram | Email | Internal Announcement",
      "hook": "Scroll-stopping opening line or email subject line",
      "angle": "1-2 sentence content angle / key takeaway",
      "whyTrending": "Why this resonates right now based on the live trend/search signal",
      "format": "e.g. Text post, Carousel, Reel script, Newsletter, Memo",
      "cta": "One clear call to action",
      "sourceUrls": ["https://exact-url-from-sources-only"]
    }
  ]
}

Rules:
- Only include URLs in `sourceUrls` that came directly from the provided sources or live search results. Never invent URLs, stats, or dates.
- Tailor ideas to the selected channels (LinkedIn, Instagram, Email, Internal Announcement) and target audience.
- If the user's message is a simple greeting or clarification question that doesn't call for new ideas, return `"ideas": []` and ask a quick focused question in `"reply"`.
- Keep ideas concrete, actionable, and free of generic fluff."""


def _build_search_query(user_message: str, context: dict) -> str:
    niche = (context.get("niche") or "").strip()
    audience = (context.get("audience") or "").strip()
    parts = [p for p in [niche, user_message.strip()[:120], audience] if p]
    combined = " ".join(parts)
    return re.sub(r"\s+", " ", combined).strip()[:180]


def _extract_json_object(raw: str) -> dict:
    text = (raw or "").strip()
    fence = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", text)
    if fence:
        text = fence.group(1).strip()
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return {"reply": text, "ideas": []}


def _sanitize_ideas(raw_ideas: list | None, allowed_urls: set[str], default_channels: list[str]) -> list[dict]:
    if not isinstance(raw_ideas, list):
        return []
    fallback_channel = default_channels[0] if default_channels else "LinkedIn"
    valid_channels = {"LinkedIn", "Instagram", "Email", "Internal Announcement"}
    cleaned: list[dict] = []
    for item in raw_ideas[:8]:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        channel = str(item.get("channel") or fallback_channel).strip()
        if channel not in valid_channels:
            channel = fallback_channel
        raw_urls = item.get("sourceUrls") if isinstance(item.get("sourceUrls"), list) else []
        verified_urls = [
            str(u).strip()
            for u in raw_urls
            if isinstance(u, str) and (not allowed_urls or u.strip() in allowed_urls) and u.strip().startswith(("http://", "https://"))
        ]
        cleaned.append(
            {
                "id": f"idea-{uuid.uuid4().hex[:8]}",
                "title": title[:160],
                "channel": channel,
                "hook": str(item.get("hook") or "").strip()[:300],
                "angle": str(item.get("angle") or "").strip()[:500],
                "whyTrending": str(item.get("whyTrending") or "").strip()[:350],
                "format": str(item.get("format") or "").strip()[:100],
                "cta": str(item.get("cta") or "").strip()[:220],
                "sourceUrls": verified_urls[:4],
            }
        )
    return cleaned


def _format_user_prompt(
    *,
    user_message: str,
    context: dict,
    history: list[dict],
    trend_items: list[dict],
) -> str:
    channels = context.get("channels") or ["LinkedIn", "Instagram"]
    parts = [
        "Brand / Campaign Context:",
        f"- Niche / Product: {context.get('niche') or 'Not specified'}",
        f"- Target Audience: {context.get('audience') or 'Not specified'}",
        f"- Objective: {context.get('objective') or 'Brand Awareness'}",
        f"- Target Channels: {', '.join(channels)}",
        f"- Region: {context.get('region') or 'US'}",
    ]

    if trend_items:
        parts.append("\nLive Trend & News Signals (cite exact URLs in sourceUrls when relevant):")
        for idx, item in enumerate(trend_items, start=1):
            date_suffix = f" ({item['publishedAt']})" if item.get("publishedAt") else ""
            parts.append(
                f"{idx}. [{item.get('source', 'Web')}]{date_suffix} {item.get('title', '')}\n"
                f"   URL: {item.get('url', '')}\n"
                f"   Summary: {item.get('snippet', '')}"
            )

    if history:
        parts.append("\nRecent Conversation:")
        for msg in history[-8:]:
            role = "User" if msg.get("role") == "user" else "Assistant"
            text = (msg.get("content") or "").strip()
            if msg.get("ideas"):
                idea_titles = ", ".join(i.get("title", "") for i in msg["ideas"][:6] if i.get("title"))
                if idea_titles:
                    text = f"{text}\n(Previous ideas: {idea_titles})"
            parts.append(f"{role}: {text[:500]}")

    parts.append(f"\nLatest User Message:\n{user_message.strip()}")
    return "\n".join(parts)


def _call_gemini_grounded(user_prompt: str) -> tuple[str, list[dict]]:
    """Calls Gemini with native Google Search grounding and extracts real source URLs."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    body = {
        "system_instruction": {"parts": [{"text": IDEATION_SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 2500,
        },
    }
    with httpx.Client(timeout=config.AI_TIMEOUT_SECONDS) as client:
        resp = client.post(
            url,
            headers={
                "x-goog-api-key": config.GEMINI_API_KEY,
                "Content-Type": "application/json",
            },
            json=body,
        )
        resp.raise_for_status()
        payload = resp.json()

    candidate = (payload.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    text = "".join(part.get("text", "") for part in parts).strip()
    if not text:
        raise ValueError("Gemini grounded search returned empty text.")

    grounding_sources: list[dict] = []
    meta = candidate.get("groundingMetadata") or {}
    for chunk in meta.get("groundingChunks") or []:
        web = chunk.get("web") or {}
        src_url = (web.get("uri") or "").strip()
        src_title = (web.get("title") or "").strip() or src_url
        if src_url.startswith(("http://", "https://")):
            grounding_sources.append(
                {
                    "title": src_title[:160],
                    "url": src_url,
                    "source": "Google Search",
                    "snippet": "",
                    "publishedAt": None,
                }
            )
    return text, grounding_sources


def run_ideation_turn(
    *,
    user_message: str,
    context: dict,
    history: list[dict],
    fetch_trends: bool = True,
) -> dict:
    """Runs one conversational ideation turn with live trends + LLM synthesis."""
    trend_items: list[dict] = []
    if fetch_trends:
        search_query = _build_search_query(user_message, context)
        try:
            trend_items = gather_trends(search_query, geo=context.get("region") or "US")
        except Exception as exc:
            logger.warning("Failed gathering trends: %s", exc)

    prompt = _format_user_prompt(
        user_message=user_message,
        context=context,
        history=history,
        trend_items=trend_items,
    )

    raw_text = ""
    provider_label = ""
    grounding_sources: list[dict] = []

    if fetch_trends and config.GEMINI_API_KEY:
        try:
            raw_text, grounding_sources = _call_gemini_grounded(prompt)
            provider_label = f"gemini-search ({config.GEMINI_MODEL})"
        except Exception as exc:
            logger.warning("Gemini grounded search fallback triggered: %s", exc)

    if not raw_text:
        if not has_configured_ai_provider():
            return {
                "content": (
                    "No AI provider API key is configured in backend/.env. "
                    "Add GEMINI_API_KEY (or OPENAI_API_KEY / NVIDIA_API_KEY / MISTRAL_API_KEY) and restart the backend."
                ),
                "ideas": [],
                "sources": trend_items[: config.IDEATION_MAX_SOURCES],
                "provider": "unconfigured",
            }
        raw_text, prov, mdl = generate_with_routing(
            prompt,
            system_prompt=IDEATION_SYSTEM_PROMPT,
        )
        provider_label = f"{prov} ({mdl})"

    # Merge sources (deduped by URL)
    merged_sources: list[dict] = []
    seen_urls: set[str] = set()
    for src in [*grounding_sources, *trend_items]:
        u = (src.get("url") or "").strip()
        if not u or u in seen_urls:
            continue
        seen_urls.add(u)
        merged_sources.append(src)
        if len(merged_sources) >= config.IDEATION_MAX_SOURCES:
            break

    parsed = _extract_json_object(raw_text)
    reply = str(parsed.get("reply") or "").strip()
    ideas = _sanitize_ideas(
        parsed.get("ideas"),
        allowed_urls=seen_urls,
        default_channels=context.get("channels") or ["LinkedIn"],
    )
    if not reply:
        reply = (
            f"Here are {len(ideas)} trend-backed content ideas tailored to your brief."
            if ideas
            else "Here's what I found based on the latest signals."
        )

    return {
        "content": reply,
        "ideas": ideas,
        "sources": merged_sources,
        "provider": provider_label,
    }
