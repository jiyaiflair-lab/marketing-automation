# MarketFlow AI

AI-powered marketing content studio with campaign briefs, multi-provider copy generation, AI & custom post visuals, approval workflows, scheduling, LinkedIn & Gmail publishing, Slack alerts via n8n, manual-channel publish reminders, and a conversational Content Ideation Bot backed by live trend APIs + Pinecone Brand RAG.

## Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router
- **Backend:** FastAPI, SQLAlchemy 2, PostgreSQL (Docker), Pillow, httpx
- **AI Copy Routing:** NVIDIA → Gemini → Mistral → OpenAI
- **Images:** Cloudflare Workers AI (`flux-1-schnell`) + custom uploads (PNG/JPEG/WebP/GIF, up to 8 MB)
- **Channels:** LinkedIn (OAuth auto-publish), Gmail (OAuth bulk email + CSV contacts + unsubscribe), Instagram & Internal Announcement (`Ready to Publish` Slack reminder + manual publish tracking)
- **Ideation Bot & Memory:** Gemini Live Search grounding, Google Trends RSS, Tavily, Serper, YouTube Data API v3, GNews, Pinecone Vector RAG (`multilingual-e5-large`), rolling chat summaries, cross-chat recall, and persistent user preferences
- **Notifications:** Real-time in-app bell notifications (PostgreSQL) + optional Slack delivery via n8n webhook

---

## Local Setup

### 1. Start PostgreSQL (Docker)

```bash
docker run -d \
  --name meridian-postgres \
  -e POSTGRES_USER=meridian \
  -e POSTGRES_PASSWORD=meridian_dev \
  -e POSTGRES_DB=marketflow_ai \
  -p 5432:5432 \
  -v meridian_pgdata:/var/lib/postgresql/data \
  postgres:16
```

Verify it's ready:
```bash
pg_isready -h 127.0.0.1 -p 5432 -U meridian -d marketflow_ai
```

### 2. Configure Environment Variables

Copy the example files and fill in the keys you need:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

#### Frontend (`.env`)
```env
VITE_API_BASE_URL=/api
```

#### Backend (`backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql+psycopg://meridian:meridian_dev@127.0.0.1:5432/marketflow_ai`) |
| `AUTH_SECRET_KEY` | Recommended | Signs JWT auth tokens and email unsubscribe tokens (change from dev default in production) |
| `FRONTEND_APP_URL` | Yes | Frontend origin used in OAuth redirects & notification links (default `http://localhost:5173`) |
| `FRONTEND_ORIGINS` | Yes | Comma-separated CORS origins |
| `BACKEND_PUBLIC_URL` | For Gmail | Base URL used for unsubscribe links & email images (default `http://localhost:8000`) |
| `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENAI_API_KEY` | At least 1 | AI copy routing order: NVIDIA → Gemini → Mistral → OpenAI. `GEMINI_API_KEY` also enables live Google Search grounding in the Ideation Bot. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | For Calendar/Gmail | Google OAuth app credentials |
| `GMAIL_REDIRECT_URI` | Optional | Defaults to `http://localhost:8000/api/gmail/callback` (reuses `GOOGLE_CLIENT_ID`/`SECRET` if `GMAIL_*` overrides are unset) |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI` | For LinkedIn | LinkedIn OAuth credentials |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_IMAGE_MODEL` | Optional | AI image generation via Cloudflare Workers AI (custom uploads work without it) |
| `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | Optional | Slack notifications via n8n webhook (`X-MarketFlow-Secret` header) |
| `TAVILY_API_KEY`, `SERPER_API_KEY`, `YOUTUBE_API_KEY`, `GNEWS_API_KEY` | Optional | Live trend/news sources for the Ideation Bot (Google Trends RSS works with no key) |
| `PINECONE_API_KEY`, `PINECONE_INDEX_NAME` | Optional | Brand RAG & cross-chat memory (only `PINECONE_API_KEY` is required; serverless index auto-creates) |

### 3. Run the Backend

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Tables and column migrations are created automatically on startup (`init_db()`). Verify health at `http://localhost:8000/api/health`.

### 4. Run the Frontend

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. On first visit, you'll be prompted to create the initial **Approver** account.

*(If you change `vite.config.js` proxy entries, restart `npm run dev` / `npm run preview`.)*

---

## Integration Setup Guides

### Google Cloud (Calendar, Gmail & YouTube)
1. Create/select a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Google Calendar API**, **Gmail API**, and **YouTube Data API v3**.
3. Configure OAuth consent screen (add your email under **Test users** while in Testing mode).
4. Create an **OAuth 2.0 Client ID (Web application)** with authorized redirect URIs:
   - `http://localhost:8000/api/google-calendar/callback`
   - `http://localhost:8000/api/gmail/callback`
5. For YouTube trends, create an **API Key** under **Credentials** (restrict it to **YouTube Data API v3**) and set `YOUTUBE_API_KEY`.

### LinkedIn OAuth
1. Create an app in the LinkedIn Developer Portal with **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect** products enabled.
2. Add redirect URI `http://localhost:8000/api/linkedin/callback`.
3. Add `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` to `backend/.env`.

### Pinecone Brand RAG
1. Create a free account at [Pinecone](https://www.pinecone.io/) and copy an API key.
2. Set `PINECONE_API_KEY` in `backend/.env` and restart the backend.
3. Open **Ideation Bot** and click **Sync DB** in the left rail — MarketFlow AI auto-creates the `marketflow-brand-rag` serverless index (using Pinecone Inference `multilingual-e5-large`) and indexes your existing campaigns and approved/published posts. Your local PostgreSQL Docker container stays untouched.

### Slack via n8n
1. Create an n8n Webhook trigger (POST) and set `N8N_WEBHOOK_URL` (and optional `N8N_WEBHOOK_SECRET`, sent as header `X-MarketFlow-Secret`).
2. Route channels with a single **If** node:
   - `{{ $json.body.targetAudience }}` equals `team` (or `{{ $json.body.notifyTeamChannel }}` is `true`) → **True**: Team channel, **False**: Approvers channel.
3. Post `{{ $json.body.message }}` in your Slack nodes.

---

## Testing & Build

Run the unit test suites (SQLite/mocked — no live Postgres required for the new feature suites):
```bash
backend/.venv/bin/pytest backend/tests/test_ai_router.py backend/tests/test_gmail_and_email.py backend/tests/test_manual_publish_and_upload.py backend/tests/test_ideation_and_rag.py
```

Run the full test suite (requires PostgreSQL running at `DATABASE_URL`):
```bash
backend/.venv/bin/pytest backend/tests
```

Build the frontend for production:
```bash
npm run build
```
