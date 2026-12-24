from unittest.mock import MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import IdeationMessage, IdeationSession
from app.services import ideation_bot, ideation_memory, pinecone_rag, trend_sources


@pytest.fixture
def session_factory():
    engine = create_engine("sqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    try:
        yield Session
    finally:
        engine.dispose()


def test_intent_classification():
    assert ideation_bot.classify_intent("hi", {}, []) == "smalltalk"
    assert ideation_bot.classify_intent("Hey!", {}, []) == "smalltalk"
    assert ideation_bot.classify_intent("thanks", {}, [{"role": "user", "content": "x"}]) == "smalltalk"
    assert (
        ideation_bot.classify_intent(
            "okay so now i want ideas for completely different campaign so for that do i need to resubit details?",
            {"niche": "AI"},
            [],
        )
        == "app_question"
    )
    assert ideation_bot.classify_intent("should I turn off brand memory?", {}, []) == "app_question"
    assert ideation_bot.classify_intent("ideas", {}, []) == "clarify"
    assert ideation_bot.classify_intent("make #2 shorter", {}, [{"role": "user", "content": "ideas"}]) == "followup"
    assert ideation_bot.classify_intent("give me 3 trending LinkedIn ideas this week", {"niche": "AI"}, []) == "ideate"


def test_find_referenced_idea_distinguishes_reference_from_count():
    history = [
        {"role": "user", "content": "give 3 ideas"},
        {
            "role": "assistant",
            "content": "Here are 3:",
            "ideas": [
                {"title": "First", "channel": "LinkedIn", "hook": "H1", "angle": "A1"},
                {"title": "Second", "channel": "Instagram", "hook": "H2", "angle": "A2"},
                {"title": "Third", "channel": "Email", "hook": "H3", "angle": "A3"},
            ],
        },
    ]
    for phrase in ("elaborate 2", "expand #2", "tell me more about the second one", "2nd one"):
        idx, idea = ideation_bot._find_referenced_idea(phrase, history)
        assert idx == 2 and idea["title"] == "Second"

    assert ideation_bot._find_referenced_idea("give me 2 new ideas", history) == (None, None)


def test_extract_json_recovers_unescaped_quotes_and_sanitizes_urls():
    broken = (
        '{\n  "reply": "Check out the "weird gifts" trend and "sparkling" visuals.",\n'
        '  "ideas": []\n}'
    )
    parsed = ideation_bot._extract_json_object(broken)
    assert parsed["reply"].startswith("Check out the")
    assert '"ideas"' not in parsed["reply"]

    cleaned = ideation_bot._sanitize_ideas(
        [{"title": "Post", "channel": "LinkedIn", "sourceUrls": ["https://real.com", "https://fake.com"]}],
        allowed_urls={"https://real.com"},
        default_channels=["LinkedIn"],
    )
    assert cleaned[0]["sourceUrls"] == ["https://real.com"]


def test_stalling_guard_triggers_retry(monkeypatch):
    assert ideation_bot._is_stalling_reply("Give me a sec to reframe.", []) is True
    assert ideation_bot._is_stalling_reply("Here are 3 ideas:", [{"title": "X"}]) is False

    calls = []

    def fake_route(prompt, system_prompt=None):
        calls.append(prompt)
        if len(calls) == 1:
            return ('{"reply": "Give me just a moment to reframe.", "ideas": []}', "nvidia", "m1")
        return (
            '{"reply": "Here are sharper angles:", "ideas": [{"title": "Real Friction", "channel": "LinkedIn"}]}',
            "gemini",
            "m2",
        )

    monkeypatch.setattr(ideation_bot, "has_configured_ai_provider", lambda: True)
    monkeypatch.setattr(ideation_bot, "is_pinecone_configured", lambda: False)
    monkeypatch.setattr(ideation_bot, "gather_trends", lambda *a, **kw: [])
    monkeypatch.setattr(ideation_bot, "generate_with_routing", fake_route)
    monkeypatch.setattr(ideation_bot.config, "GEMINI_API_KEY", "")

    result = ideation_bot.run_ideation_turn(
        user_message="these feel cliché, give me more real angles for B2B founders",
        context={"niche": "AI SaaS"},
        history=[{"role": "assistant", "content": "Old ideas"}],
        fetch_trends=False,
        use_brand_rag=False,
    )
    assert len(calls) == 2
    assert len(result["ideas"]) == 1
    assert result["ideas"][0]["title"] == "Real Friction"


def test_elaborate_two_skips_trends_and_forces_empty_ideas(monkeypatch):
    captured = {}

    def fake_route(prompt, system_prompt=None):
        captured["prompt"] = prompt
        return ('{"reply": "Deep dive on Second idea.", "ideas": [{"title": "Should be dropped"}]}', "test", "m1")

    monkeypatch.setattr(ideation_bot, "has_configured_ai_provider", lambda: True)
    monkeypatch.setattr(ideation_bot, "is_pinecone_configured", lambda: False)
    monkeypatch.setattr(ideation_bot, "generate_with_routing", fake_route)
    monkeypatch.setattr(ideation_bot.config, "GEMINI_API_KEY", "")

    res = ideation_bot.run_ideation_turn(
        user_message="elaborate 2",
        context={"niche": "AI SaaS"},
        history=[
            {
                "role": "assistant",
                "content": "3 ideas:",
                "ideas": [
                    {"title": "First", "channel": "LinkedIn", "hook": "H1", "angle": "A1"},
                    {"title": "Second", "channel": "Instagram", "hook": "H2", "angle": "A2"},
                    {"title": "Third", "channel": "Email", "hook": "H3", "angle": "A3"},
                ],
            }
        ],
        fetch_trends=True,
        use_brand_rag=True,
    )
    assert res["ideas"] == []
    assert "Idea #2 to elaborate:" in captured["prompt"]
    assert "Title: Second" in captured["prompt"]


def test_google_trends_rss_returns_empty_on_no_match(monkeypatch):
    sample_xml = """<rss><channel>
      <item><title>Random Cricket Match</title><link>https://example.com/1</link><description>Sports news</description></item>
    </channel></rss>"""

    fake_resp = MagicMock()
    fake_resp.text = sample_xml
    fake_resp.raise_for_status.return_value = None

    monkeypatch.setattr(trend_sources.httpx.Client, "get", lambda self, url, **kw: fake_resp)
    assert trend_sources.fetch_google_trends_rss("saas automation") == []
    assert len(trend_sources.fetch_google_trends_rss("cricket")) == 1


def test_pinecone_chunker_and_user_memory_helpers(session_factory):
    chunks = pinecone_rag.chunk_text("Para A. " * 30 + "\n\n" + "Para B. " * 30, chunk_size=200, overlap=40)
    assert len(chunks) >= 2 and all(c.strip() for c in chunks)

    assert ideation_memory.has_preference_cue("Never use emojis") is True
    assert ideation_memory.has_preference_cue("Give me 3 LinkedIn ideas") is False

    with session_factory() as db:
        m1 = ideation_memory.add_user_memory(db, "u1", "No emojis", source="manual")
        assert m1 is not None
        # Case-insensitive duplicate ignored
        assert ideation_memory.add_user_memory(db, "u1", "no emojis", source="auto") is None
        assert len(ideation_memory.list_user_memories(db, "u1")) == 1


def test_rolling_session_summary_compresses_old_messages(session_factory, monkeypatch):
    with session_factory() as db:
        db.add(IdeationSession(session_id="ids-1", user_id="u1", title="Test Chat", context={}))
        for i in range(13):
            db.add(
                IdeationMessage(
                    message_id=f"idm-{i}",
                    session_id="ids-1",
                    role="user" if i % 2 == 0 else "assistant",
                    content=f"Message {i}",
                    ideas=[],
                    sources=[],
                )
            )
        db.commit()

    upserted = []
    monkeypatch.setattr(ideation_memory, "has_configured_ai_provider", lambda: True)
    monkeypatch.setattr(
        ideation_memory,
        "generate_with_routing",
        lambda prompt, system_prompt=None: ("- Focused on SMB founders\n- Avoid emojis", "test", "m1"),
    )
    monkeypatch.setattr(ideation_memory, "safe_upsert_chat_memory_async", lambda **kw: upserted.append(kw))

    ideation_memory._update_session_summary(session_factory, "ids-1")

    with session_factory() as db:
        sess = db.get(IdeationSession, "ids-1")
        assert "SMB founders" in sess.summary
        assert sess.summary_count == 5  # 13 total - 8 recent window
    assert len(upserted) == 1 and upserted[0]["session_id"] == "ids-1"
