import json
import logging
import re
import threading
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import IdeationMessage, IdeationSession, UserMemory
from .ai_router import generate_with_routing, has_configured_ai_provider
from .pinecone_rag import safe_upsert_chat_memory_async

logger = logging.getLogger(__name__)

RECENT_WINDOW = 8
MIN_UNSUMMARIZED_TO_COMPRESS = 4
MAX_MEMORIES_PER_USER = 40

PREFERENCE_CUE_RE = re.compile(
    r"\b(?:always|never|don'?t\s+(?:use|say|include|add|make|write)|do\s+not\s+(?:use|say|include)|"
    r"avoid|stop\s+using|remember\s+(?:that|this|to)|prefer|keep\s+it|our\s+tone|our\s+brand|"
    r"we\s+build|we\s+sell|we\s+help|we\s+target|no\s+emojis?|no\s+hashtags?|too\s+cliche|too\s+salesy)\b",
    re.IGNORECASE,
)

SUMMARY_SYSTEM_PROMPT = """You maintain a compact running memory summary of a marketing brainstorm chat.
Combine the previous summary (if any) with the newly archived messages into 4-7 concise bullet points.
Capture: product/topic, audience, tone preferences, rejected angles, approved/liked ideas, and key decisions.
Return plain text bullets only (under 900 characters). No preamble."""

FACT_EXTRACT_SYSTEM_PROMPT = """Extract durable, reusable user/brand preferences from ONE marketing chat message (e.g. tone rules, target audience, product info, things to avoid like emojis/cliches/hashtags).
Return ONLY valid JSON: {"facts": ["short standalone rule", ...]}
If the message has NO reusable preference or brand fact (e.g. it is just a one-off question or task), return {"facts": []}.
Max 2 concise facts per message, each under 120 characters."""


def has_preference_cue(text: str) -> bool:
    return bool(PREFERENCE_CUE_RE.search(text or ""))


def list_user_memories(db: Session, user_id: str, limit: int = MAX_MEMORIES_PER_USER) -> list[UserMemory]:
    return (
        db.execute(
            select(UserMemory)
            .where(UserMemory.user_id == user_id)
            .order_by(UserMemory.created_at.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )


def add_user_memory(db: Session, user_id: str, fact: str, *, source: str = "manual") -> UserMemory | None:
    clean = re.sub(r"\s+", " ", (fact or "")).strip()[:400]
    if len(clean) < 3:
        return None

    existing = list_user_memories(db, user_id, limit=MAX_MEMORIES_PER_USER)
    lower_set = {m.fact.strip().lower() for m in existing}
    if clean.lower() in lower_set:
        return None

    # Keep total bounded by dropping oldest auto-extracted entry when full
    if len(existing) >= MAX_MEMORIES_PER_USER:
        oldest_auto = next((m for m in reversed(existing) if m.source == "auto"), None)
        if oldest_auto:
            db.delete(oldest_auto)

    row = UserMemory(
        memory_id=f"mem-{uuid.uuid4().hex[:10]}",
        user_id=user_id,
        fact=clean,
        source=source,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _extract_facts_from_message(session_factory, user_id: str, user_message: str) -> None:
    if not has_configured_ai_provider() or not has_preference_cue(user_message):
        return
    try:
        raw, _, _ = generate_with_routing(
            f"User message:\n{user_message.strip()[:800]}",
            system_prompt=FACT_EXTRACT_SYSTEM_PROMPT,
        )
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw or "").strip())
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if not match:
            return
        parsed = json.loads(match.group(0))
        facts = parsed.get("facts") if isinstance(parsed, dict) else []
        if not isinstance(facts, list):
            return
        with session_factory() as db:
            for f in facts[:2]:
                if isinstance(f, str) and f.strip():
                    add_user_memory(db, user_id, f.strip(), source="auto")
    except Exception as exc:
        logger.warning("Auto memory extraction skipped: %s", exc)


def maybe_extract_and_save_memory_async(session_factory, user_id: str, user_message: str) -> None:
    if not user_id or not has_preference_cue(user_message):
        return
    threading.Thread(
        target=_extract_facts_from_message,
        args=(session_factory, user_id, user_message),
        daemon=True,
    ).start()


def _update_session_summary(session_factory, session_id: str) -> None:
    if not has_configured_ai_provider():
        return
    try:
        with session_factory() as db:
            session = db.get(IdeationSession, session_id)
            if not session:
                return
            rows = (
                db.execute(
                    select(IdeationMessage)
                    .where(IdeationMessage.session_id == session_id)
                    .order_by(IdeationMessage.created_at.asc())
                )
                .scalars()
                .all()
            )
            cutoff = len(rows) - RECENT_WINDOW
            already_summarized = int(session.summary_count or 0)
            if cutoff - already_summarized < MIN_UNSUMMARIZED_TO_COMPRESS:
                return

            new_slice = rows[already_summarized:cutoff]
            transcript_lines: list[str] = []
            for m in new_slice:
                role = "User" if m.role == "user" else "Assistant"
                text = (m.content or "").strip()[:300]
                if m.ideas:
                    titles = ", ".join(i.get("title", "") for i in m.ideas[:5] if i.get("title"))
                    if titles:
                        text = f"{text} [Ideas: {titles}]"
                transcript_lines.append(f"{role}: {text}")

            prompt_parts = []
            if session.summary:
                prompt_parts.append(f"Previous summary:\n{session.summary}")
            prompt_parts.append("New messages to fold in:\n" + "\n".join(transcript_lines))

            summary_text, _, _ = generate_with_routing(
                "\n\n".join(prompt_parts),
                system_prompt=SUMMARY_SYSTEM_PROMPT,
            )
            summary_clean = (summary_text or "").strip()[:1200]
            if not summary_clean:
                return

            session.summary = summary_clean
            session.summary_count = cutoff
            db.commit()

            if session.user_id:
                safe_upsert_chat_memory_async(
                    user_id=session.user_id,
                    session_id=session.session_id,
                    title=session.title,
                    text=summary_clean,
                )
    except Exception as exc:
        logger.warning("Rolling chat summary update failed: %s", exc)


def maybe_update_session_summary_async(session_factory, session_id: str) -> None:
    threading.Thread(
        target=_update_session_summary,
        args=(session_factory, session_id),
        daemon=True,
    ).start()
