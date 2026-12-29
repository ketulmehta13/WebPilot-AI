# WebPilot AI

Describe a web task in plain language. AI agents carry it out in a real browser while you watch, ask before doing anything consequential, and hand back a checked report with its sources.

## How it fits together

```text
Browser ──► Next.js on Vercel ──signed request──► Python agent engine ──► Chromium (one per task)
   ▲            │        ▲                              │      │
   │            ▼        └────── signed callbacks ──────┘      ▼
   └─ Ably ◄─ MongoDB Atlas                                  Redis (queue, task state)
```

1. The web app validates a task, stores it in MongoDB and sends it to the engine. The task id is the idempotency key.
2. The engine queues it in Redis and answers immediately. No long-running work happens in a Vercel function, apart from [Quick mode](#quick-mode) with its limit of 2.5 minutes.
3. A worker runs the agents and records events in Redis. They are delivered to `/api/webhooks/agent`, signed, in order and with retries.
4. The web app stores each event and notifies open pages through Ably. Without Ably keys, pages poll every 2 seconds.

**Schedules.** A workflow can run by itself on chosen weekdays at a set time. The engine calls `/api/webhooks/scheduler` every 30 seconds; the web app starts what is due, sends tasks again that the engine missed, and delivers waiting emails.

**Repeated tasks.** When the same task ran before, the task page and the email show what is new, changed or gone since the last successful run. This works when both runs return the same columns.

If a worker dies, another one continues from the last checkpoint after about a minute. It does not repeat a step that may already have happened.

| Agent | Job |
|---|---|
| Planner | Turns the task into steps and success criteria |
| Navigator | Reads the page and picks the next step |
| Safety | Applies fixed rules, and asks you before consequential steps |
| Executor | Performs the step in Chromium |
| Extractor | Copies data from the page; values missing from the page text are flagged |
| Verifier | Judges the result against the evidence |
| Recovery | Tries another way, makes a new plan, or stops |
| Reporter | Writes the report |

## Quick mode

Without the engine, the web app can still do reading tasks by itself. It is on when `GEMINI_API_KEY` is set for the web app, and it only steps in when the engine cannot be reached.

- **It can** collect data from pages, compare and summarise them, answer questions, and follow links: up to 4 pages at a time, 3 times per task.
- **It cannot** press buttons, type, sign in, buy or send, take screenshots, or read sites that need a real browser. Such tasks keep waiting and are sent to the engine when it is back, for up to a day.
- It does not step in for users who chose Anthropic or OpenAI, or approval of every step.
- Schedules are started by the engine, so they do not run while it is off.

Pages are downloaded under the same address rules as in the engine: public addresses only, checked again on every redirect. Table values that are not on a page word for word are reported in the result. The code is in `services/quick.service.js` and `lib/read-page.js`.

## Free demo

Tasks run on the AI key of whoever hosts WebPilot, so each visitor gets a few runs per day. `DEMO_MODE` in the web app decides how strict this is:

| `DEMO_MODE` | Meaning |
|---|---|
| `limited` (default) | `DEMO_RUNS_PER_DAY` runs (3) with at most `DEMO_MAX_STEPS` steps (15), for any task |
| `templates` | The same, and only for the ready-made tasks in `lib/templates.js` |
| `off` | No limits. For your own computer or a private site |

- A visitor is counted by account, by a cookie and by internet address; whichever is used up first counts. People who share an address, such as an office or a mobile network, also share its runs. Days change at midnight UTC.
- Running a task again and scheduled runs count too. A schedule counts only for its account. Trying to send the same task again does not count.
- Accounts listed in `OWNER_EMAILS` have no limits.
- **Bot check:** with `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` set, Cloudflare Turnstile checks every start. Most people see nothing. If Cloudflare cannot be reached, no task starts. It is free and needs no card.

## Run it locally

You need Node.js 24+, Docker, and an API key for Anthropic, Gemini or OpenAI.

1. Create both configuration files:

   ```bash
   cp .env.example .env.local
   cp python-agent/.env.example python-agent/.env
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # run twice
   ```

   - `.env.local`: one value as `AUTH_SECRET`, the other as `AGENT_SERVICE_SECRET`.
   - `python-agent/.env`: the same `AGENT_SERVICE_SECRET`, and your AI provider key.

2. Start MongoDB, Redis, a local mail catcher and the engine, then the web app:

   ```bash
   docker compose up -d --build
   npm install
   npm run dev
   ```

3. Open http://localhost:3000 and create an account. Emails sent by the local app appear at http://localhost:8025.

To put the engine on a free host instead of your own computer, see [docs/FREE_HOSTING.md](docs/FREE_HOSTING.md).

To run the engine without Docker (Python 3.12+):

```bash
cd python-agent
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt        # Windows: .venv\Scripts\pip
.venv/bin/playwright install chromium
.venv/bin/uvicorn app.main:create_app --factory --port 8000
```

## Tests

```bash
npm test                                   # web app: API against a real MongoDB process, and components
npm run lint && npm run build
cd python-agent && .venv/bin/pytest        # engine, with real Chromium and a scripted model
```

GitHub Actions runs all of this on every push to `main` (`.github/workflows/tests.yml`).

To try the whole product without an AI key, start `python -m tests.e2e_engine` in place of the engine. It uses a scripted model and a small local shop; see the comment at the top of that file.

## Where things are

| Path | Contents |
|---|---|
| `app/` | Pages and route handlers. Handlers only validate and delegate |
| `services/` | Business logic |
| `models/` | Mongoose schemas and indexes |
| `lib/` | Auth, request wrapper, signing, rate limits, validation schemas |
| `components/`, `hooks/`, `store/` | Interface |
| `python-agent/app/agents` | One module per agent |
| `python-agent/app/graph` | LangGraph flow, state, user controls |
| `python-agent/app/browser` | Chromium session, network policy, egress proxy |
| `python-agent/app/services` | Queue and state, worker, callbacks, AI providers |

## Security model

- **Accounts:** HTTP-only session cookie, only its HMAC is stored; scrypt passwords; origin check on writes; rate limits in MongoDB. Every query is scoped to the signed-in user.
- **Email links:** password reset (1 hour) and address confirmation (24 hours) work once; only an HMAC of each is stored. A reset signs out every device. The form does not reveal which addresses have an account.
- **User data:** users can download their data and delete their account in Settings. Deleting removes everything from MongoDB at once; the engine's working copy in Redis expires within 3 days.
- **Between services:** HMAC-SHA256 over timestamp, method, path and body, valid for 5 minutes. AI keys exist only on the servers: in the engine and, for Quick mode, in the web app's environment variables.
- **Approvals:** fixed rules, not the model, decide that purchases, form submissions, messages and deletions need approval. So does opening an address the model wrote itself if it could carry data to an unfamiliar site. An approval counts only for the exact button you saw. Passwords, card data and files are never filled in.
- **Browser:** each task has its own Chromium. All its traffic passes a proxy that refuses private network addresses and blocked sites, including after redirects.
- **Sites that are never opened:** banking and payment, government, health and adult sites, in the engine and in Quick mode, even if the user lists them. The list is `python-agent/app/browser/blocked_sites.json`. No list is complete: it knows official endings such as `.gov` and `.bank`, common words and well-known names.
- **Limits per address:** 1200 API calls a minute from one address, whatever the account, besides stricter limits for sign-in and for starting tasks. Signed calls from the engine are exempt.
- **Secrets in logs and reports:** both parts write to the log through a filter that hides keys, cookies, passwords and the service's own secrets (`lib/log.js`, `app/scrub.py`). Keys and tokens are also removed from task events before they are stored.
- **Prompt injection:** page text is fenced as untrusted, and the rules above hold even if the model is fooled. For sensitive work, also set an allowlist of sites.

Limits worth knowing:

- The approval rules match English button labels, plus form submissions and the model's own judgement in any language.
- A site you allow can still receive what the agent types into its forms or puts in a short address. With an allowlist, a link that redirects elsewhere is refused before its content is read, but the first request has already been sent.
- A task that is paused or waits for approval gives up its browser after 2 minutes and reloads its page when it goes on. An approval given later counts only if the page and everything filled in are exactly as before; otherwise you are asked again. Approval requests expire after a day.
- After an outage, a scheduled workflow runs once, however many runs were missed.
- A task ends after 15 minutes of working time. What it collected until then is kept.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) to deploy, and [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for status.
