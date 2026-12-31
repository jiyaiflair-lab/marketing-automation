import base64
from datetime import datetime, timezone
import shutil
import subprocess
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import SessionLocal, get_db
from ..models import BrandDocument, Campaign, IdeationMessage, IdeationSession, User, UserMemory
from ..schemas import (
    BrandDocumentCreateRequest,
    BrandDocumentPdfUploadRequest,
    BrandDocumentResponse,
    CampaignResponse,
    CreateIdeationSessionRequest,
    IdeationChatRequest,
    IdeationChatResponse,
    IdeationContext,
    IdeationIdea,
    IdeationIdeaToCampaignRequest,
    IdeationMessageResponse,
    IdeationSessionDetailResponse,
    IdeationSessionSummaryResponse,
    IdeationSourceItem,
    IdeationSourceStatusItem,
    RagReindexResponse,
    UserMemoryCreateRequest,
    UserMemoryResponse,
)
from ..services.auth import get_current_user, resolve_approver
from ..services.ideation_bot import run_ideation_turn
from ..services.ideation_memory import (
    add_user_memory,
    list_user_memories,
    maybe_extract_and_save_memory_async,
    maybe_update_session_summary_async,
)
from ..services.pinecone_rag import (
    PineconeError,
    delete_by_source,
    index_brand_document,
    is_pinecone_configured,
    reindex_all_from_db,
    safe_delete_chat_memory_async,
    safe_delete_source_async,
    safe_index_campaign_async,
    safe_upsert_chat_memory_async,
)
from ..services.serializers import campaign_to_response
from ..services.trend_sources import get_sources_status

router = APIRouter(prefix="/api/ideation", tags=["ideation"])


def _session_to_summary(row: IdeationSession, message_count: int = 0) -> IdeationSessionSummaryResponse:
    return IdeationSessionSummaryResponse(
        session_id=row.session_id,
        title=row.title,
        context=IdeationContext(**(row.context or {})),
        messageCount=message_count,
        createdAt=row.created_at.isoformat() if row.created_at else "",
        updatedAt=row.updated_at.isoformat() if row.updated_at else "",
    )


def _message_to_response(row: IdeationMessage) -> IdeationMessageResponse:
    return IdeationMessageResponse(
        message_id=row.message_id,
        session_id=row.session_id,
        role=row.role,  # type: ignore[arg-type]
        content=row.content or "",
        ideas=[IdeationIdea(**i) for i in (row.ideas or []) if isinstance(i, dict)],
        sources=[IdeationSourceItem(**s) for s in (row.sources or []) if isinstance(s, dict)],
        provider=row.provider,
        createdAt=row.created_at.isoformat() if row.created_at else "",
    )


@router.get("/sources-status", response_model=list[IdeationSourceStatusItem])
def ideation_sources_status(_: User = Depends(get_current_user)):
    return [IdeationSourceStatusItem(**item) for item in get_sources_status()]


@router.get("/sessions", response_model=list[IdeationSessionSummaryResponse])
def list_ideation_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.execute(
        select(IdeationSession)
        .where(IdeationSession.user_id == current_user.user_id)
        .order_by(IdeationSession.updated_at.desc())
    ).scalars().all()

    counts: dict[str, int] = {}
    if rows:
        ids = [r.session_id for r in rows]
        count_rows = db.execute(
            select(IdeationMessage.session_id, func.count(IdeationMessage.message_id))
            .where(IdeationMessage.session_id.in_(ids))
            .group_by(IdeationMessage.session_id)
        ).all()
        counts = {sid: int(cnt) for sid, cnt in count_rows}

    return [_session_to_summary(row, counts.get(row.session_id, 0)) for row in rows]


@router.post(
    "/sessions",
    response_model=IdeationSessionSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_ideation_session(
    payload: CreateIdeationSessionRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ctx = (payload.context.model_dump() if payload and payload.context else {})
    title = (payload.title if payload else None) or ctx.get("niche") or "New Ideation Chat"
    session = IdeationSession(
        session_id=f"ids-{uuid.uuid4().hex[:10]}",
        user_id=current_user.user_id,
        title=title.strip()[:200] or "New Ideation Chat",
        context=ctx,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _session_to_summary(session, 0)


@router.get("/sessions/{session_id}", response_model=IdeationSessionDetailResponse)
def get_ideation_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.get(IdeationSession, session_id)
    if not session or session.user_id != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ideation session not found.",
        )

    messages = db.execute(
        select(IdeationMessage)
        .where(IdeationMessage.session_id == session_id)
        .order_by(IdeationMessage.created_at.asc())
    ).scalars().all()
    return IdeationSessionDetailResponse(
        session=_session_to_summary(session, len(messages)),
        messages=[_message_to_response(m) for m in messages],
    )


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ideation_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.get(IdeationSession, session_id)
    if not session or session.user_id != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ideation session not found.",
        )
    db.delete(session)
    db.commit()
    safe_delete_chat_memory_async(session_id)


@router.post("/sessions/{session_id}/chat", response_model=IdeationChatResponse)
def chat_ideation_session(
    session_id: str,
    payload: IdeationChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.get(IdeationSession, session_id)
    if not session or session.user_id != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ideation session not found.",
        )

    if payload.context is not None:
        session.context = payload.context.model_dump()

    prior_rows = db.execute(
        select(IdeationMessage)
        .where(IdeationMessage.session_id == session_id)
        .order_by(IdeationMessage.created_at.asc())
    ).scalars().all()
    history = [
        {
            "role": m.role,
            "content": m.content,
            "ideas": m.ideas or [],
            "sources": m.sources or [],
        }
        for m in prior_rows
    ]

    user_msg = IdeationMessage(
        message_id=f"idm-{uuid.uuid4().hex[:10]}",
        session_id=session_id,
        role="user",
        content=payload.message.strip(),
        ideas=[],
        sources=[],
    )
    db.add(user_msg)

    if session.title == "New Ideation Chat" and payload.message.strip():
        session.title = payload.message.strip()[:80]
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user_msg)

    saved_memories = [m.fact for m in list_user_memories(db, current_user.user_id)]

    try:
        result = run_ideation_turn(
            user_message=payload.message.strip(),
            context=session.context or {},
            history=history,
            fetch_trends=payload.fetchTrends,
            use_brand_rag=payload.useBrandRag,
            session_summary=session.summary or "",
            user_memories=saved_memories,
            user_id=current_user.user_id,
            session_id=session_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Ideation failed: {exc}",
        ) from exc

    assistant_msg = IdeationMessage(
        message_id=f"idm-{uuid.uuid4().hex[:10]}",
        session_id=session_id,
        role="assistant",
        content=result["content"],
        ideas=result["ideas"],
        sources=result["sources"],
        provider=result["provider"],
    )
    db.add(assistant_msg)
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(assistant_msg)
    db.refresh(session)

    # Background long-term memory updates (non-blocking)
    maybe_extract_and_save_memory_async(SessionLocal, current_user.user_id, payload.message.strip())
    maybe_update_session_summary_async(SessionLocal, session_id)
    if not session.summary:
        if result.get("ideas"):
            idea_titles = "; ".join(
                f"{i.get('title', '')} ({i.get('channel', '')})"
                for i in result["ideas"][:5]
                if i.get("title")
            )
            safe_upsert_chat_memory_async(
                user_id=current_user.user_id,
                session_id=session_id,
                title=session.title,
                text=f"Topic: {session.title}\nIdeas discussed: {idea_titles}",
            )
        elif result.get("provider") and len(prior_rows) >= 2:
            snippet = (result.get("content") or "").strip()[:450]
            if snippet:
                safe_upsert_chat_memory_async(
                    user_id=current_user.user_id,
                    session_id=session_id,
                    title=session.title,
                    text=f"Topic: {session.title}\nLatest discussion: {snippet}",
                )

    total_messages = len(prior_rows) + 2
    return IdeationChatResponse(
        session=_session_to_summary(session, total_messages),
        userMessage=_message_to_response(user_msg),
        assistantMessage=_message_to_response(assistant_msg),
    )


@router.post(
    "/ideas/to-campaign",
    response_model=CampaignResponse,
    status_code=status.HTTP_201_CREATED,
)
def convert_idea_to_campaign(
    payload: IdeationIdeaToCampaignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates a pre-filled Campaign Brief from an ideation idea card."""
    idea = payload.idea
    ctx = payload.context
    channels = [ch for ch in (ctx.channels or []) if ch in {"LinkedIn", "Instagram", "Email", "Internal Announcement"}]
    if idea.channel in {"LinkedIn", "Instagram", "Email", "Internal Announcement"} and idea.channel not in channels:
        channels = [idea.channel, *channels]
    if not channels:
        channels = [idea.channel if idea.channel in {"LinkedIn", "Instagram", "Email", "Internal Announcement"} else "LinkedIn"]

    assigned_id, assigned_name = (
        resolve_approver(db, current_user.default_approver_id)
        if current_user.default_approver_id
        else (None, None)
    )

    key_messages_parts = [p for p in [f"Hook: {idea.hook}" if idea.hook else "", idea.angle, f"Why now: {idea.whyTrending}" if idea.whyTrending else "", f"CTA: {idea.cta}" if idea.cta else ""] if p]
    instructions_parts = []
    if idea.format:
        instructions_parts.append(f"Suggested format: {idea.format}")
    if idea.sourceUrls:
        instructions_parts.append("Trend references: " + ", ".join(idea.sourceUrls))

    campaign = Campaign(
        campaign_id=f"cmp-{uuid.uuid4().hex[:10]}",
        campaign_name=idea.title[:255],
        product_name=(ctx.niche or idea.title)[:255],
        product_description=idea.angle or idea.hook or idea.title,
        target_audience=(ctx.audience or "Marketing audience")[:500],
        objective=(ctx.objective or "Brand Awareness")[:120],
        key_messages="\n".join(key_messages_parts),
        tone="Professional",
        channels=channels,
        additional_instructions="\n".join(instructions_parts),
        sheet_synced=False,
        created_by_id=current_user.user_id,
        created_by_name=current_user.name,
        assigned_approver_id=assigned_id,
        assigned_approver_name=assigned_name,
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)
    safe_index_campaign_async(campaign)
    return campaign_to_response(campaign)


def _brand_doc_to_response(row: BrandDocument) -> BrandDocumentResponse:
    return BrandDocumentResponse(
        doc_id=row.doc_id,
        title=row.title,
        filename=row.filename or "",
        chunkCount=int(row.chunk_count or 0),
        uploadedByName=row.uploaded_by_name,
        createdAt=row.created_at.isoformat() if row.created_at else "",
    )


@router.get("/rag/docs", response_model=list[BrandDocumentResponse])
def list_brand_docs(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.execute(
        select(BrandDocument).order_by(BrandDocument.created_at.desc())
    ).scalars().all()
    return [_brand_doc_to_response(row) for row in rows]


@router.post(
    "/rag/docs",
    response_model=BrandDocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_doc(
    payload: BrandDocumentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_pinecone_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PINECONE_API_KEY is not configured in backend/.env.",
        )

    doc = BrandDocument(
        doc_id=f"bdoc-{uuid.uuid4().hex[:10]}",
        title=payload.title.strip(),
        filename=(payload.filename or "").strip(),
        content_text=payload.contentText.strip(),
        chunk_count=0,
        uploaded_by_name=current_user.name,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    try:
        chunk_count = index_brand_document(doc)
        doc.chunk_count = chunk_count
        db.commit()
        db.refresh(doc)
    except PineconeError as exc:
        db.delete(doc)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Pinecone indexing failed, document was not saved: {exc}",
        ) from exc

    return _brand_doc_to_response(doc)


@router.post(
    "/rag/docs/upload-pdf",
    response_model=BrandDocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_brand_doc_pdf(
    payload: BrandDocumentPdfUploadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_pinecone_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PINECONE_API_KEY is not configured in backend/.env.",
        )

    raw = (payload.pdfData or "").strip()
    if "," in raw and raw.lower().startswith("data:"):
        header, b64_part = raw.split(",", 1)
        if "pdf" not in header.lower():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file must be a PDF.",
            )
    else:
        b64_part = raw

    try:
        pdf_bytes = base64.b64decode(b64_part, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 PDF data.",
        ) from exc

    if not pdf_bytes.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid PDF document.",
        )
    if len(pdf_bytes) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF must be 10 MB or smaller.",
        )

    pdftotext_bin = shutil.which("pdftotext")
    if not pdftotext_bin:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PDF text extraction tool (pdftotext) is not installed on the server.",
        )

    try:
        proc = subprocess.run(
            [pdftotext_bin, "-layout", "-", "-"],
            input=pdf_bytes,
            capture_output=True,
            timeout=20,
            check=False,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to read PDF: {exc}",
        ) from exc

    if proc.returncode != 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not extract text from PDF. Make sure it isn't password-protected.",
        )

    extracted = proc.stdout.decode("utf-8", errors="ignore").strip()
    if len(extracted) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF appears to contain no selectable text (scanned image PDFs aren't supported yet).",
        )

    safe_filename = (payload.filename or "document.pdf").strip()[:255]
    title = (payload.title or "").strip() or safe_filename.rsplit(".", 1)[0] or "PDF Document"
    doc = BrandDocument(
        doc_id=f"bdoc-{uuid.uuid4().hex[:10]}",
        title=title[:200],
        filename=safe_filename,
        content_text=extracted[:200000],
        chunk_count=0,
        uploaded_by_name=current_user.name,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    try:
        chunk_count = index_brand_document(doc)
        doc.chunk_count = chunk_count
        db.commit()
        db.refresh(doc)
    except PineconeError as exc:
        db.delete(doc)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Pinecone indexing failed, PDF was not saved: {exc}",
        ) from exc

    return _brand_doc_to_response(doc)


@router.delete("/rag/docs/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_doc(
    doc_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    doc = db.get(BrandDocument, doc_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Brand document not found.",
        )
    db.delete(doc)
    db.commit()
    safe_delete_source_async("brand_doc", doc_id)


@router.post("/rag/reindex", response_model=RagReindexResponse)
def reindex_brand_rag(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if not is_pinecone_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PINECONE_API_KEY is not configured in backend/.env.",
        )
    try:
        result = reindex_all_from_db(db)
        return RagReindexResponse(**result)
    except PineconeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


def _memory_to_response(row: UserMemory) -> UserMemoryResponse:
    return UserMemoryResponse(
        memory_id=row.memory_id,
        fact=row.fact,
        source=row.source or "manual",
        createdAt=row.created_at.isoformat() if row.created_at else "",
    )


@router.get("/memories", response_model=list[UserMemoryResponse])
def get_user_memories_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return [_memory_to_response(m) for m in list_user_memories(db, current_user.user_id)]


@router.post(
    "/memories",
    response_model=UserMemoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_user_memory_endpoint(
    payload: UserMemoryCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = add_user_memory(db, current_user.user_id, payload.fact, source="manual")
    if not row:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That memory note already exists.",
        )
    return _memory_to_response(row)


@router.delete("/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_memory_endpoint(
    memory_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = db.get(UserMemory, memory_id)
    if not row or row.user_id != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory note not found.",
        )
    db.delete(row)
    db.commit()
