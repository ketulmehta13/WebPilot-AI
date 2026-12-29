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
| 10 | Repository clean-up and final test | Done |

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

## Phase 10: clean-up and final test (2026-12-25)

Removed, each with proof that nothing uses it: the old `vitest.config.mjs`, 16 exports, one constant, four colour variables without a matching class, the packages `postcss` and `langchain`. The compiled styles are otherwise the same, and no page looks different from before.

Fixed on the way:

- "Collect the titles of the 5 top stories" had failed with 0 tokens because the engine got no answer from Google: first the model was overloaded, later the local DNS did not resolve. The message now says when the provider cannot be reached.
- The engine's proxy no longer logs a crash trace when a site closes its connection early.

| Area | Passed | Failed | Notes |
|---|---|---|---|
| Lint and build | 2 | 0 | |
| Web unit and component tests | 70 | 0 | |
| Engine tests | 102 | 0 | 21 of them full runs in Chromium |
| Browser tests, Chromium | 142 | 0 | every page, light and dark, 360 to 3440 px |
| Key flows, Firefox and WebKit | 36 + 36 | 0 | |
| Key flows, phone and tablet | 15 | 0 | |
| Pictures compared with `main` | 44 | 0 | 22 pages, two themes, four widths each |
| Live tasks with Gemini | 4 | 0 | results match the real pages; one more stopped at the free usage limit |
| Engine stopped, sent again, cancelled, refreshed, double click | 5 | 0 | in the running app |

## After phase 10

- Landing page: the background dots no longer blink. Cards rise into place when scrolled to and light up under the pointer; both respect reduced motion. The closing call to action is gone and the footer is new.
- Landing sections now show small drawings of the app (live view, approval, plan, schedule, changes), and the footer is one line.
- Dashboard: progress on running tasks, approvals stand out, one-click status filters in History, example cards and Ctrl + Enter on New task, a labelled Schedule button and marked blanks in Workflows.
- Web app live on Vercel at https://webpilot-helpers.vercel.app with Vercel Web Analytics. Everything after `#` or `?` is removed from the reported addresses, because reset links carry their secret there. The engine first ran on a personal computer behind an ngrok address. First live task: completed and verified in 28 seconds.
- MongoDB Atlas: connected with a user limited to the `webpilot` database, indexes created, sign-in checked from the local app.
- Quick mode: while the engine is off, the web app does reading tasks itself with Gemini, within 2.5 minutes. Tasks that need a browser wait for the engine. Tried with real pages and Gemini from a local test: Hacker News, books.toscrape.com with a followed link, Wikipedia and react.dev all completed in 5 to 9 seconds; a shopping task was correctly left for the engine. 18 new tests. Checked on the live site on 2026-12-28 with the engine disconnected: the Hacker News task completed and verified in 17 seconds, and a shopping task was left for the engine.
- Reliability (2026-12-28): heartbeat, public health report, offline banner, place in line, cancelling without the engine, and a reason for every task that ends early. The engine retries the AI, keeps to its time limits and survives browser crashes. All [failure tests](docs/FAILURE_TESTS.md) pass on a separate copy. Both parts are live; the laptop engine was rebuilt on 2026-12-28, and a real task on the live site completed and was verified.
- Free hosting (2026-12-28): the engine image shrank from 4.15 GB to 1.85 GB and can bring its own Redis, so it fits Railway's Free plan. A sleeping host is woken by the next task. See [FREE_HOSTING.md](docs/FREE_HOSTING.md). Live on Railway since 2026-12-29: a real task on the live site completed and was verified in 44 seconds.
- Protection for the launch (2026-12-29): three free runs a day per visitor with few steps, an optional bot check, limits per internet address, a list of sites that are never opened, and no keys, cookies or passwords in logs and stored events. See [Free demo](README.md#free-demo).

## Not verified yet

- Sending through a real mail provider such as Gmail.
- Live runs with Anthropic and OpenAI. Only their request format was checked, against a local stand-in.
- Ably. This needs an account.
