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
