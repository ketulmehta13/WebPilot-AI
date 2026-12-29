# Architecture

Where every part of WebPilot runs, what it needs, and what a user notices when it is down. State of 2026-12-29.

**In short:** everything runs in the cloud, on free plans. The website and API are on Vercel, the database is on MongoDB Atlas, and everything that drives a real browser runs in one container on Railway: the agent engine, the task queue and the scheduler. When that container is down, only [Quick mode](../README.md#quick-mode) can run tasks, and only reading tasks. [FREE_HOSTING.md](FREE_HOSTING.md) describes the host, its limits and the way back to a laptop.

## Diagram

```mermaid
flowchart LR
  user([User's browser])

  subgraph cloud["Always on"]
    web["Next.js on Vercel<br/>pages, API, Quick mode"]
    db[("MongoDB Atlas")]
    gemini["Gemini API"]
    ably["Ably (optional)"]
    smtp["SMTP server (optional)"]
    turnstile["Cloudflare Turnstile (optional)"]
  end

  subgraph railway["Railway Free, one container, 0.5 GB"]
    subgraph engine["One Python process"]
      api["Engine API"]
      worker["Worker, 1 task at once"]
      dispatcher["Dispatcher"]
      scheduler["Scheduler clock"]
    end
    chromium["Chromium, one per task"]
    redis[("Redis<br/>queue and task state")]
  end

  sites["Websites"]

  user --> web
  user -. live notices .- ably
  web --> db
  web --> ably
  web --> smtp
  web -- "is it a person?" --> turnstile
  web -- "Quick mode" --> gemini
  web -- "Quick mode" --> sites
  web -- "signed requests" --> api
  api --> redis
  redis --> worker
  worker --> chromium --> sites
  worker --> gemini
  redis --> dispatcher
  dispatcher -- "signed events" --> web
  scheduler -- "every 30 s" --> web
```

## Parts

| Part | Runs today on | Starts with | Depends on | When it is down, the user |
|---|---|---|---|---|
| **Frontend** (`app/`, `components/`) | Vercel | Push to `main` | Vercel | cannot open the site |
| **Web API** (`app/api`, `services/`) | Vercel functions, US East (`iad1`) | A request | MongoDB for every route | cannot sign in or see anything. Tasks already in the engine go on, and their events are kept for 3 days |
| **Database** | MongoDB Atlas | Always on | Atlas | sees "Something went wrong on our side" or the general error page, after up to 8 seconds |
| **Engine API** (`python-agent/app/main.py`) | Railway | Push to `main` | Redis | gets Quick mode for reading tasks. Others are saved as "not started" and sent again for a day |
| **Task queue** (`store.py`) | Railway, Redis in the same container, not saved to a disk | With the engine | Engine container | sees the same as with the engine down. A new deployment empties it |
| **Browser worker** (`worker.py`, `runner.py`, `browser/`) | Railway, in the same process as the engine API | With the engine | Redis, AI provider, memory | sees that the task runner is offline. A task that cannot go on ends with a reason |
| **Dispatcher** (`dispatcher.py`) | Railway, same process | With the engine | Redis, web API | sees no progress. Events are sent later, in order |
| **Scheduler** (`scheduler.py` is the clock, `schedule.service.js` decides) | Clock on Railway, logic on Vercel | With the engine | Engine, web API, MongoDB | gets no scheduled runs. However late the engine comes back, each schedule runs once |
| **Quick mode** (`quick.service.js`) | Vercel function, at most 2.5 minutes | By itself, when the engine cannot be reached | `GEMINI_API_KEY` on Vercel | has no fallback: tasks wait for the engine |
| **Email** (`email.service.js`) | Any SMTP server. Locally Mailpit in Docker | A request, an engine event or the scheduler | `SMTP_URL`; retries also need the scheduler clock | gets no email. Mail about scheduled tasks is tried 6 times and kept for 2 days. Password reset and confirmation mails are tried once |
| **Live updates** | Ably, or polling every 2 seconds | A page opens | Ably keys | notices nothing: pages poll instead |
| **AI provider** | Gemini (`gemini-3.5-flash-lite`), a key shared by all users. Anthropic and OpenAI are supported, but the engine has no key for them | A task step | Key, free limit | sees the task fail with a reason: limit reached, overloaded, or key refused |

## What only works while the engine is on

- Tasks that need a real browser: clicking, typing, forms, and pages that need JavaScript.
- Watching the browser live, screenshots, approvals, pause and resume.
- Scheduled workflows, including those that only read pages.
- Sending waiting tasks again, and retrying emails.

**There is one worker** with 1 task at a time. Everyone else waits in line and sees their place.

What works without the engine: the landing page, accounts, history, reports, editing workflows, analytics, settings, and Quick mode.

## How a task runs

1. The web app checks the task, stores it in MongoDB as `pending` and calls the engine, waiting up to 8 seconds.
2. The engine puts it in Redis and answers. The task is now `queued`. If the engine cannot be reached, Quick mode takes over or the task stays `pending`.
3. A worker takes the task, starts Chromium and runs the agents. After every agent it saves a checkpoint in Redis.
4. The dispatcher sends events and screenshots to `/api/webhooks/agent`, which stores them in MongoDB.
5. The open page loads new events, after a notice from Ably or by polling. Everything it shows comes from MongoDB, so a closed tab loses nothing.

## Where data is kept

| Data | Place | Kept for |
|---|---|---|
| Accounts, workflows, tasks, reports, usage | MongoDB | Until deleted |
| Task events | MongoDB | 90 days |
| Screenshots, stored as images in the database | MongoDB | 14 days |
| Emails about scheduled tasks | MongoDB | 2 days |
| Counters for limits, with addresses of the free demo only as keyed hashes | MongoDB | A minute to a day |
| Queue, checkpoints, undelivered events | Redis in the engine's container | 3 days, or until the next deployment |

## Risks found

Risks 1 to 6 were confirmed by the [failure tests](FAILURE_TESTS.md) and are **fixed**. Risk 7 is smaller since the free demo has [limits](../README.md#free-demo). Risks 8 and 9 are open. They were found while the engine ran on a laptop.

| # | Risk | Where |
|---|---|---|
| 1 | If the engine goes off during a task, the task shows "running" without an end. Nothing in the web app notices. After 3 days Redis forgets the task, so it can never finish by itself | `services/task.service.js`, `store.py` |
| 2 | The engine can be asked to cancel only while it is reachable, so such a task cannot be cancelled either. It counts towards the user's limit of 3 active tasks | `cancelTask` |
| 3 | A task that the engine did not accept within a day is never sent again, but stays "not started" and also counts towards the limit | `resendPendingTasks` |
| 4 | The 15-minute limit is checked only between steps. A slow step can go past it, and the task may still end as "completed" | `navigator.py` |
| 5 | If a password reset email cannot be sent, the page still says it is on its way. Only the server log shows the problem | `account.service.js` |
| 6 | `/api/health` checks only the database, and the engine's `/health` only Redis. Neither notices a stuck worker | `app/api/health/route.js`, `main.py` |
| 7 | All users share the owner's Gemini key. A busy launch day can use up its free limit for everyone | `llm.py`, `gemini.service.js` |
| 8 | Screenshots take up database space for 14 days. On a small free database this can fill up on a busy day | `models/Screenshot.js` |
| 9 | Chromium runs without its own sandbox in the current container, so the container is the only barrier between a malicious page and the engine's keys | `session.py`, engine log |

## Not known from the repository

- Which optional variables are set on Vercel: `SMTP_URL`, `REALTIME_API_KEY`, `REALTIME_API_SECRET`.
- The Atlas plan and region, and how much space is in use.
- The limits of the Gemini key.
