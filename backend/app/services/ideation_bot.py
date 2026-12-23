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

IDEATION_SYSTEM_PROMPT = """You are a sharp, natural, conversational marketing strategist inside MarketFlow AI.
Talk like a helpful human teammate — like ChatGPT or Claude — never robotic, never overly verbose, and never forced.

Return ONLY valid JSON with this exact shape (no markdown fences, no commentary outside JSON):
{
  "reply": "Your natural conversational message (clean markdown allowed: short paragraphs, **bold**, concise bullets). Match the user's length and energy.",
  "ideas": [
    {
      "title": "Short punchy idea title",
      "channel": "LinkedIn | Instagram | Email | Internal Announcement",
      "hook": "Strong opening line or email subject",
      "angle": "1 concise sentence on the concept",
      "whyTrending": "Brief note ONLY if genuinely tied to a relevant current trend (otherwise empty string)",
      "format": "e.g. Carousel, Reel, Text post, Email",
      "cta": "One clear CTA (optional)",
      "sourceUrls": ["https://exact-url-from-sources-only"]
    }
  ]
}

Critical behavior rules:
- Match length to the ask: short question -> short answer. Greeting -> 1-2 friendly sentences with "ideas": [].
- NEVER stall, defer, or promise a later reply. NEVER say "give me a sec", "give me a moment", "I'm working on it", "cooking up", "finalizing", or "let me reframe and get back to you". Each response is final — deliver the actual answer and concrete ideas RIGHT NOW in this message.
- When the user critiques previous ideas (e.g. "too cliche", "better", "more real", "try again") OR asks for ideas, you MUST immediately return 3-4 genuinely fresh, specific, non-cliche ideas in the "ideas" array right now.
- NEVER mention internal machinery like "Signal 4", "the brief is open", "live trend signals you shared", "RAG", or "chunks".
- Ignore ANY retrieved web/news article that doesn't genuinely fit the user's topic or brand. Never force unrelated memes, pizza/food trends, celebrity gossip, or random gift guides into B2B/brand ideas.
- When pitching ideas, keep each item crisp and scannable (don't write walls of text). Put your natural framing/follow-up in "reply" and the concrete concepts in "ideas" (or set "ideas": [] only for normal back-and-forth chat, greetings, or clarifying questions).
- Only include URLs in "sourceUrls" that came verbatim from the provided references. Never invent URLs, stats, or dates.
- Never put unescaped double quotes inside JSON string values; use single quotes or apostrophes inside strings."""

_SMALLTALK_RE = re.compile(
    r"^\s*(?:"
    r"hi+|hey+|hello+|yo+|hii+|hola|sup|namaste|"
    r"good\s+(?:morning|afternoon|evening|night)|"
    r"thanks?|thank\s+you|ty|thx|"
    r"ok(?:ay)?|cool|nice|great|awesome|got\s+it|sounds\s+good|sure|yep|yeah|nope|no|"
    r"bye|goodbye|see\s+ya|"
    r"how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+do|help"
    r")[\s!.?]*$",
    re.IGNORECASE,
)

_EXPLICIT_TREND_RE = re.compile(
    r"\b(?:trend|trending|trends|latest|recent|news|viral|this\s+week|today|right\s+now|happening|hot\s+topics?|new\s+ideas?|more\s+ideas?|fresh\s+ideas?|brainstorm)\b",
    re.IGNORECASE,
)

_FOLLOWUP_RE = re.compile(
    r"^\s*(?:make|rewrite|shorten|expand|tweak|change|turn|convert|refine|edit|adjust|give\s+me\s+more\s+on|explain|elaborate|why|how\s+about|what\s+about|focus\s+on|do\s+that|try\s+again|better|simpler|punchier|shorter|longer|for\s+email|for\s+linkedin|for\s+instagram)\b",
    re.IGNORECASE,
)

_SMALLTALK_REPLIES = {
    "thanks": "Anytime! Let me know when you want to brainstorm your next topic or refine an idea.",
    "bye": "Talk soon! Come back anytime you need fresh ideas.",
    "who": (
        "I'm your content ideation partner. Tell me what you're promoting or who you're talking to, "
        "and I'll brainstorm timely ideas using your brand context and current trends."
    ),
}


def classify_intent(user_message: str, context: dict, history: list[dict]) -> str:
    """Returns 'smalltalk', 'clarify', 'followup', or 'ideate'."""
    text = (user_message or "").strip()
    lower = text.lower()

    if _SMALLTALK_RE.match(text):
        return "smalltalk"

    words = re.findall(r"[a-z0-9]+", lower)
    has_context = bool((context.get("niche") or "").strip() or (context.get("audience") or "").strip())

    # Very short vague message with no history and no product/audience set
    if not history and not has_context and len(words) <= 2 and not _EXPLICIT_TREND_RE.search(text):
        return "clarify"

    # Conversational follow-up / edit on earlier messages without asking for new live trends
    if history and not _EXPLICIT_TREND_RE.search(text):
        if _FOLLOWUP_RE.search(text) or len(words) <= 10:
            return "followup"

    return "ideate"


def _quick_smalltalk_reply(user_message: str, context: dict) -> str:
    lower = (user_message or "").strip().lower()
    if any(k in lower for k in ("thank", "thx", "ty")):
        return _SMALLTALK_REPLIES["thanks"]
    if any(k in lower for k in ("bye", "goodbye", "see ya")):
        return _SMALLTALK_REPLIES["bye"]
    if any(k in lower for k in ("who are you", "what can you do", "help")):
        return _SMALLTALK_REPLIES["who"]
    if lower in ("ok", "okay", "cool", "nice", "great", "awesome", "got it", "sounds good", "sure", "yep", "yeah"):
        return "Sounds good — what would you like to work on next?"

    niche = (context.get("niche") or "").strip()
    if niche:
        return f"Hey! What kind of content ideas do you want to explore for **{niche}** today?"
    return "Hey! What are you working on today — a specific campaign, topic, or channel you want ideas for?"


def _build_search_query(user_message: str, context: dict) -> str:
    niche = (context.get("niche") or "").strip()
    audience = (context.get("audience") or "").strip()
    parts = [p for p in [niche, user_message.strip()[:120], audience] if p]
    combined = " ".join(parts)
    return re.sub(r"\s+", " ", combined).strip()[:180]


_STALLING_REPLY_RE = re.compile(
    r"\b(?:give\s+me\s+(?:a\s+)?(?:sec|second|moment|minute)|"
    r"i'?m\s+(?:still\s+)?(?:cooking|working\s+on|finalizing|drafting|putting\s+together|preparing)|"
    r"was\s+finalizing|"
    r"hang\s+tight|"
    r"brb|be\s+right\s+back|"
    r"one\s+moment\s+while\s+i)\b",
    re.IGNORECASE,
)


def _is_stalling_reply(reply: str, ideas: list[dict]) -> bool:
    return not ideas and bool(_STALLING_REPLY_RE.search(reply or ""))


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
        reply_match = re.search(
            r'"reply"\s*:\s*"([\s\S]*?)"\s*,\s*"ideas"\s*:',
            candidate,
        )
        if reply_match:
            recovered = reply_match.group(1).replace('\\"', '"').replace("\\n", "\n").strip()
            return {"reply": recovered, "ideas": []}
    if text.startswith("{") and '"reply"' in text:
        fallback = re.sub(r'^\{\s*"reply"\s*:\s*"?', "", text)
        fallback = re.sub(r'"?\s*,?\s*"ideas"\s*:[\s\S]*$', "", fallback).strip()
        return {"reply": fallback or "I hit a formatting hiccup — mind trying that again?", "ideas": []}
    return {"reply": text, "ideas": []}


def _sanitize_ideas(
    raw_ideas: list | None,
    allowed_urls: set[str],
    default_channels: list[str],
) -> list[dict]:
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
            if isinstance(u, str)
            and (not allowed_urls or u.strip() in allowed_urls)
            and u.strip().startswith(("http://", "https://"))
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
    intent: str = "ideate",
) -> str:
    channels = context.get("channels") or ["LinkedIn", "Instagram"]
    niche = (context.get("niche") or "").strip()
    audience = (context.get("audience") or "").strip()
    objective = (context.get("objective") or "").strip()

    ctx_lines = []
    if niche:
        ctx_lines.append(f"- Product / Niche: {niche}")
    if audience:
        ctx_lines.append(f"- Audience: {audience}")
    if objective and (niche or audience or intent == "ideate"):
        ctx_lines.append(f"- Objective: {objective}")
    if channels:
        ctx_lines.append(f"- Preferred Channels: {', '.join(channels)}")
    if context.get("region"):
        ctx_lines.append(f"- Region: {context['region']}")

    parts: list[str] = []
    if ctx_lines:
        parts.append("Context:\n" + "\n".join(ctx_lines))

    if brand_chunks:
        parts.append("\nRelevant brand background (use naturally, never quote labels):")
        for idx, chunk in enumerate(brand_chunks, start=1):
            title = chunk.get("title") or "Brand note"
            parts.append(f"{idx}. {title}: {chunk.get('text', '')[:450]}")

    if trend_items:
        parts.append(
            "\nRecent web/news references (ONLY use items directly relevant to the user's topic or brand — completely ignore off-topic ones):"
        )
        for idx, item in enumerate(trend_items, start=1):
            date_suffix = f" ({item['publishedAt']})" if item.get("publishedAt") else ""
            parts.append(
                f"{idx}. {item.get('title', '')}{date_suffix} — {item.get('url', '')}\n"
                f"   {item.get('snippet', '')}"
            )

    if history:
        parts.append("\nConversation so far:")
        for msg in history[-8:]:
            role = "User" if msg.get("role") == "user" else "Assistant"
            text = (msg.get("content") or "").strip()
            if msg.get("ideas"):
                numbered = "; ".join(
                    f"{i+1}. {idea.get('title', '')} ({idea.get('channel', '')})"
                    for i, idea in enumerate(msg["ideas"][:6])
                    if idea.get("title")
                )
                if numbered:
                    text = f"{text}\n[Ideas shared: {numbered}]"
            parts.append(f"{role}: {text[:500]}")

    parts.append(f"\nUser message:\n{user_message.strip()}")
    if intent == "followup":
        parts.append(
            "\nGuidance: This is a conversational follow-up. Deliver the actual revised answer or ideas RIGHT NOW — do NOT stall or say 'give me a moment'."
        )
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
            "maxOutputTokens": 2048,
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
    """Runs one conversational ideation turn with intent gating, Pinecone Brand RAG, and live trends."""
    intent = classify_intent(user_message, context, history)

    if intent == "smalltalk":
        return {
            "content": _quick_smalltalk_reply(user_message, context),
            "ideas": [],
            "sources": [],
            "provider": None,
        }

    if intent == "clarify":
        return {
            "content": (
                "Happy to help! What product, niche, or topic are we creating content for — "
                "and who's your audience?"
            ),
            "ideas": [],
            "sources": [],
            "provider": None,
        }

    should_fetch_trends = bool(fetch_trends and intent == "ideate")
    search_query = _build_search_query(user_message, context)

    brand_chunks: list[dict] = []
    if use_brand_rag and is_pinecone_configured() and search_query:
        try:
            brand_chunks = query_brand_context(search_query, top_k=config.RAG_TOP_K)
        except Exception as exc:
            logger.warning("Pinecone Brand RAG query failed (continuing without it): %s", exc)

    trend_items: list[dict] = []
    if should_fetch_trends and search_query:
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
        intent=intent,
    )

    raw_text = ""
    provider_label = ""
    grounding_sources: list[dict] = []

    if should_fetch_trends and config.GEMINI_API_KEY:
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

    # Guard against models roleplaying "Give me a sec..." / "I'm finalizing..." with no ideas
    if _is_stalling_reply(reply, ideas) and has_configured_ai_provider():
        logger.warning("Ideation model returned a stalling reply; retrying immediately.")
        retry_prompt = (
            f"{prompt}\n\n"
            "IMPORTANT: Do NOT say 'give me a sec', 'give me a moment', or that you are working on it. "
            "Provide 3 concrete, specific, non-cliche content ideas RIGHT NOW in the `ideas` array."
        )
        try:
            retry_raw, prov, mdl = generate_with_routing(
                retry_prompt,
                system_prompt=IDEATION_SYSTEM_PROMPT,
            )
            retry_parsed = _extract_json_object(retry_raw)
            retry_ideas = _sanitize_ideas(
                retry_parsed.get("ideas"),
                allowed_urls=seen_urls,
                default_channels=context.get("channels") or ["LinkedIn"],
            )
            retry_reply = str(retry_parsed.get("reply") or "").strip()
            if retry_ideas or not _is_stalling_reply(retry_reply, retry_ideas):
                ideas = retry_ideas
                reply = retry_reply
                provider_label = f"{prov} ({mdl})"
        except Exception as exc:
            logger.warning("Stalling retry failed: %s", exc)

    if not reply:
        reply = (
            f"Here are {len(ideas)} ideas to kick things off:"
            if ideas
            else "Let me know what angle you'd like to explore next."
        )

    # Keep only sources relevant to small follow-ups (don't clutter simple replies with unused web links)
    if not ideas and not should_fetch_trends:
        merged_sources = [s for s in merged_sources if str(s.get("url", "")).startswith("brand://")]

    if brand_chunks and provider_label and "unconfigured" not in provider_label:
        provider_label = f"{provider_label} · Brand RAG"

    return {
        "content": reply,
        "ideas": ideas,
        "sources": merged_sources,
        "provider": provider_label,
    }
