from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import FRONTEND_ORIGINS
from .database import SessionLocal, get_db, init_db
from .routes.campaigns import router as campaigns_router
from .routes.content import router as content_router
from .services.seed import seed_initial_data


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    session_factory = getattr(app.state, "session_factory", SessionLocal)
    db = session_factory()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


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


app.include_router(campaigns_router)
app.include_router(content_router)
