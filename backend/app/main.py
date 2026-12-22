import asyncio
from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import (
    FRONTEND_ORIGINS,
    GMAIL_SCHEDULER_ENABLED,
    GMAIL_SCHEDULER_INTERVAL_SECONDS,
    LINKEDIN_SCHEDULER_ENABLED,
    LINKEDIN_SCHEDULER_INTERVAL_SECONDS,
)
from .database import SessionLocal, get_db, init_db
from .routes.approvals import router as approvals_router
from .routes.audit import router as audit_router
from .routes.auth import router as auth_router
from .routes.campaigns import router as campaigns_router
from .routes.content import router as content_router
from .routes.gmail import router as gmail_router
from .routes.google_calendar import router as google_calendar_router
from .routes.ideation import router as ideation_router
from .routes.linkedin import router as linkedin_router
from .routes.notifications import router as notifications_router
from .services.gmail import send_due_email_campaigns
from .services.image_generator import read_media_file
from .services.linkedin import publish_due_linkedin_posts
from .services.manual_publish import process_due_manual_posts

logger = logging.getLogger(__name__)


async def _linkedin_auto_publish_loop(app: FastAPI) -> None:
    """Periodically publishes due scheduled LinkedIn posts in the background."""
    while True:
        try:
            session_factory = getattr(app.state, "session_factory", SessionLocal)
            await asyncio.to_thread(publish_due_linkedin_posts, session_factory)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("LinkedIn background auto-publish check failed: %s", exc)
        await asyncio.sleep(LINKEDIN_SCHEDULER_INTERVAL_SECONDS)


async def _gmail_auto_send_loop(app: FastAPI) -> None:
    """Periodically sends due scheduled Email campaigns via Gmail."""
    while True:
        try:
            session_factory = getattr(app.state, "session_factory", SessionLocal)
            await asyncio.to_thread(send_due_email_campaigns, session_factory)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Gmail background auto-send check failed: %s", exc)
        await asyncio.sleep(GMAIL_SCHEDULER_INTERVAL_SECONDS)


async def _manual_publish_reminder_loop(app: FastAPI) -> None:
    """Moves due manual-channel posts to 'Ready to Publish' and dispatches Slack reminders."""
    while True:
        try:
            session_factory = getattr(app.state, "session_factory", SessionLocal)
            await asyncio.to_thread(process_due_manual_posts, session_factory)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Manual publish reminder check failed: %s", exc)
        await asyncio.sleep(LINKEDIN_SCHEDULER_INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    scheduler_task = None
    gmail_task = None
    manual_task = None
    if LINKEDIN_SCHEDULER_ENABLED:
        scheduler_task = asyncio.create_task(_linkedin_auto_publish_loop(app))
        manual_task = asyncio.create_task(_manual_publish_reminder_loop(app))
    if GMAIL_SCHEDULER_ENABLED:
        gmail_task = asyncio.create_task(_gmail_auto_send_loop(app))
    try:
        yield
    finally:
        for task in (scheduler_task, gmail_task, manual_task):
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass


app = FastAPI(
    title="MarketFlow AI API",
    version="1.5.0",
    lifespan=lifespan,
)

app.state.session_factory = SessionLocal

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["health"])
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


@app.get("/api/media/{filename}", tags=["media"])
def serve_generated_media(filename: str):
    loaded = read_media_file(filename)
    if not loaded:
        raise HTTPException(status_code=404, detail="Media file not found.")
    data, mime_type = loaded
    return Response(
        content=data,
        media_type=mime_type,
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


app.include_router(auth_router)
app.include_router(campaigns_router)
app.include_router(content_router)
app.include_router(approvals_router)
app.include_router(audit_router)
app.include_router(google_calendar_router)
app.include_router(linkedin_router)
app.include_router(gmail_router)
app.include_router(ideation_router)
app.include_router(notifications_router)
