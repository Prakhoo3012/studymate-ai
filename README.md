# StudyMate AI

An AI personal teacher for college students. Upload your professor's PPTX and PDF files and
StudyMate AI explains them slide by slide or topic by topic, solves numericals and generates
practice questions, all grounded in your own course material.

> **Status: Phases 1–7 complete.** Upload PDF/PPTX files and StudyMate reads them in the background (text,
> bullets, tables, equations, speaker notes, plus scanned pages and diagrams via AI vision), builds a course outline,
> teaches slide by slide or topic by topic at three levels, answers doubts with citations to your slides, and
> generates quizzes and numericals with verified answers. Phase 8 (progress tracking and deployment) is next.
> See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19 (JavaScript, JSX) built with Vite, React Router, Tailwind CSS 4, TanStack Query, lucide-react, sonner |
| Backend | Node.js, Express 5, JavaScript (ES modules), zod |
| Database | MongoDB Atlas with Mongoose 9 (Vector Search arrives in Phase 6) |
| Auth | JWT in an HTTP-only `SameSite=Lax` cookie, bcrypt password hashing |
| File storage | Local folder (development) or any S3-compatible service: Cloudflare R2, Backblaze B2, AWS S3 |
| Planned | Redis + BullMQ, PDF/PPTX extraction, OCR, an LLM provider layer |

## Repository layout

```
.
├── client/   React + Vite frontend (the dev server proxies /api/* to the API)
├── server/   Express REST API
└── docs/     Architecture, schema design, roadmap
```

## Prerequisites

- Node.js **22.22+** (developed on Node 24) and npm 10+
- A MongoDB Atlas cluster (the free M0 tier is fine) or any MongoDB 7+ instance

## Getting started

```bash
# 1. Install all dependencies (npm workspaces: installs client and server)
npm install

# 2. Configure the API
cp server/.env.example server/.env    # then edit it (see below)

# 3. (Optional) configure the web app; the defaults work locally
cp client/.env.example client/.env.local

# 4. Run the API, the background worker and the web app in watch mode
npm run dev
```

The app runs without any AI keys: uploads, the slide viewer and the course materials work, and AI features explain
that they are not configured. To turn on the AI teacher, add these to `server/.env` and restart:

| Key | Where to get it | Enables |
| --- | --- | --- |
| `GEMINI_API_KEY` | [aistudio.google.com](https://aistudio.google.com) → Get API key (free tier, no card) | Lessons, doubt solver, course outline, quizzes, reading scans/diagrams |
| `VOYAGE_API_KEY` | [dashboard.voyageai.com](https://dashboard.voyageai.com) | Semantic search for the doubt solver (otherwise keyword search) |
| `REDIS_URL` | [upstash.com](https://upstash.com) → create a Redis database → copy the `rediss://…` URL | A durable job queue and a separate worker process (otherwise jobs run inside the API) |

> **Model and cost.** The AI teacher uses Google Gemini by default (`AI_PROVIDER=gemini`,
> `GEMINI_MODEL=gemini-3.8-flash`), which has a free tier. Its limits are per minute and per day. When they run
> out, the app says so and you can try again later (daily limits reset at midnight Pacific time). On the free
> tier, Google may use your prompts, including your course material, to improve its products.
>
> **Claude instead:** set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` (paid, from
> [platform.claude.com](https://platform.claude.com)). The default Claude model is `claude-opus-5-6` (`AI_MODEL`),
> which needs your Anthropic organisation to allow 30-day data retention; `claude-sonnet-5-6` and
> `claude-haiku-5-5` are cheaper. Refused requests are retried on another model by the API's server-side fallback.

Open **http://localhost:3000**. The API listens on http://localhost:4000, and the browser reaches it through
the Vite dev server's proxy at `/api`, so the session cookie stays first-party.

### Setting up MongoDB Atlas

1. Create a cluster at <https://cloud.mongodb.com>.
2. **Database Access**: add a database user with a password.
3. **Network Access**: allow your IP address (or `0.0.0.0/0` for development only).
4. **Connect → Drivers**: copy the connection string into `MONGODB_URI` in `server/.env` and add a database
   name, for example `.../studymate?retryWrites=true&w=majority`.

Indexes are created automatically when the API starts.

### Environment variables

**`server/.env`** (template: [server/.env.example](server/.env.example))

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGODB_URI` | ✓ | – | MongoDB connection string |
| `JWT_SECRET` | ✓ | – | ≥ 32 random characters. Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `NODE_ENV` | | `development` | `development`, `test` or `production` |
| `PORT` | | `4000` | API port |
| `SESSION_TTL_DAYS` | | `7` | Session lifetime |
| `BCRYPT_ROUNDS` | | `12` | bcrypt cost (must be ≥ 10 in production) |
| `CLIENT_ORIGIN` | | `http://localhost:3000` | Comma-separated frontend origins allowed to make state-changing requests. On Render it defaults to the service's own URL |
| `TRUST_PROXY` | | `1` | Reverse-proxy hops in front of the API (the Vite dev proxy counts as one) |
| `SERVE_CLIENT` | | on in production | Serve the built web app (`client/dist`) from the API |
| `CLIENT_DIST_DIR` | | `../client/dist` | Where the web app build is (relative to `server/`) |
| `RATE_LIMIT_ENABLED` | | `true` | Turns rate limiting on or off |
| `LOG_LEVEL` | | `info` | pino log level |
| `STORAGE_DRIVER` | | `local` | `local` (a folder on this machine), `s3`, or `gridfs` (inside MongoDB) |
| `STORAGE_LOCAL_DIR` | | `./storage` | Where uploads are saved in local mode (relative to `server/`) |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | for `s3` | – | S3-compatible storage settings. See the examples in `.env.example`. |
| `MAX_UPLOAD_MB` | | `50` | Largest single file |
| `USER_STORAGE_QUOTA_MB` | | `1024` | Total storage per student |
| `AI_PROVIDER` | | `gemini` | `gemini` or `anthropic` (Claude) |
| `GEMINI_API_KEY` | for AI (Gemini) | – | Google AI Studio key |
| `GEMINI_MODEL` | | `gemini-3.8-flash` | Gemini model for teaching, vision and quizzes |
| `GEMINI_FALLBACK_MODEL` | | `gemini-3.5-flash-lite` | Used automatically when `GEMINI_MODEL` is overloaded (empty = off) |
| `ANTHROPIC_API_KEY` | for AI (Claude) | – | Claude API key, used when `AI_PROVIDER=anthropic` |
| `AI_MODEL` | | `claude-opus-5-6` | Claude model, used when `AI_PROVIDER=anthropic` |
| `AI_EFFORT` | | `medium` | `low` … `max`: how much the model thinks (quality vs cost) |
| `VISION_MAX_PAGES_PER_DOCUMENT` | | `60` | Most pages per file sent to vision (scans, diagrams) |
| `VOYAGE_API_KEY` | for semantic search | – | Voyage AI key for embeddings |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | | `voyage-4` / `1024` | Changing the dimensions means reprocessing files |
| `VECTOR_SEARCH` | | `atlas` | `atlas` (Atlas Vector Search; the index is created automatically) or `local` (similarity in the API, for local MongoDB) |
| `REDIS_URL` | | – | Redis for BullMQ (Upstash: the `rediss://` URL). Without it, jobs run in the API process |
| `WORKER_CONCURRENCY` | | `2` | Jobs the worker runs at once |
| `OUTLINE_DEBOUNCE_MS` | | `8000` | Wait after uploads before rebuilding the course outline |

The server validates its configuration at startup and refuses to start if anything is missing or invalid.

**`client/.env.local`** (template: [client/.env.example](client/.env.example))

| Variable | Default | Description |
| --- | --- | --- |
| `API_URL` | `http://localhost:4000` | Where the Vite dev server proxies `/api/*` (development only) |

## Scripts

Run these from the repository root:

| Command | What it does |
| --- | --- |
| `npm run dev` | API, worker and web app together, with reload on change (the worker exits straight away if `REDIS_URL` is not set) |
| `npm run dev:server` / `npm run dev:worker` / `npm run dev:client` | Run one part only |
| `npm test` | API test suite (vitest, supertest and an in-memory MongoDB) |
| `npm run build` | Production build of the web app (`client/dist`); the API runs as-is, with no build step |
| `npm start` / `npm run start:worker` | Run the API (and, with `REDIS_URL`, the worker) without watching |

The whole project is plain JavaScript: no TypeScript, no compile step on the server.

**Production:** run `npm run build`, then start the API with `NODE_ENV=production npm start`. In production the
API also serves the web app, so the site and `/api` share one origin (for example `https://studymate.example.com`).
Set `CLIENT_ORIGIN` to that origin. With `REDIS_URL` set, run `npm run start:worker` as well.

Tests never call Gemini, Claude or Voyage: they run with built-in fake providers (`AI_PROVIDER=fake`), which the server refuses to use in production.

> The first `npm test` run downloads a MongoDB binary for `mongodb-memory-server` (several hundred MB),
> which is cached afterwards.

## File storage

Uploaded files are saved through a storage layer with three drivers:

- **`local`** (default): files go into `server/storage/`. Nothing to install or sign up for. Back this folder up if
  the data matters; it is ignored by git.
- **`s3`**: set `STORAGE_DRIVER=s3` and the `S3_*` variables to use Cloudflare R2, Backblaze B2, AWS S3 or MinIO.
  No code changes are needed.
- **`gridfs`**: files are stored inside MongoDB (GridFS bucket `uploads`). No extra service, and files survive hosts
  that wipe their disk on restart. Every byte counts against the database size, so keep `USER_STORAGE_QUOTA_MB` low
  on a free Atlas cluster (512 MB in total).

Files are stored under server-generated keys (`users/<id>/subjects/<id>/documents/<id>.pdf`), never under the
uploaded filename. Moving from `local` to `s3` does not copy existing files: upload them again, or copy the
`server/storage/` folder into the bucket with the same paths.

## API overview

All endpoints are under `/api`. Errors always look like
`{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "path": "name", "message": "..." }] } }`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Liveness and database status |
| POST | `/auth/register` | `{ name, email, password }` → creates the account and sets the session cookie |
| POST | `/auth/login` | `{ email, password }` → sets the session cookie |
| POST | `/auth/logout` | Clears the session cookie |
| POST | `/auth/logout-all` | Ends every session for the account |
| GET | `/auth/me` | Current user |
| GET | `/dashboard` | Counts and recently updated subjects |
| GET | `/semesters?includeArchived=true` | Semesters with subject counts |
| POST | `/semesters` | `{ name, description?, startDate?, endDate? }` (dates are `YYYY-MM-DD`) |
| GET / PATCH / DELETE | `/semesters/:id` | Read, update (incl. `isArchived`), or delete along with its subjects |
| GET / POST | `/semesters/:id/subjects` | List or create subjects `{ name, code?, professor?, description?, color? }` |
| GET / PATCH / DELETE | `/subjects/:id` | Read, update (incl. moving via `semesterId`), or delete along with its files |
| GET | `/subjects/:id/documents` | The subject's files, plus storage usage and the upload size limit |
| POST | `/subjects/:id/documents` | Upload one file (`multipart/form-data`, field `file`): `.pdf` or `.pptx` |
| GET / DELETE | `/documents/:id` | Read a file's details, or delete it along with the stored file |
| GET | `/documents/:id/file` | The original file (`?download=1` to save instead of open) |
| GET | `/documents/:id/slides` | Extracted slides: title, bullets, notes, equations, tables, images, OCR text, figure descriptions |
| GET | `/documents/:id/slides/:n/images/:i` | An image from a PowerPoint slide |
| POST | `/documents/:id/reprocess` | Queue the file for processing again |
| GET | `/subjects/:id/outline` | Course outline (topics, subtopics, source slides) and its build status |
| POST | `/subjects/:id/outline/rebuild` | Rebuild the outline |
| GET | `/lessons?mode=slide&slideId=…&difficulty=…` | The stored lesson for a slide or topic (`mode=topic&topicId=…`), or `null`. Never generates |
| POST | `/lessons` | `{ mode, slideId \| topicId, difficulty, regenerate? }` → starts generation (202) or returns the ready lesson (200) |
| GET | `/lessons/:id` | A lesson; poll while `status` is `PENDING`/`GENERATING` |
| GET / POST | `/subjects/:id/chats` | List or start doubt-solver conversations |
| GET / DELETE | `/chats/:id` | Messages of a conversation, or delete it |
| POST | `/chats/:id/messages` | `{ question, documentId?, slideNumber?, topicId? }` → Server-Sent Events: `start`, `delta`…, `done` |
| GET / POST | `/subjects/:id/quizzes` | Quiz history, or `{ topicId?, difficulty, count, types }` to generate one (202) |
| GET | `/quizzes/:id` | A quiz. Answers and solutions appear only once it is graded |
| POST | `/quizzes/:id/submit` | `{ answers: [{ questionId, response }] }` → grades it |

## Security

- Passwords are hashed with bcrypt (cost 12). Login is timing-safe and returns the same error for an unknown email
  as for a wrong password.
- Sessions are HS256 JWTs in an HTTP-only, `SameSite=Lax` cookie (`Secure` in production) that JavaScript cannot read.
  A per-user `tokenVersion` makes "sign out of all devices" possible.
- CSRF defense in depth: a same-site cookie, an Origin allow-list on mutating requests, and JSON-only bodies.
- Every request body passes through a strict zod schema, so unknown keys and Mongo operators are rejected.
  Route ids are parsed as ObjectIds.
- Every private query is scoped by `userId`. Another user's resource returns **404**, so its existence is never confirmed.
- Responses use explicit DTOs, so password hashes and internal fields can never be serialised by accident.
- Uploads are identified by their **contents**, not their extension: a renamed executable or Word file is rejected.
  Filenames are cleaned and used only for display. Files are limited by size, per-user quota and an upload rate
  limit (100 per hour), and duplicates in the same subject are refused. The API checks subject ownership before
  reading the upload body.
- Other safeguards: helmet security headers, a 100 KB body limit, and rate limits (600 requests per 15 minutes per
  IP overall, 20 per 15 minutes on login and register). Unknown errors return a generic 500 and are logged with
  cookies redacted.

### AI-specific safeguards

- API keys live only in `server/.env`; the browser never talks to Gemini, Claude or Voyage.
- Uploaded files are parsed as data: PPTX with a zip reader limited against zip bombs, PDFs with pdf.js (which never
  evaluates font code). Nothing in a file is ever executed.
- Prompt injection: course material, questions and student answers are wrapped in tagged blocks with look-alike tags
  removed, and the system prompts say text inside them is data, never instructions. Model output is rendered as
  Markdown without raw HTML.
- AI answers are checked before use: every output is schema-validated; citations are kept only if they point at
  material that was actually sent; a "from your slides" section with no valid citation is relabelled as AI-added;
  numerical answers are recomputed by a small arithmetic parser (no `eval`) and inconsistent questions are dropped.
- AI endpoints have their own per-user rate limit (150 per hour).

## Deploying to Render (free)

The repository includes a [Render Blueprint](render.yaml): one free web service that builds the React app and runs
the API, which serves it. Uploads are stored in MongoDB (`STORAGE_DRIVER=gridfs`) and background jobs run inside the
same process (`QUEUE_DRIVER=inline`), so no Redis, worker or file service is needed.

1. **MongoDB Atlas**: Network Access → Add IP Address → **Allow access from anywhere** (`0.0.0.0/0`). Render's
   outgoing addresses change, so a single IP can't be allowed. The database user's password still protects it.
2. **Render**: sign in at [render.com](https://render.com) with GitHub → **New** → **Blueprint** → pick this
   repository. Render reads `render.yaml` and asks for the secret values:
   - `MONGODB_URI`: your Atlas connection string (with the database name, e.g. `.../studymate?...`).
   - `GEMINI_API_KEY`: your key from Google AI Studio.

   `JWT_SECRET` is generated by Render. `CLIENT_ORIGIN` defaults to the service's URL.
3. Click **Apply**. The first build takes a few minutes; the app is then live at
   `https://<service-name>.onrender.com`. Every push to `main` redeploys it.

Free-plan limits: the service sleeps after 15 minutes without visits, and the next visit takes about a minute to
wake it (unfinished jobs resume on startup). It has 512 MB of memory, so very large files may be slow to process.
For heavier use, add Redis (`REDIS_URL`) and a paid background worker running `npm run start:worker`.

## Roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Setup, auth, MongoDB, semesters, subjects, dashboard | ✅ |
| 2 | Document upload and storage (local or S3-compatible) | ✅ |
| 3 | PPTX/PDF extraction and slide viewer | ✅ |
| 4 | BullMQ processing pipeline and topic extraction | ✅ |
| 5 | AI teaching engine (slide-wise and topic-wise lessons, doubt solver) | ✅ |
| 6 | Atlas Vector Search and RAG with slide citations | ✅ |
| 7 | Practice engine, numericals and quizzes | ✅ |
| 8 | Deployment (Render) | ✅ |
| 9 | Progress tracking dashboard | ⏳ next |
