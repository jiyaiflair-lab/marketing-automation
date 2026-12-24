import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://meridian:meridian_dev@127.0.0.1:5432/marketflow_ai",
)

NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
MISTRAL_API_KEY = os.getenv("MISTRAL_API_KEY", "").strip()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()

NVIDIA_MODEL = os.getenv("NVIDIA_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview").strip()
MISTRAL_MODEL = os.getenv("MISTRAL_MODEL", "mistral-small-latest").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS", "45"))

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
BACKEND_PUBLIC_URL = os.getenv(
    "BACKEND_PUBLIC_URL",
    "http://localhost:8000",
).strip().rstrip("/")
FRONTEND_APP_URL = os.getenv("FRONTEND_APP_URL", "http://localhost:5173").strip().rstrip("/")

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
GOOGLE_REDIRECT_URI = os.getenv(
    "GOOGLE_REDIRECT_URI",
    f"{BACKEND_PUBLIC_URL}/api/google-calendar/callback",
).strip()

LINKEDIN_CLIENT_ID = os.getenv("LINKEDIN_CLIENT_ID", "").strip()
LINKEDIN_CLIENT_SECRET = os.getenv("LINKEDIN_CLIENT_SECRET", "").strip()
LINKEDIN_REDIRECT_URI = os.getenv(
    "LINKEDIN_REDIRECT_URI",
    f"{BACKEND_PUBLIC_URL}/api/linkedin/callback",
).strip()
LINKEDIN_SCHEDULER_ENABLED = os.getenv("LINKEDIN_SCHEDULER_ENABLED", "true").strip().lower() not in (
    "0",
    "false",
    "no",
)
LINKEDIN_SCHEDULER_INTERVAL_SECONDS = max(
    5, int(os.getenv("LINKEDIN_SCHEDULER_INTERVAL_SECONDS", "30"))
)
LINKEDIN_EXPIRY_WARNING_DAYS = max(
    1, int(os.getenv("LINKEDIN_EXPIRY_WARNING_DAYS", "7"))
)

# Gmail OAuth 2.0 (Marketing / Sales Email Channel)
# Falls back to GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET so you can reuse your Google Cloud app.
GMAIL_CLIENT_ID = (
    os.getenv("GMAIL_CLIENT_ID", "").strip() or GOOGLE_CLIENT_ID
)
GMAIL_CLIENT_SECRET = (
    os.getenv("GMAIL_CLIENT_SECRET", "").strip() or GOOGLE_CLIENT_SECRET
)
GMAIL_REDIRECT_URI = os.getenv(
    "GMAIL_REDIRECT_URI",
    f"{BACKEND_PUBLIC_URL}/api/gmail/callback",
).strip()
GMAIL_SENDER_NAME = os.getenv("GMAIL_SENDER_NAME", "").strip()
GMAIL_SCHEDULER_ENABLED = os.getenv("GMAIL_SCHEDULER_ENABLED", "true").strip().lower() not in (
    "0",
    "false",
    "no",
)
GMAIL_SCHEDULER_INTERVAL_SECONDS = max(
    10, int(os.getenv("GMAIL_SCHEDULER_INTERVAL_SECONDS", "30"))
)
GMAIL_SEND_DELAY_SECONDS = max(
    0.0, float(os.getenv("GMAIL_SEND_DELAY_SECONDS", "0.25"))
)

# Content Ideation Bot — Live Trend & Search APIs (all optional; Gemini Search Grounding + Google Trends RSS work with zero new keys)
TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "").strip()
SERPER_API_KEY = os.getenv("SERPER_API_KEY", "").strip()
GNEWS_API_KEY = os.getenv("GNEWS_API_KEY", "").strip()
YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY", "").strip()
IDEATION_MAX_SOURCES = max(3, min(20, int(os.getenv("IDEATION_MAX_SOURCES", "8"))))
IDEATION_TREND_TIMEOUT_SECONDS = max(
    2.0, float(os.getenv("IDEATION_TREND_TIMEOUT_SECONDS", "8.0"))
)

# Pinecone Vector RAG (Internal Brand Knowledge, Campaigns & Past Posts)
PINECONE_API_KEY = os.getenv("PINECONE_API_KEY", "").strip()
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "marketflow-brand-rag").strip()
PINECONE_INDEX_HOST = os.getenv("PINECONE_INDEX_HOST", "").strip().rstrip("/")
PINECONE_EMBED_MODEL = os.getenv("PINECONE_EMBED_MODEL", "multilingual-e5-large").strip()
PINECONE_CLOUD = os.getenv("PINECONE_CLOUD", "aws").strip()
PINECONE_REGION = os.getenv("PINECONE_REGION", "us-east-1").strip()
PINECONE_NAMESPACE = os.getenv("PINECONE_NAMESPACE", "brand").strip()
RAG_TOP_K = max(1, min(15, int(os.getenv("RAG_TOP_K", "5"))))

_DEFAULT_AUTH_SECRET = "marketflow-dev-secret-change-in-production"
AUTH_SECRET_KEY = os.getenv("AUTH_SECRET_KEY", _DEFAULT_AUTH_SECRET).strip()
if APP_ENV == "production" and (not AUTH_SECRET_KEY or AUTH_SECRET_KEY == _DEFAULT_AUTH_SECRET):
    raise RuntimeError(
        "AUTH_SECRET_KEY must be set to a strong random value when APP_ENV=production. "
        "Generate one with: python3 -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )
AUTH_TOKEN_EXPIRE_HOURS = max(1, int(os.getenv("AUTH_TOKEN_EXPIRE_HOURS", "168")))

# Cloudflare Workers AI (Text-to-Image)
CLOUDFLARE_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
CLOUDFLARE_API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
CLOUDFLARE_IMAGE_MODEL = os.getenv(
    "CLOUDFLARE_IMAGE_MODEL",
    "@cf/black-forest-labs/flux-1-schnell",
).strip()
CLOUDFLARE_WORKER_URL = os.getenv("CLOUDFLARE_WORKER_URL", "").strip()
IMAGE_TIMEOUT_SECONDS = float(os.getenv("IMAGE_TIMEOUT_SECONDS", "60"))
MEDIA_DIR = BASE_DIR / "media" / "generated"

# Optional default n8n Webhook defaults (can also be configured in Settings -> Notifications)
N8N_WEBHOOK_URL = os.getenv("N8N_WEBHOOK_URL", "").strip()
N8N_WEBHOOK_SECRET = os.getenv("N8N_WEBHOOK_SECRET", "").strip()
NOTIFICATION_TIMEOUT_SECONDS = max(
    1.0, float(os.getenv("NOTIFICATION_TIMEOUT_SECONDS", "5.0"))
)

FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:4173,http://localhost:4174,http://127.0.0.1:4173,http://192.168.1.117:4173,http://192.168.1.117:4174,http://localhost:5173",
    ).split(",")
    if origin.strip()
]
GENERATION_DELAY_SECONDS = float(os.getenv("GENERATION_DELAY_SECONDS", "1.5"))
