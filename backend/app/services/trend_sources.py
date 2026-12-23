from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
import logging
import re
import xml.etree.ElementTree as ET

import httpx

from .. import config

logger = logging.getLogger(__name__)


def get_sources_status() -> list[dict]:
    return [
        {
            "id": "gemini_grounding",
            "label": "Gemini Live Search",
            "configured": bool(config.GEMINI_API_KEY),
            "requiresKey": True,
            "envKey": "GEMINI_API_KEY",
        },
        {
            "id": "google_trends_rss",
            "label": "Google Trends RSS",
            "configured": True,
            "requiresKey": False,
            "envKey": None,
        },
        {
            "id": "tavily",
            "label": "Tavily Web Search",
            "configured": bool(config.TAVILY_API_KEY),
            "requiresKey": True,
            "envKey": "TAVILY_API_KEY",
        },
        {
            "id": "serper",
            "label": "Serper Google News",
            "configured": bool(config.SERPER_API_KEY),
            "requiresKey": True,
            "envKey": "SERPER_API_KEY",
        },
        {
            "id": "youtube",
            "label": "YouTube Trends",
            "configured": bool(config.YOUTUBE_API_KEY),
            "requiresKey": True,
            "envKey": "YOUTUBE_API_KEY",
        },
        {
            "id": "gnews",
            "label": "GNews Headlines",
            "configured": bool(config.GNEWS_API_KEY),
            "requiresKey": True,
            "envKey": "GNEWS_API_KEY",
        },
        {
            "id": "pinecone_rag",
            "label": "Pinecone Brand RAG",
            "configured": bool(config.PINECONE_API_KEY),
            "requiresKey": True,
            "envKey": "PINECONE_API_KEY",
        },
    ]


def _normalize_geo(geo: str | None) -> str:
    cleaned = re.sub(r"[^A-Za-z]", "", (geo or "US").upper())[:2]
    return cleaned or "US"


def fetch_google_trends_rss(query: str = "", geo: str = "US", limit: int = 6) -> list[dict]:
    region = _normalize_geo(geo)
    url = f"https://trends.google.com/trending/rss?geo={region}"
    with httpx.Client(timeout=config.IDEATION_TREND_TIMEOUT_SECONDS, follow_redirects=True) as client:
        resp = client.get(url, headers={"User-Agent": "MarketFlowAI/1.0"})
        resp.raise_for_status()

    root = ET.fromstring(resp.text)
    items: list[dict] = []
    q_words = {w for w in re.findall(r"[a-z0-9]+", (query or "").lower()) if len(w) > 2}

    all_entries: list[dict] = []
    for elem in root.findall(".//item"):
        title = (elem.findtext("title") or "").strip()
        link = (elem.findtext("link") or "").strip()
        pub_date = (elem.findtext("pubDate") or "").strip() or None
        desc = re.sub(r"<[^>]+>", " ", elem.findtext("description") or "").strip()
        if not title:
            continue
        # Look for nested news item url if present
        ns_url = None
        for child in elem.iter():
            tag_name = child.tag.split("}")[-1]
            if tag_name == "news_item_url" and (child.text or "").strip():
                ns_url = child.text.strip()
                break
            if tag_name == "news_item_title" and (child.text or "").strip() and not desc:
                desc = child.text.strip()
        entry_url = ns_url or link or f"https://trends.google.com/trends/explore?geo={region}&q={title}"
        all_entries.append(
            {
                "title": title,
                "url": entry_url,
                "source": f"Google Trends ({region})",
                "snippet": desc[:220] or f"Trending search in {region}",
                "publishedAt": pub_date,
            }
        )

    if q_words:
        matched = [
            e
            for e in all_entries
            if any(w in f"{e['title']} {e['snippet']}".lower() for w in q_words)
        ]
        items = matched[:limit] if matched else all_entries[: max(3, limit // 2)]
    else:
        items = all_entries[:limit]
    return items


def fetch_tavily(query: str, days: int = 7, limit: int = 5) -> list[dict]:
    if not config.TAVILY_API_KEY or not query.strip():
        return []
    with httpx.Client(timeout=config.IDEATION_TREND_TIMEOUT_SECONDS) as client:
        resp = client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": config.TAVILY_API_KEY,
                "query": query.strip(),
                "search_depth": "basic",
                "topic": "news",
                "days": days,
                "max_results": limit,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    results: list[dict] = []
    for row in data.get("results") or []:
        url = (row.get("url") or "").strip()
        title = (row.get("title") or "").strip()
        if not url or not title:
            continue
        results.append(
            {
                "title": title,
                "url": url,
                "source": "Tavily News",
                "snippet": (row.get("content") or "").strip()[:280],
                "publishedAt": row.get("published_date"),
            }
        )
    return results


def fetch_serper_news(query: str, geo: str = "US", limit: int = 5) -> list[dict]:
    if not config.SERPER_API_KEY or not query.strip():
        return []
    with httpx.Client(timeout=config.IDEATION_TREND_TIMEOUT_SECONDS) as client:
        resp = client.post(
            "https://google.serper.dev/news",
            headers={
                "X-API-KEY": config.SERPER_API_KEY,
                "Content-Type": "application/json",
            },
            json={
                "q": query.strip(),
                "gl": _normalize_geo(geo).lower(),
                "tbs": "qdr:w",
                "num": limit,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    results: list[dict] = []
    for row in data.get("news") or []:
        url = (row.get("link") or "").strip()
        title = (row.get("title") or "").strip()
        if not url or not title:
            continue
        results.append(
            {
                "title": title,
                "url": url,
                "source": row.get("source") or "Google News",
                "snippet": (row.get("snippet") or "").strip()[:280],
                "publishedAt": row.get("date"),
            }
        )
    return results


def fetch_youtube_trends(query: str, days: int = 14, limit: int = 4) -> list[dict]:
    if not config.YOUTUBE_API_KEY or not query.strip():
        return []
    published_after = (datetime.now(timezone.utc) - timedelta(days=days)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    with httpx.Client(timeout=config.IDEATION_TREND_TIMEOUT_SECONDS) as client:
        resp = client.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "part": "snippet",
                "q": query.strip(),
                "type": "video",
                "order": "viewCount",
                "publishedAfter": published_after,
                "maxResults": limit,
                "key": config.YOUTUBE_API_KEY,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    results: list[dict] = []
    for row in data.get("items") or []:
        vid = (row.get("id") or {}).get("videoId")
        snippet = row.get("snippet") or {}
        title = (snippet.get("title") or "").strip()
        if not vid or not title:
            continue
        results.append(
            {
                "title": title,
                "url": f"https://www.youtube.com/watch?v={vid}",
                "source": f"YouTube · {snippet.get('channelTitle') or 'Video'}",
                "snippet": (snippet.get("description") or "").strip()[:240],
                "publishedAt": snippet.get("publishedAt"),
            }
        )
    return results


def fetch_gnews(query: str, geo: str = "US", limit: int = 4) -> list[dict]:
    if not config.GNEWS_API_KEY or not query.strip():
        return []
    with httpx.Client(timeout=config.IDEATION_TREND_TIMEOUT_SECONDS) as client:
        resp = client.get(
            "https://gnews.io/api/v4/search",
            params={
                "q": query.strip(),
                "lang": "en",
                "country": _normalize_geo(geo).lower(),
                "max": limit,
                "apikey": config.GNEWS_API_KEY,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    results: list[dict] = []
    for row in data.get("articles") or []:
        url = (row.get("url") or "").strip()
        title = (row.get("title") or "").strip()
        if not url or not title:
            continue
        src = (row.get("source") or {}).get("name") or "GNews"
        results.append(
            {
                "title": title,
                "url": url,
                "source": src,
                "snippet": (row.get("description") or "").strip()[:240],
                "publishedAt": row.get("publishedAt"),
            }
        )
    return results


def gather_trends(query: str, *, geo: str = "US", max_items: int | None = None) -> list[dict]:
    """Fetches trend signals in parallel across all active sources with graceful per-source fallback."""
    cap = max_items or config.IDEATION_MAX_SOURCES
    tasks = [
        ("google_trends_rss", lambda: fetch_google_trends_rss(query, geo=geo, limit=5)),
    ]
    if config.TAVILY_API_KEY:
        tasks.append(("tavily", lambda: fetch_tavily(query, days=7, limit=5)))
    if config.SERPER_API_KEY:
        tasks.append(("serper", lambda: fetch_serper_news(query, geo=geo, limit=5)))
    if config.YOUTUBE_API_KEY:
        tasks.append(("youtube", lambda: fetch_youtube_trends(query, days=14, limit=4)))
    if config.GNEWS_API_KEY:
        tasks.append(("gnews", lambda: fetch_gnews(query, geo=geo, limit=4)))

    collected: list[dict] = []
    with ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        future_map = {pool.submit(fn): name for name, fn in tasks}
        for future in as_completed(future_map):
            name = future_map[future]
            try:
                rows = future.result() or []
                collected.extend(rows)
            except Exception as exc:
                logger.warning("Trend source '%s' failed: %s", name, exc)

    # Deduplicate by URL, keeping API search results before generic RSS when capped
    seen_urls: set[str] = set()
    deduped: list[dict] = []
    prioritized = sorted(
        collected,
        key=lambda r: 1 if str(r.get("source", "")).startswith("Google Trends") else 0,
    )
    for item in prioritized:
        url = (item.get("url") or "").strip()
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)
        deduped.append(item)
        if len(deduped) >= cap:
            break
    return deduped
