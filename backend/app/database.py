from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL


class Base(DeclarativeBase):
    """Base declarative class for SQLAlchemy ORM models."""


engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    future=True,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    expire_on_commit=False,
)


def get_db():
    """FastAPI dependency yielding a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Creates all database tables if they do not yet exist."""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE campaigns ALTER COLUMN tone TYPE TEXT"))
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS google_event_id VARCHAR(255)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS google_calendar_id VARCHAR(255)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS scheduled_timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS linkedin_post_id VARCHAR(255)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS linkedin_post_url VARCHAR(500)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS published_at VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS publish_error TEXT"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS provider VARCHAR(32) NOT NULL DEFAULT 'google'"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(120)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(120)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS default_approver_id VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS default_approver_name VARCHAR(120)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS assigned_approver_id VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS assigned_approver_name VARCHAR(120)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS assigned_approver_id VARCHAR(64)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS assigned_approver_name VARCHAR(120)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS image_url VARCHAR(500)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS image_prompt TEXT"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS email_subject VARCHAR(300)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS email_target_tags JSONB NOT NULL DEFAULT '[]'::jsonb"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS email_sent_count INTEGER NOT NULL DEFAULT 0"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE content_items ADD COLUMN IF NOT EXISTS email_failed_count INTEGER NOT NULL DEFAULT 0"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE ideation_sessions ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT ''"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE ideation_sessions ADD COLUMN IF NOT EXISTS summary_count INTEGER NOT NULL DEFAULT 0"
                )
            )
