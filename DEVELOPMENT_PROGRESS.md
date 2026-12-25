# Development progress

The repository was empty when this architecture was adopted, so nothing was migrated.

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js foundation, MongoDB models and indexes, authentication, user API | Done |
| 2 | Task, workflow, approval, analytics APIs; signed agent callbacks | Done |
| 3 | Python agent engine: queue, LangGraph agents, Playwright, signed events | Done |
| 4 | Dashboard UI and live updates | Done |
| 5 | End-to-end verification, Docker, deployment docs | In progress |

## Phase 1

- Next.js 16 App Router (JavaScript), Tailwind v4, shadcn/ui.
- Cached Mongoose connection for serverless, 13 models, `npm run db:indexes` for production indexes.
- Sessions: random token in an HTTP-only cookie, only its HMAC in MongoDB; scrypt password hashes.
- Every API route goes through `lib/route.js`: origin check, auth, rate limit, Zod validation, error mapping.
- Tests: 9 passing against a real `mongod` (`npm test`). Build and lint clean.

## Phase 2

- Tasks: create (idempotent), list with paging/search, detail, events by cursor, cancel/pause/resume/retry, delete.
- If the engine is down, a task stays `pending` with a visible reason and can be retried under the same id.
- `POST /api/webhooks/agent`: HMAC over timestamp + method + path + body, 5-minute window, idempotent writes.
- Approvals: one atomic decision, reopened if the engine did not receive it.
- Workflows with `{{variables}}`; analytics aggregated per user and timezone.
- Tests: 26 passing.

## Phase 3

- Redis Streams queue: one run per task id, heartbeat, takeover after a worker dies, at most 3 attempts, checkpoint after every agent.
- LangGraph agents: planner, navigator, safety, executor, extractor, verifier, recovery, reporter.
- One Chromium process and one egress proxy per task. The proxy blocks private addresses on every connection, redirects included.
- Fixed safety rules decide what needs approval; passwords, card data and files are never filled in.
- Events are delivered to the web app signed, in order, with retries.
- Tests: 55 unit tests and 12 full runs with real Chromium and a scripted model. **No run with a live LLM yet: no API key was available.**
- Known: one early run of the browser suite hung and could not be reproduced. All browser calls now have time limits, and a test covers a frozen page.

## Phase 4

- Landing page, sign-in, overview, new task, live task view, browsers, history, workflows, analytics, settings.
- Realtime notices through Ably; without Ably keys the dashboard polls every 2 seconds instead.
- Driven end to end in a browser: register, run a task, approve a step, read the report, export CSV, cancel, run a workflow, change settings. Light, dark, desktop and mobile checked.
