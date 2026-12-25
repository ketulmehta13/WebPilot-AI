# Development progress

The repository was empty when this architecture was adopted, so nothing was migrated.

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js foundation, MongoDB models and indexes, authentication, user API | Done |
| 2 | Task, workflow, approval, analytics APIs; signed agent callbacks | Done |
| 3 | Python agent engine: queue, LangGraph agents, Playwright, signed events | Done |
| 4 | Dashboard UI and live updates | Done |
| 5 | End-to-end verification, security review, Docker, deployment docs | Done |
| 6 | First live runs with Gemini, new design | Done |
| 7 | Schedules, email, password reset, approvals that do not block a worker | Done |
| 8 | Changes between runs, run again, account and data controls, automatic tests | Done |
| 9 | Ocean Blue design, responsive layout, browser tests | Done |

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

## Phase 5

- Security review: 2 high, 4 medium and 4 low findings. Fixed, except for the limits listed in the README. The main changes:
  - Addresses written by the model that could carry data need approval; sites outside the allowlist are refused without asking.
  - An approval is void if the page or the button changed in the meantime.
  - Pressing Enter can no longer get around the approval rules; card numbers are recognised by value.
  - A paused task releases its browser and worker after 2 minutes and continues when resumed.
  - Body size limit before parsing, a race in the active-task cap, and account lockout by strangers.
- Docker image built and checked: runs as a normal user, opens public pages, refuses private addresses with a reason.
- Crash recovery checked with a real Redis: engine killed during an approval, task finished on the second attempt.
- Tests: 81 for the engine (14 of them full runs in Chromium), 27 for the web app. Build and lint clean. The browser walkthrough was repeated on the final build.

## Phase 6: first live runs and new design

- Live runs with Gemini work: "Collect the titles of the 5 top stories" on Hacker News finishes in under a minute with a table and source.
- Default Gemini model is `gemini-3.5-flash-lite`. `gemini-3.8-flash` was overloaded at Google (503 and 504) on 2026-12-25.
- Provider errors now say what is wrong: overloaded, usage limit, bad key, unknown model.
- The agent can no longer finish with an empty table when the plan asks for data.
- First design, replaced in phase 9.
- Tests: 88 for the engine, 27 for the web app. Text contrast checked in light and dark on the main pages.

## Phase 7: schedules, email, long approvals

- Workflows can run on chosen weekdays at a set time, in the user's timezone and across clock changes. One task per occurrence, also with several engine instances or after a crash.
- Password reset and email confirmation with single-use links. Emails for scheduled tasks when an approval is needed and when they end, with retries. Any SMTP server works; locally Mailpit catches everything.
- A task waiting for approval gives up its browser and worker after 2 minutes and can wait for a day. After the reload, the approval counts only if the page and the input are unchanged, and only once.
- Tasks the engine missed are sent again automatically for a day.
- Fixed: when a site dropped a connection, the engine's proxy left the page loading forever. This is probably the hang noted in phase 3.
- Fixed: `package-lock.json` was incomplete, so `npm ci` failed.
- Tests: 96 for the engine (19 of them full runs in Chromium), 48 for the web app. The whole flow was also driven in a browser with a real mail server, on a scripted model.

## Phase 8: repeated tasks and account

- "Run again" for finished tasks. Task page and email show what changed since the last successful run of the same task.
- Settings: list and sign out devices, download all data as JSON, delete the account. Deleting also stops running tasks.
- GitHub Actions runs lint, tests and build for the web app, and the full engine suite.
- Tests: 57 for the web app, 96 for the engine (unchanged). The new screens were driven in a browser on a scripted model.

## Phase 9: design, responsive layout, browser tests

- Ocean Blue theme in light and dark, from one list of colours in `app/globals.css`.
- Overview shows what waits, runs and finished. Tasks are started on the New task page only.
- Full sidebar from 1280 px, icons only from 768 px, a drawer below that. Checked from 360 to 3440 px.
- Every page checked by browser tests with accessibility checks; these stay on the developer's machine. Problems found are in [docs/qa-findings.md](docs/qa-findings.md).

Where a task can be started:

| Place | Button |
|---|---|
| Sidebar, all pages | New task (navigation) |
| Overview | New task, once: in the header, or in the empty state |
| New task page | Start task, the only task form |
| Browsers and History without tasks | Start your first task |
| Finished task | New task (main), Run again (secondary) |
| Workflow card | Run (small, secondary) |
| Top bar, Analytics, Settings, running task | none |

## Not verified yet

- Sending through a real mail provider such as Gmail.
- Live runs with Anthropic and OpenAI. Only their request format was checked, against a local stand-in.
- Ably, MongoDB Atlas, Vercel and a hosted engine. These need accounts.
