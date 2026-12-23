import json
import logging
import re
import uuid

import httpx

from .. import config
from .ai_router import generate_with_routing, has_configured_ai_provider
from .pinecone_rag import is_pinecone_configured, query_brand_context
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
- When the user asks for ideas (e.g. "give me ideas", "ideas for..."), ALWAYS populate `ideas` with 3 to 5 concrete ideas immediately — never reply saying "let's build some ideas, what do you think?" with an empty `ideas` array.
- Only return `"ideas": []` if the user's message is a simple greeting or clarification question that doesn't ask for ideas.
- Never put unescaped double quotes inside JSON string values; use single quotes or apostrophes for quoted phrases inside strings.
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
        candidate = match.group(0)
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
        # Recover "reply" even if the model emitted unescaped inner double quotes
        reply_match = re.search(
            r'"reply"\s*:\s*"([\s\S]*?)"\s*,\s*"ideas"\s*:',
            candidate,
        )
        if reply_match:
            recovered = reply_match.group(1).replace('\\"', '"').replace("\\n", "\n").strip()
            return {"reply": recovered, "ideas": []}
    # Never dump raw JSON wrapper objects straight into the chat bubble
    if text.startswith("{") and '"reply"' in text:
        fallback = re.sub(r'^\{\s*"reply"\s*:\s*"?', "", text)
        fallback = re.sub(r'"?\s*,?\s*"ideas"\s*:[\s\S]*$', "", fallback).strip()
        return {"reply": fallback or "I hit a formatting hiccup — please try again.", "ideas": []}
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
    brand_chunks: list[dict] | None = None,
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

    if brand_chunks:
        parts.append(
            "\nInternal Brand Knowledge & Past Content (from Pinecone RAG — align voice/positioning to these and avoid repeating old topics verbatim):"
        )
        for idx, chunk in enumerate(brand_chunks, start=1):
            label = chunk.get("sourceType", "brand_doc").replace("_", " ").title()
            title = chunk.get("title") or "Untitled"
            platform = f" · {chunk['platform']}" if chunk.get("platform") else ""
            parts.append(f"{idx}. [{label}{platform}] {title}\n   {chunk.get('text', '')[:500]}")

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
    use_brand_rag: bool = True,
) -> dict:
    """Runs one conversational ideation turn with Pinecone Brand RAG + live trends + LLM synthesis."""
    search_query = _build_search_query(user_message, context)
    brand_chunks: list[dict] = []
    if use_brand_rag and is_pinecone_configured():
        try:
            brand_chunks = query_brand_context(search_query, top_k=config.RAG_TOP_K)
        except Exception as exc:
            logger.warning("Pinecone Brand RAG query failed (continuing without it): %s", exc)

    trend_items: list[dict] = []
    if fetch_trends:
        try:
            trend_items = gather_trends(search_query, geo=context.get("region") or "US")
        except Exception as exc:
            logger.warning("Failed gathering trends: %s", exc)

    prompt = _format_user_prompt(
        user_message=user_message,
        context=context,
        history=history,
        trend_items=trend_items,
        brand_chunks=brand_chunks,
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

    # Merge web sources (deduped by URL) + brand RAG references (using rag:// marker filtered out on UI link)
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

    # Append internal brand knowledge hits so the UI can show which brand docs grounded the answer
    seen_brand: set[str] = set()
    for chunk in brand_chunks:
        key = f"{chunk.get('sourceType')}:{chunk.get('sourceId')}"
        if key in seen_brand:
            continue
        seen_brand.add(key)
        merged_sources.append(
            {
                "title": chunk.get("title") or "Brand Doc",
                "url": f"brand://{chunk.get('sourceType')}/{chunk.get('sourceId')}",
                "source": "Brand RAG",
                "snippet": (chunk.get("text") or "")[:160],
                "publishedAt": None,
            }
        )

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

    if brand_chunks and provider_label and "unconfigured" not in provider_label:
        provider_label = f"{provider_label} + Pinecone RAG"

    return {
        "content": reply,
        "ideas": ideas,
        "sources": merged_sources,
        "provider": provider_label,
    }
