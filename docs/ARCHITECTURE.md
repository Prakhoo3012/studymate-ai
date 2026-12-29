# StudyMate AI — Architecture

This document is the source of truth for how StudyMate AI is put together. It is
updated at the end of every phase.

## 1. System overview

```
                       ┌──────────────────────────────────────────────┐
 Browser ───────────▶  │ React 19 SPA (Vite, React Router, Tailwind 4)│
  (same origin)        │  • dev: Vite serves the UI and proxies /api/*│
                       │  • prod: Express serves client/dist itself   │
                       │    (first-party cookies, no browser CORS)    │
                       └──────────────────────┬───────────────────────┘
                                              │ /api/*
                       ┌──────────────────────▼───────────────────────┐
                       │ Express 5 REST API (JavaScript, ESM)          │
                       │  routes → controllers → services → models     │
                       │  middleware: helmet, rate limit, origin check,│
                       │  JWT cookie auth, zod validation, errors      │
                       └───┬──────────────┬───────────────┬───────────┘
                           │              │               │
                 ┌─────────▼───┐  ┌───────▼──────┐  ┌─────▼────────────┐
                 │ MongoDB     │  │ Redis +      │  │ S3-compatible    │
                 │ Atlas       │  │ BullMQ       │  │ object storage   │
                 │ (+ Vector   │  │ (Phase 4)    │  │ (Phase 2)        │
                 │  Search, P6)│  └───────┬──────┘  └──────────────────┘
                 └─────────────┘          │
                                 ┌────────▼─────────────────────────────┐
                                 │ Worker process (Phase 4+)            │
                                 │ extract → topics → outline → chunk → │
                                 │ embed → store → mark course ready    │
                                 └────────┬─────────────────────────────┘
                                          │
                                 ┌────────▼────────┐
                                 │ AI provider     │  provider-independent
                                 │ (LLM, vision,   │  `ai/` service layer
                                 │  embeddings)    │  (Phase 5)
                                 └─────────────────┘
```

Key decisions:

| Decision | Choice | Why |
| --- | --- | --- |
| Frontend ↔ API | Same origin: the Vite dev server proxies `/api/*` to Express; in production Express serves the built SPA (with an `index.html` fallback for client routes) | Cookies stay first-party (`SameSite=Lax` works, no cross-site cookie issues); one origin for the browser. |
| Language | Plain JavaScript (ES modules, JSX) everywhere; no TypeScript, no Next.js | The API runs directly on Node with no build step; only the client is bundled (Vite). Runtime safety comes from zod at every boundary. |
| Auth | Stateless JWT (HS256) in an HTTP-only cookie + `tokenVersion` on the user | No token in JS-reachable storage; "sign out everywhere" by bumping `tokenVersion`. |
| CSRF | `SameSite=Lax` cookie + Origin allow-list on mutating requests + JSON-only bodies | Defense in depth without a token round trip. |
| Validation | `zod` schemas at the controller boundary, strict objects | Unknown keys rejected; Mongo operator injection impossible; every route id is parsed into an ObjectId. |
| IDs | MongoDB ObjectIds everywhere, exposed as `id` strings | Consistent, indexed, sortable by creation time. |
| Ownership | Every private document carries `userId`; every query filters by it | A resource you don't own returns 404 (no existence leak). |
| Long work | Never in HTTP handlers; BullMQ worker (Phase 4) | Keeps the API responsive; retries and progress tracking. |
| AI | `ai/` provider interface (chat, structured JSON, vision, embeddings) | Swap providers without touching business logic. |

## 2. Repository structure

```
.
├── package.json              # npm workspaces + root scripts (dev, test, build)
├── README.md
├── docs/ARCHITECTURE.md      # this file
├── server/                   # Express API (JavaScript, ESM; runs directly on Node)
│   ├── .env.example
│   ├── src/
│   │   ├── config/           # env validation, db connection, logger
│   │   ├── models/           # Mongoose models
│   │   ├── controllers/      # HTTP layer: parse input, call service, send DTO
│   │   ├── routes/           # Express routers
│   │   ├── middleware/       # auth, rate limit, origin check, errors
│   │   ├── services/         # business logic + DB operations
│   │   │   └── storage/      # StorageDriver interface: local folder or S3-compatible
│   │   ├── validators/       # zod request schemas
│   │   ├── utils/            # AppError, jwt, cookies, ObjectId helpers, DTOs
│   │   ├── ai/               # Phase 5: provider-independent AI layer
│   │   ├── queues/           # Phase 4: BullMQ queue definitions
│   │   ├── workers/          # Phase 4: document processing worker
│   │   ├── app.js            # Express app factory (no listen; testable); serves client/dist in production
│   │   └── server.js         # bootstrap: connect DB, listen, graceful shutdown
│   └── tests/                # vitest + supertest + mongodb-memory-server
└── client/                   # React SPA (JavaScript/JSX, Vite, Tailwind 4)
    ├── .env.example
    ├── index.html            # Vite entry
    ├── vite.config.js        # React + Tailwind plugins, `@` alias, /api dev proxy
    └── src/
        ├── main.jsx          # mounts providers + router
        ├── App.jsx           # route table (study pages load lazily)
        ├── layouts/          # AuthLayout, AppLayout (auth guard + app shell)
        ├── pages/            # one component per route
        ├── components/       # ui/, layout/, documents/, learn/, semesters/, subjects/
        ├── hooks/            # TanStack Query hooks per resource
        ├── lib/              # api client, validation, formatting
        ├── providers/        # Query, theme, toasts
        └── styles/           # globals.css (theme tokens)
```

## 3. Dependencies

### Server
| Package | Purpose |
| --- | --- |
| express 5 | HTTP framework (native async error propagation) |
| mongoose 9 | ODM for MongoDB Atlas |
| zod 4 | Env + request validation |
| jsonwebtoken | Session JWTs |
| bcryptjs | bcrypt password hashing (pure JS — no native build) |
| cookie-parser | Read the session cookie |
| helmet | Security headers |
| cors | Only used if the API is called directly from an allowed origin |
| express-rate-limit | Global + auth-specific rate limits |
| pino, pino-http | Structured logging |
| dotenv | Load `server/.env` |
| *dev:* vitest, supertest, mongodb-memory-server, pino-pretty | Tests and readable dev logs (dev reload uses `node --watch`) |

| multer | Multipart upload parsing (memory, size-bounded) — Phase 2 |
| @aws-sdk/client-s3 | S3-compatible storage driver — Phase 2 |
| content-disposition | Safe `Content-Disposition` headers for non-ASCII filenames — Phase 2 |

Later phases add: `bullmq`, `ioredis`, `pdfjs-dist`, a PPTX parser, `tesseract.js`, an LLM SDK.

### Client
| Package | Purpose |
| --- | --- |
| react 19, react-dom | UI |
| vite, @vitejs/plugin-react | Dev server (with the /api proxy) and production bundler |
| react-router | Client-side routing |
| tailwindcss 4, @tailwindcss/vite | Styling (CSS-first theme tokens) |
| @fontsource-variable/inter, plus-jakarta-sans | Self-hosted fonts |
| @tanstack/react-query | Server state, caching, loading/error states |
| lucide-react | Icons |
| sonner | Toast notifications |
| *(own)* ThemeProvider + `public/theme-init.js` | Light/dark theme without flash (light by default) |
| zod | Client-side form validation |
| clsx | Class composition |

## 4. MongoDB schema design

All private collections carry `userId` (indexed) and `timestamps` (`createdAt`, `updatedAt`).
**Implemented:** every model except LearningProgress (Phase 8). Models live in `server/src/models/`.

| Model | Key fields | Indexes / rules | Phase |
| --- | --- | --- | --- |
| **User** | name, email, passwordHash (`select:false`), role, tokenVersion (`select:false`), preferences.difficulty, lastLoginAt | `email` unique | 1 ✅ |
| **Semester** | userId, name, description, startDate, endDate, isArchived | `{userId, name}` unique, case-insensitive; endDate ≥ startDate | 1 ✅ |
| **Subject** | userId, semesterId, name, code, professor, description, color, outlineStatus (`none`/`pending`/`building`/`ready`/`failed`), outlineError, outlineRequestedAt, outlineUpdatedAt | `{semesterId, name}` unique case-insensitive | 1 ✅ / 4 ✅ |
| **Document** | userId, subjectId, originalName, kind, mimeType, sizeBytes, sha256, storageKey, status (`UPLOADED`→`QUEUED`→`PROCESSING`→`COMPLETED`/`FAILED`), stage, progress, warnings[], processingError, pageCount, processingStartedAt, processedAt | `{subjectId, sha256}` unique; `storageKey` unique | 2 ✅ |
| **Slide** | userId, subjectId, documentId, slideNumber, title, text, bullets[{text, level}], notes, formulas[], tables[] (Markdown), images[{storageKey, contentType, sizeBytes}], hasImages, ocrText, visualDescription, hasDiagram | `{documentId, slideNumber}` unique | 3 ✅ |
| **Topic** | userId, subjectId, order, title, summary, difficulty, prerequisites[] (concept names), sources[{documentId, slideNumber}] | `{subjectId, order}` | 4 ✅ |
| **Subtopic** | userId, subjectId, topicId, order, title, summary, sources[] | `{topicId, order}` | 4 ✅ |
| **Lesson** | userId, subjectId, mode, slideId?, topicId?, difficulty, status (`PENDING`/`GENERATING`/`READY`/`FAILED`), error, title, summary, sections[{kind `professor`/`supplementary`, type, heading, body, sources[]}], keyTerms[], followUpQuestions[], model, promptVersion | unique `{userId, mode, slideId, topicId, difficulty}` | 5 ✅ |
| **LessonSource** | lessonId, userId, subjectId, documentId, slideNumber, excerpt | `{lessonId}`, `{documentId}` | 5 ✅ |
| **ContentChunk** | userId, subjectId, documentId, slideNumbers[], chunkIndex, text, embedding[] (`select:false`), embeddingModel | Atlas Vector Search index `content_chunk_embedding` (cosine, filters userId/subjectId/documentId); `{documentId, chunkIndex}` unique | 6 ✅ |
| **ChatSession** | userId, subjectId, title, lastMessageAt | `{userId, subjectId, lastMessageAt}` | 5 ✅ |
| **ChatMessage** | sessionId, userId, subjectId, role, content, citations[{key, documentId, documentName, slideNumber}], context{documentId, slideNumber, topicId}, status | `{sessionId, createdAt}` | 5 ✅ |
| **Question** | userId, subjectId, topicId?, type (`mcq`/`true_false`/`short_answer`/`numerical`), difficulty, stem, options[], correctOptionIndex, correctBoolean, modelAnswer, numeric{answer, unit, tolerance, expression, verified}, explanation, sources[] | `{subjectId, topicId, difficulty}` | 7 ✅ |
| **QuizAttempt** | userId, subjectId, topicId?, difficulty, requestedCount, questionTypes[], status (`generating`/`ready`/`grading`/`graded`/`failed`), error, questionIds[], score, maxScore, submittedAt | `{userId, subjectId, createdAt}` | 7 ✅ |
| **StudentAnswer** | attemptId, userId, questionId, response, isCorrect, score (0, 0.5, 1), feedback | `{attemptId, questionId}` unique | 7 ✅ |
| **LearningProgress** | userId, subjectId, topicId, status, mastery 0–1, lessonsCompleted, quizStats, lastStudiedAt | `{userId, topicId}` unique | 8 |

Deletion cascades, always scoped by `userId`:
- Deleting a document removes its slides, slide images, chunks, slide lessons and lesson sources, then rebuilds the
  outline.
- Deleting a subject or semester also removes topics, lessons, chats, questions, quizzes and answers.
- Records are deleted before files, so a failure leaves an invisible, logged orphan file rather than a broken record.

## 5. API

The full endpoint list, including Phases 3–7, is in the README (API overview).

All responses are JSON. Errors: `{ "error": { "code": "...", "message": "...", "details"?: [...] } }`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | – | Liveness + DB state |
| POST | `/api/auth/register` | – | Create account, set session cookie |
| POST | `/api/auth/login` | – | Sign in, set session cookie |
| POST | `/api/auth/logout` | – | Clear session cookie |
| POST | `/api/auth/logout-all` | ✓ | Invalidate every session for the user |
| GET | `/api/auth/me` | ✓ | Current user |
| GET | `/api/dashboard` | ✓ | Counts + recently updated subjects |
| GET | `/api/semesters?includeArchived=true` | ✓ | Semesters with subject counts |
| POST | `/api/semesters` | ✓ | Create semester |
| GET/PATCH/DELETE | `/api/semesters/:id` | ✓ | Read / update / delete (cascades subjects) |
| GET/POST | `/api/semesters/:semesterId/subjects` | ✓ | List / create subjects in a semester |
| GET/PATCH/DELETE | `/api/subjects/:id` | ✓ | Read / update (incl. move semester) / delete (cascades documents) |
| GET/POST | `/api/subjects/:id/documents` | ✓ | List (with usage + limits) / upload one `.pdf` or `.pptx` |
| GET/DELETE | `/api/documents/:id` | ✓ | Document details / delete (record + stored file) |
| GET | `/api/documents/:id/file` | ✓ | Stream the original (`?download=1` for attachment) |

## 6. Sprint 1 (Phase 1) task breakdown

1. Monorepo scaffolding: npm workspaces, TypeScript configs, root scripts.
2. Server config: zod-validated env, pino logger, Mongo connection with graceful shutdown.
3. Express app: helmet, JSON limit, cookie parser, rate limits, origin check, 404 + error handler.
4. Models: User, Semester, Subject with indexes and validation.
5. Auth: register / login / logout / logout-all / me; bcrypt; JWT cookie; timing-safe login.
6. Semester CRUD with ownership, case-insensitive uniqueness, date validation, cascade delete.
7. Subject CRUD with ownership, move-between-semesters check.
8. Dashboard summary endpoint.
9. Automated API tests (auth, ownership, validation, cascade).
10. Next.js app: theme tokens (light blue/white + dark), providers, API client, query hooks.
11. Pages: landing, register, login, dashboard, semester, subject workspace, 404.
12. Reusable UI: Button, Input, Textarea, Field, Card, Modal, ConfirmDialog, Spinner, EmptyState, ErrorState.
13. README + `.env.example` files; end-to-end smoke test through the Next.js proxy.

> Phases 1–7 were first built with TypeScript and Next.js. The project was then converted to plain JavaScript
> with a React + Vite client and React Router, keeping every feature; the list above records the original plan.

## 7. Phase 2: document upload and storage

```
Browser ── XHR multipart (progress) ──▶ /api (Vite proxy in development, same server in production)
   ──▶ Express: requireAuth → uploadLimiter (100/h per user) → assert subject ownership
   ──▶ multer (memory, ≤ MAX_UPLOAD_MB, 1 file, extension pre-check)
   ──▶ validate contents (magic bytes) → sha256 → duplicate check → quota check
   ──▶ StorageDriver.put(server-generated key) → Document { status: UPLOADED }
```

- **Content sniffing:** PDF = `%PDF-` in the first 1 KB; PPTX = ZIP whose entries include
  `[Content_Types].xml` and `ppt/presentation.xml`. Legacy `.ppt` (OLE) is refused with instructions to save as
  `.pptx`/PDF, because Phase 3 cannot extract it reliably without LibreOffice.
- **Ownership before body:** the subject is checked before multer reads the upload, so files aimed at someone
  else's subject are never buffered.
- **Consistency:** the file is written first, then the record. If the record fails, the file is removed. The local
  driver writes to a temporary file and renames it, so a crash never leaves a partial file under a real key.
- **Upload size:** the Vite dev proxy streams request bodies without a size cap, so the API's own
  `MAX_UPLOAD_MB` check (and its 413 message) is the only limit.
- **Status:** a new document is `UPLOADED`, then immediately `QUEUED` for the pipeline described in section 8.
- **Known limits:** quota checks are not atomic (two simultaneous uploads can overshoot slightly); rate limits are
  per process (switch to a Redis store with BullMQ in Phase 4).

## 8. Phases 3–7: processing, teaching, retrieval and practice

### Background jobs (Phase 4)

```
API ──enqueue──▶ queue driver ──▶ handler (server/src/jobs/registry.js)
                 ├─ bullmq  (REDIS_URL set): Redis/Upstash queue "studymate", worker = npm run dev:worker / start:worker
                 └─ inline  (no Redis): runs in the API process; interrupted work is re-queued on startup
```

Jobs: `process-document`, `build-outline`, `generate-lesson`, `generate-quiz`, `grade-quiz`.
- **Retries:** 3 attempts with exponential backoff. Handlers distinguish permanent failures (unreadable file, AI
  refusal, missing configuration), which fail immediately with a clear message, from transient ones, which are
  retried. The record is marked `FAILED` only on the last attempt.
- **Upstash free tier:** to keep Redis traffic low, the worker blocks for 60 s when idle (`drainDelay`) and checks
  for stalled jobs every 2 minutes.
- **HTTP never waits on AI work:** lessons, quizzes and short-answer grading are queued (202) and the client polls.
  The doubt solver is the exception, because it streams.

### Document pipeline (Phases 3–4, 6)

`QUEUED → PROCESSING [extracting → analyzing_visuals → indexing] → COMPLETED / FAILED`, with progress and warnings.

1. **Extract.**
   - **PPTX:** unzipped with fflate (per-entry and total size limits against zip bombs) and read with
     fast-xml-parser. Slide order comes from `presentation.xml`; reading order comes from shape position. The
     extractor takes the title placeholder, bullet levels, tables (as Markdown), OMML equations, SmartArt text,
     speaker notes and pictures (PNG/JPEG/GIF/WebP are stored; EMF/WMF are skipped with a warning).
   - **PDF:** pdf.js gives text lines, with the title taken from the largest text near the top. The image operator
     list shows which pages contain pictures. Password-protected or corrupt files fail with a friendly message.
2. **Vision (OCR and diagrams).**
   - Which pages: those with pictures, or with almost no text (scans).
   - PDFs: these pages are cut out with pdf-lib and sent to the AI model as PDF documents, 5 pages per call.
   - PPTX: the slide images are sent along with the slide's text.
   - The AI model transcribes text and describes figures. This replaces a separate OCR engine (Tesseract): it handles
     handwriting, equations and diagrams better.
   - Capped at `VISION_MAX_PAGES_PER_DOCUMENT`. A failure is a warning, not a failed file.
3. **Chunk and embed.**
   - Each slide is one chunk: long slides are split with overlap, and runs of tiny slides are merged.
   - Chunks are embedded with Voyage (`input_type: document`) and stored in `ContentChunk`.
   - Without a Voyage key the chunks are still stored, and search falls back to keyword (BM25-style) ranking.
4. **Outline.**
   - After each completed file the subject's outline rebuild is debounced (`OUTLINE_DEBOUNCE_MS`).
   - The AI model groups every slide of every completed file (keys such as `D2-S7`) into ordered topics and subtopics.
   - Topics whose titles are unchanged keep their ids, so lessons already generated survive a rebuild.

### Retrieval (Phase 6)

`searchSubject` embeds the question (`input_type: query`) and runs `$vectorSearch`, filtered by `userId` and
`subjectId`.
- The index is created automatically at startup when `VECTOR_SEARCH=atlas`.
- If the index is missing or still building, the API falls back to cosine similarity computed in the API.
- Context for an answer = the slide the student is viewing, its neighbouring slides, and the top retrieved chunks.
  These are numbered `S1…Sn` inside `<course_material>`.
- Citations in the answer are mapped back to documents and slides. Unknown keys are dropped.

### Teaching engine (Phase 5)

- **Lessons:**
  - Lesson output is structured (zod schema → JSON). Every section is `professor` (must cite material) or
    `supplementary` (added by the AI); the UI labels them differently.
  - Slide lessons see the slide, its neighbours and related material, plus the page image when it has a diagram.
  - Topic lessons see the topic's slides across documents and follow the order: overview, prerequisites,
    explanation, derivations, worked examples, practice, summary.
  - Three difficulty levels; one stored lesson per target and level.
- **Doubt solver:** streamed over Server-Sent Events (`start`, `delta`, `done`), through the Vite proxy
  (or directly from Express in production) unbuffered. Stopping the answer aborts the AI request; the partial answer is saved.
- **AI providers** (`server/src/ai/`): one interface (`generateStructured`, `streamText`), chosen by `AI_PROVIDER`.
  - **Gemini (default)** — `@google/genai`, `gemini-3.8-flash`, thinking level from `AI_EFFORT`. Structured
    output sends the zod schema as JSON Schema (`responseJsonSchema`) and re-validates the reply with zod, asking
    once more if it does not match. Quota errors (HTTP 429) become `AIRateLimitError`, shown to the student as a
    clear "free limit reached" message and not retried by the job queue. When the model is overloaded (503
    "high demand"), the call is retried once on `GEMINI_FALLBACK_MODEL`; chat switches only before any text was shown. Safety blocks become `AIRefusalError`.
  - **Claude** (`AI_PROVIDER=anthropic`):
    - Settings: `claude-opus-5-6` by default, adaptive thinking, effort `AI_EFFORT`, and a cached system prompt.
    - Streaming is used for structured output too, so long outlines and topic lessons never hit HTTP timeouts.
    - The server-side refusal fallback (`fallbacks: "default"`) is on.
    - Refusals, `max_tokens` and `schema_enforcement_failed` are handled explicitly.

### Practice (Phase 7)

- **Generation:** the AI writes questions from the topic's slides, or an even sample across the subject, avoiding
  recent stems.
- **Validation before saving:**
  - MCQs need distinct options and a valid answer index.
  - Every numerical carries an arithmetic `numericExpression`, which `utils/mathEval.js` evaluates. This is a
    recursive-descent parser with a fixed whitelist of functions and no `eval`.
  - If the result disagrees with the stated answer, the question is dropped. If they agree, it is shown as
    "verified".
- **Grading:**
  - MCQ, true/false and numerical (within tolerance, with units and scientific notation accepted) are graded
    deterministically.
  - Short answers are graded by the AI in the background (0 / 0.5 / 1 with feedback). If grading fails, a keyword
    overlap fallback is used.
  - Answers and solutions are revealed only after grading.

### Known limits

- PPTX slides are shown as extracted content (text, tables, images), not pixel-perfect renders: that needs
  LibreOffice, which this project does not depend on. PDFs are rendered exactly with pdf.js in the browser.
- The S3 storage driver is implemented but has not yet been tested against a real bucket.
- Inline mode (no Redis) suits one API process only.
