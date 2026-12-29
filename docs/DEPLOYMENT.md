# Deployment

Deploy in this order; each step needs values from the one before.

| Part | Runs on |
|---|---|
| Database | MongoDB Atlas |
| Queue and task state | Managed Redis |
| Live updates | Ably (optional) |
| Agent engine | A container host that keeps processes running, such as Railway, Render, Fly.io or a VM |
| Web app | Vercel |

To run the engine for free and without a credit card, follow [FREE_HOSTING.md](FREE_HOSTING.md) instead of steps 2 and 4.

Use separate databases, Redis instances and secrets for production and development.

## 1. MongoDB Atlas

1. Create a cluster and a database user with the `readWrite` role on the `webpilot` database only.
2. Under **Network Access**, allow the addresses the web app connects from. Vercel functions have no fixed addresses by default, so this usually means `0.0.0.0/0` with a long random password. If your Vercel plan offers static egress addresses, allow only those.
3. Copy the `mongodb+srv://` connection string and add the database name: `...mongodb.net/webpilot?retryWrites=true&w=majority`.
4. Create the indexes from your machine. Repeat this after any release that changes `models/`:

   ```bash
   MONGODB_URI="mongodb+srv://..." npm run db:indexes
   ```

   In PowerShell: `$env:MONGODB_URI="mongodb+srv://..."; npm run db:indexes`

Production does not create indexes by itself. Without this step, duplicate accounts are possible and old sessions and screenshots are not cleaned up.

## 2. Redis

Choose a managed Redis 6.2 or newer with Streams and blocking reads, close to the engine. Use the `rediss://` (TLS) address.

- Turn on persistence and set the eviction policy to `noeviction`. Redis holds the queue and the state of running tasks.
- The engine polls Redis several times a second even when idle, so prefer a fixed price over a price per command.

## 3. Ably (optional)

1. Create an app and an API key with the `publish` and `subscribe` capabilities.
2. The key looks like `appId.keyId:secret`. The part before the colon is `REALTIME_API_KEY`, the part after it is `REALTIME_API_SECRET`.

Browsers never receive this key. They get one-hour tokens that can only listen to their own channel.

## 4. Agent engine

1. Deploy the `python-agent` folder with its `Dockerfile`.
2. Allow about 1 GB of memory per concurrent task plus 500 MB. Keep at least one instance running at all times: a host that sleeps idle services stops the worker.
3. Set the health check path to `/health` and a stop grace period of at least 15 seconds.
4. Set the variables:

   | Variable | Value |
   |---|---|
   | `AGENT_SERVICE_SECRET` | New random value, 32+ characters |
   | `WEB_APP_URL` | Your production address, for example `https://webpilot.example.com` |
   | `REDIS_URL` | From step 2. Without it, the container starts a Redis of its own, whose data is lost with the container. Only for a single instance |
   | `DEFAULT_PROVIDER` | `anthropic`, `gemini` or `openai` |
   | `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | Keys for the providers you offer |
   | `MAX_CONCURRENT_TASKS` | Tasks at the same time per instance, 2 if not set. Others wait in line. The older name `WORKER_CONCURRENCY` still works. A task waiting for approval counts only for its first 2 minutes |
   | `APPROVAL_TIMEOUT_SECONDS` | Optional. How long an approval request stays open (86400, at most 172800) |
   | `APPROVAL_HOLD_SECONDS`, `PAUSE_HOLD_SECONDS` | Optional. How long a waiting or paused task keeps its browser (120) |

   Never set `ALLOW_PRIVATE_NETWORK`; it is for tests.

5. Check that `https://<engine>/health` returns `{"status":"ok"}`.

To handle more tasks, add instances; they share the queue. You can also run API and workers separately by setting `RUN_WORKER=false` on the API instances.

**Models.** Set `ANTHROPIC_MODEL`, `GEMINI_MODEL` or `OPENAI_MODEL` to change the model. The default, `claude-opus-5-6`, requires 30-day data retention at Anthropic; organisations with zero data retention should set `claude-opus-5-5`.

**Browser sandbox.** With `BROWSER_SANDBOX=auto`, the engine logs a warning if the host does not allow Chromium's own sandbox, and continues without it. The container then is the only barrier between a malicious page and the engine's environment. Where the host lets you apply a seccomp profile, use [Playwright's](https://playwright.dev/docs/docker) and set `BROWSER_SANDBOX=true`. If the host supports outbound firewall rules, block private address ranges there too, except Redis.

## 5. Vercel

1. Import the repository. Vercel detects Next.js; keep the root directory and set Node.js to 24.x.
2. Set the variables for **Production**:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_APP_URL` | The same production address as `WEB_APP_URL` |
   | `MONGODB_URI` | From step 1 |
   | `AUTH_SECRET` | New random value, 32+ characters. Changing it signs everyone out |
   | `AGENT_SERVICE_URL` | Address of the engine |
   | `AGENT_SERVICE_SECRET` | Same value as in the engine |
   | `REALTIME_API_KEY`, `REALTIME_API_SECRET` | From step 3, if used |
   | `GEMINI_API_KEY` | Optional. Switches on Quick mode, which does reading tasks while the engine is unreachable. All users share this key and its limit |
   | `SMTP_URL`, `EMAIL_FROM` | Any mail provider, for example `smtps://user:password@smtp.example.com:465` and `WebPilot <no-reply@example.com>`. Write special characters in the user name or password URL-encoded. Without them, password reset and emails are off |
   | `DEMO_MODE` | `limited` if not set. See [Free demo](../README.md#free-demo) for this and `DEMO_RUNS_PER_DAY`, `DEMO_MAX_STEPS` |
   | `OWNER_EMAILS` | Your own account's email address. Otherwise you get the same few runs per day as everyone |
   | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | The bot check. In the Cloudflare dashboard: Turnstile → Add widget, mode Managed, with the exact host name of your site |

3. Choose a function region near the Atlas cluster.
4. Deploy, then open `/api/health`. It reports on the web app, database, queue, worker, AI provider and email. `status` is `ok`, `degraded` (for example, the engine has not reported for 90 seconds) or `down` (the database does not answer; HTTP 503).

An engine sends callbacks to one address, `WEB_APP_URL`. Preview deployments therefore need their own engine, and Vercel's Deployment Protection must let `/api/webhooks/*` through.

## Check the result

Create an account and run: *Collect the titles of the 5 top stories*, with start page `https://news.ycombinator.com`.

| Symptom | Likely cause |
|---|---|
| Task stays on "Not sent yet" | `AGENT_SERVICE_URL` is wrong or the engine is down. Use "Send again" after fixing it |
| Tasks run in "Quick mode" although the engine should be on | The web app cannot reach the engine: check `AGENT_SERVICE_URL` |
| Task stays on "Queued" | No worker is running, or callbacks fail: look for `Callback for ... failed` in the engine log |
| Scheduled workflows do not start | The engine log shows `Schedule check failed`: `WEB_APP_URL` is wrong or the secrets differ |
| "The check for robots did not succeed" for everyone | The web app log shows `[turnstile] refused`. `invalid-input-secret`: wrong secret key. Otherwise check that the widget lists the site's host name |
| No emails arrive | See the web app log for `[email]`: wrong `SMTP_URL`, or the provider refuses the sender address |
| `HTTP 401` in the engine log | The secrets differ, a clock is off by over 5 minutes, or Deployment Protection is blocking callbacks |
| "The agent engine has no API key for ..." | The key for that provider is missing in the engine |
| "The AI provider returned an error" | See the engine log: wrong key, no credit, or no access to the model |
