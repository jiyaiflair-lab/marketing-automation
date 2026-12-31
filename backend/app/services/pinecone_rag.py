import logging
import re
import threading
import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..models import BrandDocument, Campaign, ContentItem

logger = logging.getLogger(__name__)

PINECONE_CONTROL_BASE = "https://api.pinecone.io"
PINECONE_API_VERSION = "2025-01"
MODEL_DIMENSIONS = {
    "multilingual-e5-large": 1024,
    "llama-text-embed-v2": 1024,
}
INDEXABLE_POST_STATUSES = {"Approved", "Scheduled", "Ready to Publish", "Published"}

_host_lock = threading.Lock()
_cached_host: str | None = None


class PineconeError(RuntimeError):
    """Raised when Pinecone API calls fail or credentials are missing."""


def is_pinecone_configured() -> bool:
    return bool(config.PINECONE_API_KEY)


def _headers() -> dict[str, str]:
    return {
        "Api-Key": config.PINECONE_API_KEY,
        "Content-Type": "application/json",
        "X-Pinecone-API-Version": PINECONE_API_VERSION,
    }


def chunk_text(text: str, *, chunk_size: int = 700, overlap: int = 100) -> list[str]:
    """Splits text into overlapping paragraph-aware chunks suitable for embeddings."""
    cleaned = re.sub(r"\r\n?", "\n", (text or "")).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    chunks: list[str] = []
    current = ""

    for para in paragraphs:
        if len(para) > chunk_size:
            if current:
                chunks.append(current.strip())
                current = ""
            start = 0
            while start < len(para):
                end = min(len(para), start + chunk_size)
                chunks.append(para[start:end].strip())
                if end >= len(para):
                    break
                start = max(start + 1, end - overlap)
            continue

        candidate = f"{current}\n\n{para}".strip() if current else para
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            if current:
                chunks.append(current.strip())
            tail = current[-overlap:].strip() if overlap > 0 and len(current) > overlap else ""
            current = f"{tail}\n\n{para}".strip() if tail else para

    if current:
        chunks.append(current.strip())
    return chunks


def invalidate_cached_host() -> None:
    """Clears the cached Pinecone index host so the next call re-resolves it."""
    global _cached_host
    with _host_lock:
        _cached_host = None


def _extract_dimension() -> int:
    return MODEL_DIMENSIONS.get(config.PINECONE_EMBED_MODEL, 1024)


def get_or_create_index_host() -> str:
    """Resolves the Pinecone index data-plane host, creating a serverless index if missing."""
    global _cached_host
    if not is_pinecone_configured():
        raise PineconeError("PINECONE_API_KEY is not configured in backend/.env.")

    if config.PINECONE_INDEX_HOST:
        host = config.PINECONE_INDEX_HOST
        return host if host.startswith("http") else f"https://{host}"

    with _host_lock:
        if _cached_host:
            return _cached_host

        index_name = config.PINECONE_INDEX_NAME or "marketflow-brand-rag"
        with httpx.Client(timeout=20.0) as client:
            resp = client.get(
                f"{PINECONE_CONTROL_BASE}/indexes/{index_name}",
                headers=_headers(),
            )
            if resp.status_code == 404:
                dim = _extract_dimension()
                create_resp = client.post(
                    f"{PINECONE_CONTROL_BASE}/indexes",
                    headers=_headers(),
                    json={
                        "name": index_name,
                        "dimension": dim,
                        "metric": "cosine",
                        "spec": {
                            "serverless": {
                                "cloud": config.PINECONE_CLOUD or "aws",
                                "region": config.PINECONE_REGION or "us-east-1",
                            }
                        },
                    },
                )
                if create_resp.status_code >= 400:
                    raise PineconeError(
                        f"Could not create Pinecone index '{index_name}' ({create_resp.status_code}): "
                        f"{create_resp.text[:300]}"
                    )
                host_raw = (create_resp.json().get("host") or "").strip()
                # Wait briefly until index reports ready
                for _ in range(15):
                    poll = client.get(
                        f"{PINECONE_CONTROL_BASE}/indexes/{index_name}",
                        headers=_headers(),
                    )
                    if poll.status_code == 200:
                        data = poll.json()
                        host_raw = (data.get("host") or host_raw).strip()
                        if (data.get("status") or {}).get("ready"):
                            break
                    time.sleep(1.5)
            elif resp.status_code >= 400:
                raise PineconeError(
                    f"Pinecone index lookup failed ({resp.status_code}): {resp.text[:300]}"
                )
            else:
                host_raw = (resp.json().get("host") or "").strip()

        if not host_raw:
            raise PineconeError(f"Pinecone did not return a host URL for index '{index_name}'.")
        _cached_host = host_raw if host_raw.startswith("http") else f"https://{host_raw}"
        return _cached_host


def embed_texts(texts: list[str], *, input_type: str = "passage") -> list[list[float]]:
    """Generates embeddings using Pinecone Inference API (no extra embedding key required)."""
    if not texts:
        return []
    if not is_pinecone_configured():
        raise PineconeError("PINECONE_API_KEY is not configured in backend/.env.")

    model = config.PINECONE_EMBED_MODEL or "multilingual-e5-large"
    all_vectors: list[list[float]] = []
    batch_size = 32

    with httpx.Client(timeout=30.0) as client:
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            resp = client.post(
                f"{PINECONE_CONTROL_BASE}/embed",
                headers=_headers(),
                json={
                    "model": model,
                    "parameters": {"input_type": input_type, "truncate": "END"},
                    "inputs": [{"text": t} for t in batch],
                },
            )
            if resp.status_code >= 400:
                raise PineconeError(
                    f"Pinecone embedding failed ({resp.status_code}): {resp.text[:300]}"
                )
            rows = resp.json().get("data") or []
            if len(rows) != len(batch):
                raise PineconeError("Pinecone returned unexpected embedding count.")
            all_vectors.extend(row["values"] for row in rows)

    return all_vectors


def upsert_vectors(vectors: list[dict]) -> int:
    if not vectors:
        return 0
    host = get_or_create_index_host()
    namespace = config.PINECONE_NAMESPACE or "brand"
    total = 0
    batch_size = 50
    with httpx.Client(timeout=30.0) as client:
        for i in range(0, len(vectors), batch_size):
            batch = vectors[i : i + batch_size]
            try:
                resp = client.post(
                    f"{host}/vectors/upsert",
                    headers=_headers(),
                    json={"vectors": batch, "namespace": namespace},
                )
            except httpx.ConnectError:
                invalidate_cached_host()
                raise
            if resp.status_code == 404:
                invalidate_cached_host()
            if resp.status_code >= 400:
                raise PineconeError(
                    f"Pinecone upsert failed ({resp.status_code}): {resp.text[:300]}"
                )
            total += len(batch)
    return total


def delete_by_source(source_type: str, source_id: str) -> None:
    if not is_pinecone_configured():
        return
    host = get_or_create_index_host()
    namespace = config.PINECONE_NAMESPACE or "brand"
    with httpx.Client(timeout=20.0) as client:
        try:
            resp = client.post(
                f"{host}/vectors/delete",
                headers=_headers(),
                json={
                    "namespace": namespace,
                    "filter": {
                        "source_type": {"$eq": source_type},
                        "source_id": {"$eq": source_id},
                    },
                },
            )
        except httpx.ConnectError:
            invalidate_cached_host()
            raise
        if resp.status_code == 404:
            # Namespace doesn't exist yet on a fresh index — nothing to delete
            return
        if resp.status_code >= 400:
            raise PineconeError(
                f"Pinecone delete failed ({resp.status_code}): {resp.text[:300]}"
            )


def _campaign_to_text(campaign: Campaign) -> str:
    channels = ", ".join(campaign.channels or [])
    parts = [
        f"Campaign: {campaign.campaign_name}",
        f"Product/Service: {campaign.product_name}",
        f"Description: {campaign.product_description}",
        f"Target Audience: {campaign.target_audience}",
        f"Objective: {campaign.objective}",
        f"Tone: {campaign.tone}",
        f"Channels: {channels}",
        f"Key Messages: {campaign.key_messages}",
    ]
    return "\n".join(p for p in parts if p.split(": ", 1)[-1].strip())


def index_campaign(campaign: Campaign) -> int:
    text = _campaign_to_text(campaign)
    chunks = chunk_text(text)
    if not chunks:
        return 0
    embeddings = embed_texts(chunks, input_type="passage")
    vectors = [
        {
            "id": f"campaign:{campaign.campaign_id}:{idx}",
            "values": vec,
            "metadata": {
                "source_type": "campaign",
                "source_id": campaign.campaign_id,
                "title": (campaign.campaign_name or "")[:180],
                "platform": ", ".join(campaign.channels or [])[:120],
                "text": chunk[:900],
            },
        }
        for idx, (chunk, vec) in enumerate(zip(chunks, embeddings))
    ]
    delete_by_source("campaign", campaign.campaign_id)
    return upsert_vectors(vectors)


def index_content_item(item: ContentItem) -> int:
    if item.status not in INDEXABLE_POST_STATUSES:
        delete_by_source("post", item.content_id)
        return 0
    full_text = (
        f"Title: {item.title}\n"
        f"Campaign: {item.campaign_name}\n"
        f"Channel: {item.platform}\n"
        f"Status: {item.status}\n\n"
        f"{item.text or ''}"
    ).strip()
    chunks = chunk_text(full_text)
    if not chunks:
        return 0
    embeddings = embed_texts(chunks, input_type="passage")
    vectors = [
        {
            "id": f"post:{item.content_id}:{idx}",
            "values": vec,
            "metadata": {
                "source_type": "post",
                "source_id": item.content_id,
                "title": (item.title or "")[:180],
                "platform": (item.platform or "")[:80],
                "status": (item.status or "")[:40],
                "text": chunk[:900],
            },
        }
        for idx, (chunk, vec) in enumerate(zip(chunks, embeddings))
    ]
    delete_by_source("post", item.content_id)
    return upsert_vectors(vectors)


def index_brand_document(doc: BrandDocument) -> int:
    chunks = chunk_text(doc.content_text)
    if not chunks:
        return 0
    embeddings = embed_texts(chunks, input_type="passage")
    vectors = [
        {
            "id": f"brand_doc:{doc.doc_id}:{idx}",
            "values": vec,
            "metadata": {
                "source_type": "brand_doc",
                "source_id": doc.doc_id,
                "title": (doc.title or "")[:180],
                "platform": "Brand Knowledge",
                "text": chunk[:900],
            },
        }
        for idx, (chunk, vec) in enumerate(zip(chunks, embeddings))
    ]
    delete_by_source("brand_doc", doc.doc_id)
    return upsert_vectors(vectors)


def _run_bg(fn, *args) -> None:
    def _wrapper():
        try:
            fn(*args)
        except Exception as exc:
            logger.warning("Background Pinecone sync failed: %s", exc)

    threading.Thread(target=_wrapper, daemon=True).start()


def safe_index_campaign_async(campaign: Campaign) -> None:
    if is_pinecone_configured():
        # Copy fields safely before spawning thread
        snapshot = Campaign(
            campaign_id=campaign.campaign_id,
            campaign_name=campaign.campaign_name,
            product_name=campaign.product_name,
            product_description=campaign.product_description,
            target_audience=campaign.target_audience,
            objective=campaign.objective,
            key_messages=campaign.key_messages,
            tone=campaign.tone,
            channels=list(campaign.channels or []),
        )
        _run_bg(index_campaign, snapshot)


def safe_index_content_async(item: ContentItem) -> None:
    if is_pinecone_configured():
        snapshot = ContentItem(
            content_id=item.content_id,
            title=item.title,
            campaign_name=item.campaign_name,
            platform=item.platform,
            status=item.status,
            text=item.text,
        )
        _run_bg(index_content_item, snapshot)


def safe_delete_source_async(source_type: str, source_id: str) -> None:
    if is_pinecone_configured():
        _run_bg(delete_by_source, source_type, source_id)


def reindex_all_from_db(db: Session) -> dict:
    """Backfills all existing campaigns, approved/published posts, and brand docs into Pinecone."""
    host = get_or_create_index_host()
    campaigns = db.execute(select(Campaign)).scalars().all()
    posts = db.execute(
        select(ContentItem).where(ContentItem.status.in_(INDEXABLE_POST_STATUSES))
    ).scalars().all()
    docs = db.execute(select(BrandDocument)).scalars().all()

    total_chunks = 0
    for camp in campaigns:
        total_chunks += index_campaign(camp)
    for post in posts:
        total_chunks += index_content_item(post)
    for doc in docs:
        count = index_brand_document(doc)
        doc.chunk_count = count
        total_chunks += count

    db.commit()
    return {
        "campaigns": len(campaigns),
        "posts": len(posts),
        "docs": len(docs),
        "chunks": total_chunks,
        "indexHost": host,
    }


def query_brand_context(query: str, *, top_k: int | None = None) -> list[dict]:
    """Queries Pinecone for relevant internal brand docs, campaigns, and past posts."""
    if not is_pinecone_configured() or not (query or "").strip():
        return []
    host = get_or_create_index_host()
    namespace = config.PINECONE_NAMESPACE or "brand"
    k = top_k or config.RAG_TOP_K
    [query_vec] = embed_texts([query.strip()], input_type="query")

    with httpx.Client(timeout=20.0) as client:
        try:
            resp = client.post(
                f"{host}/query",
                headers=_headers(),
                json={
                    "namespace": namespace,
                    "vector": query_vec,
                    "topK": k,
                    "includeMetadata": True,
                },
            )
        except httpx.ConnectError:
            invalidate_cached_host()
            raise
        if resp.status_code == 404:
            invalidate_cached_host()
        if resp.status_code >= 400:
            raise PineconeError(
                f"Pinecone query failed ({resp.status_code}): {resp.text[:300]}"
            )
        matches = resp.json().get("matches") or []

    results: list[dict] = []
    for m in matches:
        score = float(m.get("score") or 0.0)
        if score < 0.25:
            continue
        meta = m.get("metadata") or {}
        results.append(
            {
                "sourceType": meta.get("source_type") or "brand_doc",
                "sourceId": meta.get("source_id") or "",
                "title": meta.get("title") or "Brand Context",
                "platform": meta.get("platform") or "",
                "score": round(score, 3),
                "text": (meta.get("text") or "").strip(),
            }
        )
    return results


SIMILAR_POST_THRESHOLD = 0.82


def find_similar_posts_for_ideas(
    ideas: list[dict],
    *,
    min_score: float = SIMILAR_POST_THRESHOLD,
) -> list[dict | None]:
    """Checks each generated idea against indexed old posts in Pinecone in one batched embed call."""
    if not is_pinecone_configured() or not ideas:
        return [None] * len(ideas)

    texts = [
        " — ".join(
            part
            for part in (
                str(i.get("title") or "").strip(),
                str(i.get("hook") or "").strip(),
                str(i.get("angle") or "").strip(),
            )
            if part
        )[:600]
        for i in ideas
    ]
    non_empty_indices = [idx for idx, txt in enumerate(texts) if txt]
    results: list[dict | None] = [None] * len(ideas)
    if not non_empty_indices:
        return results

    host = get_or_create_index_host()
    namespace = config.PINECONE_NAMESPACE or "brand"
    vectors = embed_texts([texts[idx] for idx in non_empty_indices], input_type="query")

    with httpx.Client(timeout=20.0) as client:
        for idx, vec in zip(non_empty_indices, vectors):
            try:
                resp = client.post(
                    f"{host}/query",
                    headers=_headers(),
                    json={
                        "namespace": namespace,
                        "vector": vec,
                        "topK": 1,
                        "includeMetadata": True,
                        "filter": {"source_type": {"$eq": "post"}},
                    },
                )
            except httpx.ConnectError:
                invalidate_cached_host()
                raise
            if resp.status_code == 404:
                invalidate_cached_host()
                continue
            if resp.status_code >= 400:
                raise PineconeError(
                    f"Pinecone similar-post query failed ({resp.status_code}): {resp.text[:300]}"
                )
            matches = resp.json().get("matches") or []
            if not matches:
                continue
            best = matches[0]
            score = float(best.get("score") or 0.0)
            if score < min_score:
                continue
            meta = best.get("metadata") or {}
            results[idx] = {
                "contentId": str(meta.get("source_id") or ""),
                "title": str(meta.get("title") or "Existing post"),
                "platform": str(meta.get("platform") or ""),
                "status": str(meta.get("status") or ""),
                "score": round(score, 3),
            }

    return results


CHAT_MEMORY_NAMESPACE = "chat_memory"


def upsert_chat_memory(*, user_id: str, session_id: str, title: str, text: str) -> None:
    """Stores a compact takeaway or rolling summary from a chat into Pinecone chat_memory."""
    if not is_pinecone_configured() or not (text or "").strip():
        return
    host = get_or_create_index_host()
    [vec] = embed_texts([text.strip()[:1200]], input_type="passage")
    vector_id = f"chat_mem:{session_id}"
    with httpx.Client(timeout=20.0) as client:
        try:
            resp = client.post(
                f"{host}/vectors/upsert",
                headers=_headers(),
                json={
                    "namespace": CHAT_MEMORY_NAMESPACE,
                    "vectors": [
                        {
                            "id": vector_id,
                            "values": vec,
                            "metadata": {
                                "user_id": user_id,
                                "session_id": session_id,
                                "title": (title or "Past brainstorm")[:160],
                                "text": text.strip()[:900],
                            },
                        }
                    ],
                },
            )
        except httpx.ConnectError:
            invalidate_cached_host()
            raise
        if resp.status_code == 404:
            invalidate_cached_host()
        if resp.status_code >= 400:
            raise PineconeError(
                f"Pinecone chat_memory upsert failed ({resp.status_code}): {resp.text[:300]}"
            )


def query_chat_memory(
    *,
    user_id: str,
    query: str,
    exclude_session_id: str | None = None,
    top_k: int = 3,
) -> list[dict]:
    """Recalls relevant summaries/takeaways from the user's OTHER past ideation chats."""
    if not is_pinecone_configured() or not (query or "").strip() or not user_id:
        return []
    host = get_or_create_index_host()
    [query_vec] = embed_texts([query.strip()], input_type="query")
    flt: dict = {"user_id": {"$eq": user_id}}
    if exclude_session_id:
        flt = {
            "$and": [
                {"user_id": {"$eq": user_id}},
                {"session_id": {"$ne": exclude_session_id}},
            ]
        }

    with httpx.Client(timeout=20.0) as client:
        try:
            resp = client.post(
                f"{host}/query",
                headers=_headers(),
                json={
                    "namespace": CHAT_MEMORY_NAMESPACE,
                    "vector": query_vec,
                    "topK": top_k,
                    "includeMetadata": True,
                    "filter": flt,
                },
            )
        except httpx.ConnectError:
            invalidate_cached_host()
            raise
        if resp.status_code == 404:
            invalidate_cached_host()
        if resp.status_code >= 400:
            raise PineconeError(
                f"Pinecone chat_memory query failed ({resp.status_code}): {resp.text[:300]}"
            )
        matches = resp.json().get("matches") or []

    results: list[dict] = []
    for m in matches:
        score = float(m.get("score") or 0.0)
        if score < 0.30:
            continue
        meta = m.get("metadata") or {}
        results.append(
            {
                "sessionId": meta.get("session_id") or "",
                "title": meta.get("title") or "Past brainstorm",
                "score": round(score, 3),
                "text": (meta.get("text") or "").strip(),
            }
        )
    return results


def delete_chat_memory_for_session(session_id: str) -> None:
    if not is_pinecone_configured() or not session_id:
        return
    host = get_or_create_index_host()
    with httpx.Client(timeout=20.0) as client:
        client.post(
            f"{host}/vectors/delete",
            headers=_headers(),
            json={
                "namespace": CHAT_MEMORY_NAMESPACE,
                "ids": [f"chat_mem:{session_id}"],
            },
        )


def safe_delete_chat_memory_async(session_id: str) -> None:
    if is_pinecone_configured():
        _run_bg(delete_chat_memory_for_session, session_id)


def safe_upsert_chat_memory_async(*, user_id: str, session_id: str, title: str, text: str) -> None:
    if is_pinecone_configured() and user_id and (text or "").strip():
        _run_bg(
            lambda: upsert_chat_memory(
                user_id=user_id,
                session_id=session_id,
                title=title,
                text=text,
            )
        )
