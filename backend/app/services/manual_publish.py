from datetime import datetime, timezone
import logging
import threading
import uuid

from sqlalchemy import select

from .. import config
from ..models import ContentItem
from .gmail import _parse_scheduled_utc
from .notifications import dispatch_notification

logger = logging.getLogger(__name__)
_manual_lock = threading.Lock()

AUTO_PUBLISH_PLATFORMS = {"LinkedIn", "Email"}


def _display_datetime() -> str:
    return datetime.now(timezone.utc).strftime("%b %d, %Y %H:%M UTC")


def process_due_manual_posts(session_factory) -> dict:
    """Moves due manual-channel posts to 'Ready to Publish' and notifies Slack."""
    now = datetime.now(timezone.utc)
    reminded_count = 0
    processed_ids: list[str] = []

    with _manual_lock:
        with session_factory() as db:
            scheduled_items = db.execute(
                select(ContentItem).where(
                    ContentItem.status == "Scheduled",
                    ~ContentItem.platform.in_(AUTO_PUBLISH_PLATFORMS),
                )
            ).scalars().all()

            for item in scheduled_items:
                due_at = _parse_scheduled_utc(item)
                if not due_at or due_at > now:
                    continue

                claimed = (
                    db.query(ContentItem)
                    .filter(
                        ContentItem.content_id == item.content_id,
                        ContentItem.status == "Scheduled",
                    )
                    .update({"status": "Ready to Publish"}, synchronize_session=False)
                )
                db.commit()
                if claimed == 0:
                    continue

                db.refresh(item)
                now_iso = now.isoformat()
                item.activity_history = [
                    *(item.activity_history or []),
                    {
                        "id": f"act-{uuid.uuid4().hex[:8]}",
                        "actor": "MarketFlow Scheduler",
                        "action": "Ready to publish manually",
                        "note": f"Scheduled time reached for {item.platform} — awaiting manual post.",
                        "createdAt": _display_datetime(),
                        "timestamp": now_iso,
                    },
                ]
                db.commit()
                db.refresh(item)

                snippet = (item.text or "").strip()
                if len(snippet) > 600:
                    snippet = f"{snippet[:600].rstrip()}..."
                image_hint = ""
                if item.image_url:
                    full_img = (
                        f"{config.BACKEND_PUBLIC_URL}{item.image_url}"
                        if item.image_url.startswith("/")
                        else item.image_url
                    )
                    image_hint = f"\nImage: {full_img}"

                summary = (
                    f"It's time to post \"{item.title}\" on {item.platform}.\n"
                    f"Open MarketFlow AI to copy the post, download the image, and mark it as Published."
                    + (f"\n\n{snippet}" if snippet else "")
                    + image_hint
                )

                dispatch_notification(
                    db,
                    "manual_publish_due",
                    headline=f"Ready to publish on {item.platform}: {item.title}",
                    summary=summary,
                    item=item,
                    actor="MarketFlow Scheduler",
                )
                reminded_count += 1
                processed_ids.append(item.content_id)

    return {
        "remindedCount": reminded_count,
        "processedIds": processed_ids,
    }
