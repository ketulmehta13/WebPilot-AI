# The engine on a free host

How to run the agent engine without a laptop, without a credit card and for ₹0. Terms were read on the providers' own pages on 2026-12-28; check them again before you rely on them.

**Choice: Railway, Free plan.** It is the only one found that needs no card, has a full CPU and can hold Chromium.

## Why not another host

| Host | Result |
|---|---|
| [Hugging Face Spaces](https://huggingface.co/docs/hub/spaces-overview) | No. "Gradio and Docker Spaces run on compute and require a paid plan to create." |
| [Railway Free](https://docs.railway.com/reference/pricing/free-trial) | **Yes.** No card, does not expire. 0.5 GB memory, 1 CPU, images up to 4 GB, $5 of usage each month |
| [Render Free](https://render.com/docs/free) | Too slow. 0.5 GB memory but 0.1 CPU: one Wikipedia page took 55 seconds in a test with these limits. Sleeps after 15 minutes |
| [Back4App Free](https://www.back4app.com/pricing/container-as-a-service) | No. 256 MB is too little for Chromium |
| [Northflank](https://northflank.com/pricing), [Google Cloud](https://docs.cloud.google.com/free/docs/free-cloud-features) | No. Both ask for a payment method |
| [Fly.io](https://docs.fly.io/about/pricing) | No. The monthly free usage needs a card, and more usage is charged |
| [GitHub Actions and Codespaces](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) | No. The terms do not allow running a service on them |
| Koyeb, Oracle Cloud | Not checked: their pages could not be read |

## What to expect

Measured on one computer with the limits of the Free plan (512 MB, 1 CPU):

- **One task at a time.** Others wait in line and see their place.
- **Most sites work, very heavy ones do not.** Wikipedia, Booking.com, CNN and Amazon opened. The Verge used up the memory: the browser crashes, the engine tries again twice, then the task fails and says why.
- **The allowance should last.** Waiting costs about $1.60 of the $5 a month. The rest is roughly 100 hours of working tasks. This is calculated from measured memory and Railway's prices, not from a real bill.
- **When the $5 are used up, the engine stops until the next month.** Nothing is charged. The site then shows "Task runner is offline", and Quick mode does reading tasks.
- **A new deployment empties the queue.** Tasks that had not started are sent again by themselves. Tasks in progress or waiting for an approval end with a reason.

**Sleeping.** Railway puts Free services to sleep after 5 to 10 minutes without outgoing traffic. The engine calls the web app every 30 seconds to start schedules, so it should stay awake. Railway sells always-on services with its paid plans and could change this. If the host does sleep, the next task wakes it, and the user reads "Waking up the task runner… This takes about 30 seconds." Schedules do not run while it sleeps.

**Rules.** Railway's [Acceptable Use Policy](https://railway.com/legal/fair-use) forbids "bots or scrapers that violate applicable terms of service". It does not forbid browser automation as such.

## Set it up

1. Open https://railway.com and sign in **with GitHub**. A verified GitHub account gives the engine full internet access during the trial. Do not add a card.
2. **New Project → Deploy from GitHub repo**, and choose this repository.
3. Open the service, then **Settings**:
   - **Root Directory:** `/python-agent`
   - **Healthcheck Path:** `/health`
   - **Networking → Generate Domain.** Copy the address.
4. Under **Variables**, add these. Do not set `REDIS_URL`: the container then uses its own Redis.

   | Variable | Value |
   |---|---|
   | `AGENT_SERVICE_SECRET` | The same value as in Vercel |
   | `WEB_APP_URL` | `https://webpilot-helpers.vercel.app` |
   | `DEFAULT_PROVIDER` | `gemini` |
   | `GEMINI_API_KEY` | Your Gemini key |
   | `MAX_CONCURRENT_TASKS` | `1` |

5. Deploy. `https://<the address>/health` must answer `{"status":"ok"}`.
6. If an engine still runs on a laptop, stop it. Two engines would both report to the site and hide each other's problems.

   ```bash
   docker compose stop agent
   ```

7. In Vercel, set `AGENT_SERVICE_URL` to the Railway address with `https://`, then redeploy.
8. Wait a minute and open https://webpilot-helpers.vercel.app/api/health. `worker` must be `ok` with `capacity` 1. Then run a task.

**After 30 days, or once the trial's $5 are used,** the trial ends and the engine stops. Choose **Free** at https://railway.com/workspace/plans and deploy again. Put a reminder in your calendar.

## Go back to the laptop

1. In Railway, remove the deployment.
2. In Vercel, set `AGENT_SERVICE_URL` back to the ngrok address and redeploy.
3. Start `Go live.cmd`.
