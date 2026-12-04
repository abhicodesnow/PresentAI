# PresentAI

PresentAI turns a topic into a presentation. Describe what the talk is about and a large language model writes the deck: a title slide, bullet lists, side-by-side comparisons, a quote and a closing call to action. Read it as a page, present it full screen, or share it with a link.

It is a pnpm monorepo with a Next.js frontend (`apps/web`) and an Express API (`apps/backend`) backed by PostgreSQL.

---

## Features

- **Decks from a topic.** The model writes 5 slides by default (the API accepts 3 to 15), choosing among five slide layouts. Its reply is validated and repaired before anything is saved, and unusable replies are retried.
- **Present mode.** Full-screen slides with keyboard (← → Space Esc), swipe and click navigation. Slides keep their proportions on any screen, and crowded slides shrink their text to fit.
- **Accounts or guest mode.** Signed-in users (Clerk) get a deck history in the sidebar and can delete their decks. Guests can generate and delete decks too; the browser keeps their list, and signing in or signing up moves their decks into the account.
- **Private until shared.** A new deck is visible only to its owner. Turning on link sharing in the Share dialog lets anyone with the link view it, with share buttons for X, LinkedIn, WhatsApp and email.
- **Your choice of model.** Groq (Llama 3.3 70B, recommended), NVIDIA NIM, a local model through Ollama, or an offline mock provider for development.

## Tech stack

| Part | Built with |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, Clerk, axios, lucide-react, react-share |
| Backend | Node.js, Express 4, TypeScript, Drizzle ORM, PostgreSQL, Zod, Clerk (`@clerk/clerk-sdk-node`), express-rate-limit |
| AI | `groq-sdk` for Groq; the OpenAI SDK for OpenAI-compatible APIs (NVIDIA NIM, Ollama) |
| Tooling | pnpm workspaces, tsx, Node's built-in test runner, ESLint, Docker Compose |

## Project structure

```
apps/
  backend/                      Express API (@presentai/backend)
    src/index.ts                server setup and startup checks
    src/routes/                 /api/generate, /api/decks, /api/slides
    src/services/generation.ts  generation jobs
    src/services/ai/            AI providers, prompt, reply parser, slide layouts
    src/http/                   auth, guest tokens, error handling, rate limits, validation
    src/db/                     Drizzle schema, connection, deck ownership
  web/                          Next.js app
    src/app/                    pages: home, generate/[jobId], deck/[deckId], preview/[deckId], sign-in, sign-up
    src/components/             sidebar shell, share dialog, slide renderer
    src/lib/                    API client, deck and slide types, guest mode, history refresh
  bg-workers/, frontend/        empty placeholders
packages/
  present-types/                shared Zod schemas (not used by the apps yet)
  present-ui/                   empty placeholder
docker-compose.yml              PostgreSQL for local development (and Redis, not used yet)
.github/workflows/ci.yml        CI: lint, tests and build
```

---

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 22.13 or newer (pnpm 11 requires it)
- [pnpm](https://pnpm.io/installation) (the repo pins pnpm 11; `corepack enable` installs the right version)
- [Docker](https://docs.docker.com/get-docker/) for the local database, or a PostgreSQL server of your own
- A [Clerk](https://clerk.com) application, for sign-in
- An AI provider: a [Groq API key](https://console.groq.com/keys), an [NVIDIA API key](https://build.nvidia.com), or [Ollama](https://ollama.com) running locally. Without one you can still try the app with the mock provider, which writes placeholder text.

### 1. Install

```bash
git clone https://github.com/abhicodesnow/PresentAI.git
cd PresentAI
pnpm install
```

### 2. Configure

Create `apps/backend/.env`:

```env
# Clerk dashboard > API keys. The backend needs both keys.
CLERK_SECRET_KEY=sk_test_...
CLERK_PUBLISHABLE_KEY=pk_test_...

# groq, nvidia, ollama or mock
AI_PROVIDER=groq
GROQ_API_KEY=gsk_...
```

Create `apps/web/.env.local`:

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

The defaults cover the rest for local development. Every variable is listed under [Configuration](#configuration).

To run a local model instead, install Ollama, run `ollama pull llama3.1`, and set `AI_PROVIDER=ollama`.

### 3. Create the database

```bash
docker compose up -d postgres
pnpm db:push
```

`pnpm db:push` creates the tables from the Drizzle schema (`apps/backend/src/db/schema.ts`). Run it again whenever the schema changes. The default `DATABASE_URL` matches the Compose database.

### 4. Run

```bash
pnpm dev
```

This starts both apps with hot reload:

- Web app: http://localhost:3000
- API: http://localhost:4000 (health check at http://localhost:4000/health)

The API checks its configuration when it starts. If a Clerk key is missing, `AI_PROVIDER` is misspelled or the provider's API key is not set, it exits with a message naming the problem.

---

## Configuration

### Backend (`apps/backend/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `CLERK_SECRET_KEY` | required | Clerk secret key. |
| `CLERK_PUBLISHABLE_KEY` | required | Clerk publishable key, the same value as the web app's `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. The Clerk middleware needs it on every request, guests' included. |
| `AI_PROVIDER` | `mock` outside production | `groq`, `nvidia`, `ollama` or `mock`. Required when `NODE_ENV=production`. |
| `GROQ_API_KEY` | | Required with `AI_PROVIDER=groq`. |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Groq model. |
| `NVIDIA_API_KEY` | | Required with `AI_PROVIDER=nvidia`. |
| `NVIDIA_TEXT_MODEL` | `meta/llama-3.1-70b-instruct` | NVIDIA NIM model. |
| `OLLAMA_BASE_URL` | `http://localhost:11434/v1` | Ollama's OpenAI-compatible endpoint. |
| `OLLAMA_TEXT_MODEL` | `llama3.1` | Ollama model; pull it first. |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/presentai` | PostgreSQL connection string. |
| `PORT` | `4000` | Port the API listens on. |
| `NODE_ENV` | | Set to `production` in production. |
| `AI_REQUEST_TIMEOUT_MS` | `90000` | Timeout for one request to the AI provider. The SDK retries timeouts, rate limits (429) and server errors twice. |
| `GENERATION_TIMEOUT_MS` | `180000` | Deadline for a whole generation, retries included. |
| `AI_MAX_ATTEMPTS` | `3` | How many times the model is asked when its reply is unusable. |
| `GENERATE_RATE_LIMIT_GUEST_PER_HOUR` | `5` | Decks a guest can generate per hour, per IP address. |
| `GENERATE_RATE_LIMIT_USER_PER_HOUR` | `30` | Decks a signed-in user can generate per hour. |
| `API_RATE_LIMIT_PER_15_MIN` | `1000` | Requests to `/api` per IP address per 15 minutes. |
| `TRUST_PROXY` | `1` | Express `trust proxy`: the number of reverse proxies in front of the API. Use `0` when clients connect directly; otherwise anyone can fake their IP address and get around the rate limits. |

Numeric settings must be whole numbers; an invalid value stops the server at startup.

### Web app (`apps/web/.env.local`)

| Variable | Default | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | required | Clerk publishable key. |
| `CLERK_SECRET_KEY` | required | Clerk secret key, used by the Next.js middleware. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api` | The API's `/api` URL. |

`NEXT_PUBLIC_` variables are built into the browser bundle: rebuild the web app after changing them.

---

## Scripts

From the repository root:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the web app and the API with hot reload. |
| `pnpm build` | Builds both apps (`tsc` for the API, `next build` for the web app). |
| `pnpm test` | Runs both apps' unit tests. |
| `pnpm lint` | Lints both apps with ESLint. The API's rules include checks for unhandled promises. |
| `pnpm db:push` | Creates or updates the database tables from the Drizzle schema. |

To run one app's script, use `--filter`: for example `pnpm --filter @presentai/backend dev` or `pnpm --filter web build`. The API also has `db:generate` and `db:studio` (Drizzle Kit).

---

## How generation works

1. `POST /api/generate` creates the deck (status `generating`) and a generation job, then answers `202` with their ids right away.
2. In the background, the API asks the AI provider for the deck as JSON. The reply is parsed and checked against the slide layouts, and common slips are repaired (JSON wrapped in prose, renamed fields, a wrong slide count). An unusable reply is retried up to `AI_MAX_ATTEMPTS` times, all within `GENERATION_TIMEOUT_MS`.
3. The slides are saved in a single transaction and the deck becomes `ready`. If generation fails, the job and the deck become `failed`, with a message for the user.
4. The web app checks `GET /api/generate/:jobId/status` every 2 seconds and opens the deck when it is ready. It gives up after about 30 seconds without reaching the server, or after 10 minutes.

Jobs run inside the API process, so a restart interrupts the generations in progress. Once a job is past its deadline it is marked failed (at startup, every 5 minutes, and whenever its status is checked), so nobody waits forever; generating again starts a new job.

## Slide layouts

| `layoutId` | Slots |
| --- | --- |
| `title-hero` | `title`, optional `subtitle` |
| `bullet-list` | `title`, `bullets` (1 to 8 items) |
| `two-column` | `title`, `left` and `right` (lists), optional `leftHeading` and `rightHeading` |
| `quote-full` | `quote`, optional `attribution` |
| `closing-cta` | `title`, optional `body` and `cta` |

The layouts are defined in `apps/backend/src/services/ai/layouts.ts`, which drives both the prompt and the validation, and drawn by `apps/web/src/components/SlideContent.tsx`. A slide that does not match its layout, for example from an older deck or edited through the API, is shown with a generic layout, so no content is lost. To add a layout, update those two files and `apps/web/src/lib/slides.ts`.

---

## API

All routes but `/health` are under `/api`. Requests and responses are JSON, and errors look like `{ "error": ... }`. Signed-in requests send the Clerk session token as `Authorization: Bearer <token>`. Guests send their guest token as `X-Guest-Token` (see [Guest mode](#guest-mode-and-rate-limits)).

A deck's owner is the signed-in user who created it or, for a guest's deck, whoever holds the guest token it was created with.

New decks are private: only their owner can open them until the owner sets `shared` to `true`. Decks created before this setting existed are shared, so their links keep working.

| Route | Auth | Description |
| --- | --- | --- |
| `POST /api/generate` | optional | Start generating a deck. Body: `topic` (3 to 500 characters), `slideCount` (3 to 15, default 5), `tone` (`professional`, `casual` or `bold`). Returns `202` with `{ deckId, jobId }`. Rate limited. |
| `GET /api/generate/:jobId/status` | none | `{ jobId, deckId, status, error, startedAt, completedAt }`, where `status` is `pending`, `running`, `completed` or `failed`. |
| `GET /api/decks` | signed in | The user's decks. |
| `POST /api/decks/claim` | signed in, with `X-Guest-Token` | Move the decks created with the guest token into the user's account. Returns `{ claimed }`, the number of decks moved. |
| `GET /api/decks/:id` | optional | A deck with its slides, `shared` and `isOwner`. The owner can always read it; anyone else only when `shared` is true. |
| `PATCH /api/decks/:id` | owner | Change `title`, `theme` and/or `shared` (whether anyone with the link can view the deck). Returns the deck without its slides. |
| `DELETE /api/decks/:id` | owner | Delete a deck. |
| `PATCH /api/slides/:slideId` | deck owner | Change `layoutId`, `slotData` and/or `position`. |
| `GET /health` | none | Health check. |

Status codes: `400` invalid input, `401` not signed in (and, where guests are allowed, no guest token), `404` not found (also for someone else's deck that you may not see or change), `413` request body too large, `429` rate limited, `500` server error.

## Guest mode and rate limits

Guests can generate decks without an account. The first time a guest generates a deck, the web app creates a guest token, a random secret kept in the browser's localStorage with the guest's list of decks, and sends it with every API request. The API stores a SHA-256 hash of the token with each deck the guest creates, and whoever holds the token owns those decks: they can delete them (and edit them through the API). Clearing the browser's storage loses the token, and with it the guest's access to their decks.

When a guest signs in or signs up, the web app moves the decks made with their guest token into the account (`POST /api/decks/claim`) and then ends guest mode in that browser. If moving them fails, guest mode stays and the next page load tries again.

Decks created by guests before guest tokens existed have no owner: they can't be edited or deleted, and removing one from a guest's list only hides it.

Generating decks is limited per hour: 5 per IP address for guests and 30 per signed-in user. Requests that fail do not count. All API traffic is limited to 1000 requests per IP address every 15 minutes. The counts are kept in memory: they reset when the API restarts, and each instance counts separately. Behind a proxy, set `TRUST_PROXY` so the limits apply to real client addresses.

---

## Testing

```bash
pnpm test
```

Runs the unit tests with Node's built-in test runner (through `tsx`). They need no database or API keys.

- `apps/backend`: parsing and repairing AI replies, retries, the generation deadline, guest tokens, and who owns and can view a deck.
- `apps/web`: reading slide content for each layout, including older and malformed slides, and the guest's stored token and decks.

To try the whole flow without spending AI credits, run the API with `AI_PROVIDER=mock`.

GitHub Actions (`.github/workflows/ci.yml`) checks every pull request and every push to `main`: it installs from the lockfile (`pnpm install --frozen-lockfile`), then runs `pnpm lint`, `pnpm test` and `pnpm build`. None of these need a database or API keys.

## Deployment

The web app fits Vercel (set the project's root directory to `apps/web`). The API runs on any Node.js host, such as Render, Railway or Fly.io:

```bash
pnpm install
pnpm --filter @presentai/backend build
pnpm --filter @presentai/backend start
```

For the API:

- Set `NODE_ENV=production`, `AI_PROVIDER` with its API key, both Clerk keys and `DATABASE_URL`.
- Set `TRUST_PROXY` for your host. The default (`1`) suits one reverse proxy, as on most platforms.
- The allowed CORS origins are listed in `apps/backend/src/index.ts` (`http://localhost:3000` and `https://presentai-vert.vercel.app`). Add your web app's URL there.
- When the schema changes, run `pnpm db:push` with `DATABASE_URL` pointing at the production database.

For the web app, set `NEXT_PUBLIC_API_URL` to the API's `/api` URL, and the Clerk keys.

## Troubleshooting

- **The decks are full of placeholder text.** The API is using the mock provider. Set `AI_PROVIDER` and its API key.
- **The API exits at startup with "Invalid configuration".** The rest of the message names the missing or misspelled variable.
- **Generating fails with HTTP 429.** The hourly generation limit was reached. Wait, sign in for the higher limit, or raise the limits.
- **"The AI took too long to respond."** The provider did not answer within `GENERATION_TIMEOUT_MS`. Try again. For slow local models, raise `AI_REQUEST_TIMEOUT_MS` and `GENERATION_TIMEOUT_MS`.
- **The browser reports CORS errors.** Add the web app's URL to the CORS origins in `apps/backend/src/index.ts`.
