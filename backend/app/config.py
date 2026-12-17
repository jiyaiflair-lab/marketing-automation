import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://meridian:meridian_dev@127.0.0.1:5432/marketflow_ai",
)
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
MISTRAL_API_KEY = os.getenv("MISTRAL_API_KEY", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")

FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:4173,http://127.0.0.1:4173,http://192.168.1.117:4173,http://localhost:5173",
    ).split(",")
    if origin.strip()
]
GENERATION_DELAY_SECONDS = float(os.getenv("GENERATION_DELAY_SECONDS", "1.5"))
