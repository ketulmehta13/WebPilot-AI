# Failure tests

What a user sees when a part of WebPilot breaks. Last run on 2026-12-29, with the small engine image for free hosts.

**Result after the fixes: 27 passed, 0 failed, 2 could not be fully tested (6 and 7a).** Before the fixes: 10 passed, 16 failed.

The engine fixes need an engine built from this version. An older engine keeps the behaviour marked with *engine* in the table.

Expected everywhere: a clear message within a few seconds, nothing lost without a word, and a way to try again.

## How it was tested

On a separate copy of the product on one computer: the real web app (production build), the real engine in Docker, and its own MongoDB and Redis. The live site and its data were not touched. These parts were simulated:

- **Gemini**, so no quota was used. Its answers were fixed, so these tests show how WebPilot handles a problem, not how well the AI recognises one.
- **The websites**, the mail server and the tunnel between the web app and the engine.
- **The time limit** was 30 seconds instead of 15 minutes for 8a and 8b.
- **Old age**: for 1g, 1h and 10 the times in the database were changed; nobody waited for days.

Messages in quotes are what the user reads. Times were measured on this computer; Vercel and Atlas add some.

## Results

| # | Scenario | What the user sees now |
|---|---|---|
| 1a | Engine off, reading task | Quick mode does the task and says so |
| 1b | Engine off, task that needs a browser | "On hold: the task runner is offline. This task starts by itself when it's back." It does |
| 1c | Engine off, before starting a task | Banner "Task runner is offline." `/api/health` says `degraded` |
| 1d | Engine dies during a task | "The task runner went offline. This task goes on from its last step when it's back." Noticed after at most 90 s without a sign of life, plus up to 45 s until the page asks again |
| 1e | Cancel while the engine is off | Works at once. The engine is told to stop when it comes back |
| 1f | Engine comes back | Interrupted and waiting tasks finish by themselves |
| 1g | Task waited more than a day | Failed, with the reason and "Retry" |
| 1h | Queue loses a running task | Failed, with the reason, after about 3 minutes of silence |
| 2 | Chromium crashes, one page or the whole browser | "The browser crashed. Going on in a new one", and the task completes. After the third crash it fails with that reason (*engine*) |
| 3 | Web app gone, then back | "Can't reach the server." Typed text stays, the page goes on by itself |
| 4 | Database refuses connections, or does not answer | "Our database is not answering right now. Nothing is lost." within 10 s, as 503. Running tasks lose nothing |
| 5a | AI limit reached (429) | 4 tries in about a minute, then "The AI limit is used up for now." (*engine*) |
| 5b | AI provider broken (500) | 3 tries in about 10 s, then the reason |
| 5c, 5d | AI key refused (401), or wrong Gemini key (400) | 1 try, then says that the key was not accepted and that it is our problem (*engine*) |
| 5e | AI never answers | A note after 20 s, failed with the reason after about 90 s; Quick mode after about 60 s (*engine*) |
| 6 | User's own API key is invalid or used up | Not testable until users can add keys (B1) |
| 7a | Website refuses access or shows a CAPTCHA | Failed, with the reason the AI gives. The AI's part was simulated |
| 7b | Website never answers | Says at once which site it opens. The reason is part of the failure message (*engine*) |
| 8 | Time limit, by many steps or one slow step | Stopped at the limit: failed, with what was collected until then (*engine*) |
| 9 | 20 users start at once | All accepted and completed, never more than 2 at a time. "Number 10 in line. 2 tasks run at the same time." |
| 10 | Schedule is due while the engine is off | "Due since … Runs once when the task runner is back." Runs exactly once, also after three days |
| 11a | Password reset, mail server down | 3 tries. The page says what to do if nothing arrives. For 5 minutes after a failure, new requests are told that emails cannot be sent |
| 11b | Mail about a scheduled task, mail server down | Kept, and sent once the server is back |
| 12 | Tab closed during a run, then opened again | Everything is there and goes on live |
| 13 | The engine's host is asleep | "Waking up the task runner… This takes about 30 seconds." The task then starts by itself |

## Before the fixes

| # | Scenario | Current behaviour | API | Expected behaviour | Result |
|---|---|---|---|---|---|
| 1a | Engine off, reading task | Quick mode does the task and says so | 201 | The same | Pass |
| 1b | Engine off, task that needs a browser | "The task is saved but has not started … It starts by itself once the engine is back." With "Send again". It did start by itself. If the tunnel hangs instead of refusing, starting takes 8 s | 201 | The same | Pass |
| 1c | Engine off, before starting a task | No hint on the New task page. `/api/health` still says `ok` | 200 `ok` | A banner, and a health check that notices | **Fail** |
| 1d | Engine dies during a task | "Running" without any message, checked for 45 s. No code in the web app would ever change this | 200 `running` | Say that the task runner is offline | **Fail** |
| 1e | Cancel while the engine is off | Refused for running and for queued tasks: "The agent engine is not reachable right now." Three such tasks also block new ones, even in Quick mode: "You already have 3 active tasks …" | 502, 409 | Cancelling always works | **Fail** |
| 1f | Engine comes back | Both running tasks and the queued one finished by themselves in about 35 s | 200 | The same | Pass |
| 1g | Task waited more than a day | Never sent again, but still says "It starts by itself once the engine is back." | 200 `pending` | Send it, or end it with a reason | **Fail** |
| 1h | Queue loses a running task, as happens after 3 days | "Running" for good. Only cancelling helps | 200 `running` | End it as failed, with a reason | **Fail** |
| 2 | Chromium crashes, one page or the whole browser | Fails after 5 s: "The agent engine hit an unexpected problem." With "Run again" | 200 `failed` | Say that the browser crashed. Better: start a new one and go on | **Fail** |
| 3a | Web app gone while a page is open | "Can't reach the server. Check your connection." With "Try again". Typed text stays | no answer | The same | Pass |
| 3b | Web app comes back | The page goes on by itself, and the finished task arrives | 200 | The same | Pass |
| 4a | Database refuses connections | "Something went wrong on our side." or the error page, after 8 s. A running task went on and lost nothing | 500 after 8 s, health 503 | A clear message within a few seconds | **Fail** |
| 4b | Database does not answer at all | The page loads for more than 45 s before an error. No data was lost | 500 after 46 s, health 503 after 38 s | The same as 4a | **Fail** |
| 5a | AI limit reached (429) | 3 tries, then after 9 s: "The usage limit for gemini-3.5-flash-lite (gemini) is reached. Wait a while, or check your plan with the provider." Quick mode: at once, without a second try. A single 429 is not noticed | 200 `failed` | The same | Pass |
| 5b | AI provider broken (500) | 3 tries, then "overloaded or not responding" after 11 s, in Quick mode 6 s | 200 `failed` | The same | Pass |
| 5c | AI key refused (401) | 1 try, after 2 s: "gemini did not accept the API key …" | 200 `failed` | The same | Pass |
| 5d | Wrong Gemini key. Google answers with 400, not 401 | "The AI provider (gemini) returned an error." Quick mode: "The AI provider refused the request." | 200 `failed` | Say that the key is wrong | **Fail** |
| 5e | AI never answers | "Running 0%" for 9 min 5 s, then "overloaded or not responding". Meanwhile it takes one of the 2 places. Quick mode: 2.5 min | 200 `running` | Say so within a minute, and free the place | **Fail** |
| 6 | User's own API key is invalid or used up | Users cannot add a key yet (B1). Nearest case: a provider without a key fails at once with "The agent engine has no API key for openai." | 200 `failed` | A message about the user's key | Not testable yet |
| 7a | Website refuses access (403) or shows a CAPTCHA | Task fails after 2 s with the reason the AI gives, and "Run again" | 200 `failed` | The same | Partly tested: the AI's part was simulated |
| 7b | Website never answers, or never finishes loading | After 30 to 40 s the log says "The start page did not open. The page took too long to load." and the agents go on without it. Until then, nothing | 200 | A first message within seconds, and that reason in the failure message | **Fail** |
| 8a | Many steps past the time limit | Stops about 2 s after the limit, but ends as "Completed", "Partly verified". The time limit is not mentioned at the top | 200 `completed` | "Failed: time limit reached", with what was found so far | **Fail** |
| 8b | One slow step past the time limit | Not interrupted: 50 s with a limit of 30 s. Also "Completed" | 200 `completed` | Stop at the limit | **Fail** |
| 9 | 20 users start at once | All 20 were accepted within about 1 s and completed, never more than 2 at a time. But the page only says "Queued" and "Waiting for the first event." | 201 for all | Show the place in line | **Fail** |
| 10 | Schedule is due while the engine is off | Up to 6 hours late: runs once when the engine is back. Later: skipped, with a note. While it is off, the page shows a "Next" time in the past without a reason | 200 | Run once when it is back, however late, and say why it waits | **Fail** |
| 11a | Password reset, mail server down | "… a link to choose a new password is on its way." It never arrives and is not tried again | 200 | Try again, and tell the user what to do if nothing arrives | **Fail** |
| 11b | Mail about a scheduled task, mail server down | Kept, and sent once the server was back. According to the code it is given up after 6 tries, about an hour | 200 | The same | Pass |
| 12 | Tab closed during a run, then opened again | Overview lists the task, and its page shows everything up to now and goes on live | 200 | The same | Pass |

No scenario showed a stack trace or a blank page. Every API error was JSON with a code and a message.

## Run them again

Needs Docker, about 3 GB of free memory, and ports 3300, 6479, 8101, 8102, 8196 to 8199 and 27317.

```bash
docker compose build agent && npm run build
node tests/failures/stack.mjs                  # wait for READY, keep it running
node tests/failures/run.mjs parallel           # in a second terminal
```

The groups are `smoke`, `never`, `parallel`, `spike`, `engine`, `quick`, `lost`, `crash`, `web`, `database`, `schedule` and `email`. Run one group at a time, because most of them switch something off for everyone. Each takes up to 4 minutes. Results and pictures are written to `test-results/failures/`. Stop the copy with Ctrl+C.

Every check prints PASS or FAIL, and the command ends with exit code 1 if one fails.
