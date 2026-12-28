// Checks failure scenarios against the running stack, and ends with exit code 1 if one fails:  node tests/failures/run.mjs <group> [group …]
// Groups: smoke, asleep, never, parallel, spike, engine, quick, lost, crash, web, database, schedule, email. Only "parallel" and "smoke" may run next to others.
import { writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { Notification, Task, Workflow } from "../../models/index.js";
import { NAMES, PORTS, SITE, WEB } from "./env.mjs";
import { closeBrowser, connect, control, docker, OUT, pause, person, see, until } from "./tools.mjs";

const RUN = Date.now().toString(36); // the mocks remember the calls of earlier runs
const log = [];
/** Records what was seen. `checks`: what has to be true. The details are only printed when something is wrong. */
function note(scenario, facts, checks = {}) {
  const failed = Object.keys(checks).filter((name) => !checks[name]);
  log.push({ scenario, checks, ...facts });
  for (const name of Object.keys(checks)) console.log(`${checks[name] ? "PASS" : "FAIL"}  ${scenario}: ${name}`);
  if (!failed.length) return;
  process.exitCode = 1;
  console.log(JSON.stringify(facts, null, 1));
}
const failedWith = (task, text) => task?.status === "failed" && task.error.message.includes(text);
const ended = (t) => ["completed", "failed", "cancelled"].includes(t?.status);
const brief = (t) => t && { status: t.status, mode: t.mode, error: t.error, dispatchError: t.dispatchError, action: t.currentAction, progress: t.progress };
const dash = (id) => `${WEB}/dashboard/tasks/${id}`;
const set = (values) => control(`/set?${new URLSearchParams(values)}`);
const engineReady = () => until("engine", async () => (await fetch(`http://127.0.0.1:${PORTS.engineA}/health`)).ok, 40_000);

/** Starts one marked task and reports how it ends and what the page shows. */
async function one(name, marker, { url = `${SITE}/shop`, preferences, wait = 110_000, expect } = {}) {
  const p = await person(preferences);
  const id = `${name.replace(/\W+/g, "-")}-${RUN}`;
  const started = await p.start(`List the bikes with prices [id=${id}] ${marker}`, url);
  if (started.status !== 201) return note(name, { start: started }, { "task was accepted": false });
  const taskId = started.json.data.id;
  const tab = await p.page();
  await tab.goto(dash(taskId));
  const end = await until(name, async () => { const d = await p.task(taskId); return ended(d.task) && d; }, wait, 1000);
  await pause(2500);
  const calls = (await control()).calls[id] ?? [];
  const ui = await see(tab, id);
  const task = end.value?.task ?? (await p.task(taskId)).task;
  note(name, { workedFor: end.value ? (new Date(end.value.task.finishedAt) - new Date(end.value.task.startedAt)) / 1000 : null, endedAfter: end.value ? end.seconds : `not ended after ${end.seconds}s`, task: brief(end.value?.task ?? (await p.task(taskId)).task), verification: end.value?.task.verification,
    aiCalls: calls.map((c) => `${c.kind}@${((c.at - calls[0].at) / 1000).toFixed(1)}`).slice(0, 12).join(" "), aiCallCount: calls.length, ui }, expect({ task, ui, calls: calls.length, seconds: end.seconds, events: (await p.api(`/tasks/${taskId}/events?limit=200`)).json.data, result: (await p.task(taskId)).result }));
  await tab.context().close();
}

const slowSite = ({ task, events }) => ({
  "failure names the start page": failedWith(task, "start page did not open: The page took too long"),
  "said early what it opens": events.some((e) => e.message.includes("Opening host.docker.internal")),
});
const timeUp = ({ task }) => ({ "failed because of the time limit": task.error?.code === "TIME_LIMIT", "stopped in time": new Date(task.finishedAt) - new Date(task.startedAt) < 40_000 });

/** The second engine reports its own capacity and signs of life, which would hide what happens to the first. */
async function withoutSecondEngine(work) {
  await docker("stop", "-t", "2", NAMES.engineB);
  await until("report of the first engine", async () => (await (await fetch(`${WEB}/api/health`)).json()).parts.worker.capacity === 2, 70_000);
  try {
    await work();
  } finally {
    await docker("start", NAMES.engineB);
  }
}

/** More pages at once would only measure how fast this computer is. */
async function fewAtATime(jobs, limit = 5) {
  const line = [...jobs];
  await Promise.all(Array.from({ length: limit }, async () => { while (line.length) await line.shift()(); }));
}

const groups = {
  never: () => one("7 site never answers", "[obstacle]", { url: `${SITE}/never`, expect: slowSite }),

  smoke: () => one("0 normal task", "", { expect: ({ task }) => ({ "completed and verified": task.status === "completed" && task.verification === "passed" }) }),

  parallel: () => fewAtATime([
    () => one("5 AI 429", "[ai=429]", { expect: ({ task, calls, ui }) => ({ "tried 4 times, then says so": calls === 4 && failedWith(task, "AI limit"), "can be tried again": ui.buttons.includes("Retry") }) }),
    () => one("5 AI 429 once", "[engine=b] [ai=once429]", { expect: ({ task, events }) => ({ completed: task.status === "completed", "told the user": events.some((e) => e.message.includes("AI limit")) }) }),
    () => one("5 AI 401", "[engine=b] [ai=401]", { expect: ({ task, calls }) => ({ "one try, clear reason": calls === 1 && failedWith(task, "did not accept WebPilot's API key") }) }),
    () => one("5 AI wrong Gemini key", "[engine=b] [ai=badkey]", { expect: ({ task, calls }) => ({ "one try, clear reason": calls === 1 && failedWith(task, "did not accept WebPilot's API key") }) }),
    () => one("5 AI 500", "[engine=b] [ai=500]", { expect: ({ task, calls }) => ({ "tried 3 times, then says so": calls === 3 && failedWith(task, "overloaded") }) }),
    () => one("5 AI never answers", "[ai=hang]", { expect: ({ task, events, seconds }) => ({ "ends within 100 s with a reason": seconds < 100 && failedWith(task, "did not answer in time"), "says after 20 s that the AI is slow": events.some((e) => e.message.includes("AI is slow")) }) }),
    () => one("6 provider without a key", "[engine=b]", { preferences: { provider: "openai" }, expect: ({ task }) => ({ "fails with a reason": failedWith(task, "no API key") }) }),
    () => one("7 site refuses 403", "[engine=b] [obstacle]", { url: `${SITE}/blocked`, expect: ({ task }) => ({ "gives the reason": failedWith(task, "refused access") }) }),
    () => one("7 CAPTCHA", "[engine=b] [obstacle]", { url: `${SITE}/captcha`, expect: ({ task }) => ({ "gives the reason": failedWith(task, "CAPTCHA") }) }),
    () => groups.never(),
    () => one("7 page never finishes loading", "[engine=b] [obstacle]", { url: `${SITE}/drip`, expect: ({ task, events }) => ({ "ends": ended(task), "said early what it opens": events.some((e) => e.message.includes("Opening host.docker.internal")) }) }),
    () => one("8 many steps past the limit (30s)", "[engine=b] [loop]", { expect: timeUp }),
    () => one("8 one slow step past the limit (30s)", "[engine=b] [loop] [slow=45]", { expect: timeUp }),
    closedTab,
  ]),

  spike: () => withoutSecondEngine(async () => {
    const run = Date.now().toString(36);
    const mine = new RegExp(`\\[id=spike-${run}-`);
    const people = await Promise.all(Array.from({ length: 20 }, () => person()));
    const starts = await Promise.all(people.map((p, i) => p.start(`List the bikes with prices [id=spike-${run}-${i}] [slow=1]`, `${SITE}/shop`)));
    const began = Date.now();
    const last = await people[19].page();
    await last.goto(dash(starts[19].json.data?.id));
    await pause(3000);
    const early = await see(last, "9-waiting");
    const done = await until("spike", async () => {
      const tasks = await Task.find({ prompt: mine }).select("status").lean();
      return tasks.filter(ended).length === 20 && tasks;
    }, 240_000, 1000);
    const tasks = await Task.find({ prompt: mine }).select("status startedAt finishedAt createdAt").lean();
    const most = Math.max(...tasks.map((t) => tasks.filter((o) => o.startedAt <= t.startedAt && o.finishedAt > t.startedAt).length)); // by the engine's own clock
    const waits = tasks.map((t) => Math.round((t.startedAt - t.createdAt) / 1000)).sort((a, b) => a - b);
    note("9 twenty at once", { startCodes: starts.map((s) => s.status).join(" "), slowestStart: Math.max(...starts.map((s) => s.seconds)), allDoneAfter: done.value ? (Date.now() - began) / 1000 : "not all done", mostAtOnce: most,
      results: Object.entries(Object.groupBy(tasks, (t) => t.status)).map(([k, v]) => `${k}: ${v.length}`), waits, uiWhileWaiting: early }, { "all accepted": starts.every((s) => s.status === 201), "all completed": tasks.every((t) => t.status === "completed"), "at most 2 at once": most <= 2, "shows the place in line": /Number \d+ in line\. 2 tasks run at the same time\./.test(early.text) });
  }),

  /** The engine stops: before a task starts, while it waits in line, and in the middle of it. */
  engine: () => withoutSecondEngine(async () => {
    const running = await person();
    const mid = (await running.start("List the bikes with prices [id=mid] [slow=20]", `${SITE}/shop`)).json.data.id;
    const second = (await running.start("List the bikes with prices [id=mid2] [slow=20]", `${SITE}/shop`)).json.data.id;
    const waiting = (await running.start("List the bikes with prices [id=line]", `${SITE}/shop`)).json.data.id;
    const tab = await running.page();
    await tab.goto(dash(mid));
    await until("running", async () => (await running.task(mid)).task.status === "running" && (await running.task(mid)).task.progress >= 5, 30_000);
    await pause(3000);
    await docker("kill", NAMES.engineA); // like a laptop that loses power
    const killed = Date.now();

    const [quick, click, health] = await Promise.all([person(), person(), running.api("/health")]);
    const started = await Promise.all([
      quick.start("What is the title of this page? [id=quick]", "https://www.iana.org/help/example-domains"),
      click.start("Press the button on this page [id=click] [click]", "https://example.com/"),
    ]);
    await set({ tunnel: "hang" });
    const slow = await person();
    const hung = await slow.start("Press the button on this page [id=hang] [click]", "https://example.com/");
    await set({ tunnel: "offline" });
    note("1 engine down: health and start", { health, quickStart: { status: started[0].status, seconds: started[0].seconds, task: brief(started[0].json.data) }, clickStart: { status: started[1].status, seconds: started[1].seconds }, tunnelHangs: { status: hung.status, seconds: hung.seconds } }, { "task was accepted": started.every((s) => s.status === 201) && hung.status === 201, "a tunnel that hangs costs less than 5 s": hung.seconds < 5 });
    const quickEnd = await until("quick", async () => { const d = await quick.task(started[0].json.data.id); return ended(d.task) && d; }, 30_000);
    await until("click", async () => (await click.task(started[1].json.data.id)).task.status === "pending", 20_000);
    const clickTab = await click.page();
    await clickTab.goto(dash(started[1].json.data.id));
    const compose = await click.page();
    await compose.goto(`${WEB}/dashboard/command`);
    await pause(2500);
    note("1 engine down: reading task", { seconds: quickEnd.seconds, task: brief(quickEnd.value?.task) }, { "done in Quick mode": quickEnd.value?.task.status === "completed" });
    const needs = await see(clickTab, "1-needs-browser");
    note("1 engine down: task that needs the browser", { task: brief((await click.task(started[1].json.data.id)).task), ui: needs }, { "says that it is on hold": needs.text.includes("On hold: the task runner is offline"), "can be sent again": needs.buttons.includes("Send again") });
    const composing = await see(compose, "1-new-task");
    const report = (await quick.api("/health")).json;
    note("1 engine down: New task page", { ui: composing, report }, { "shows the banner": composing.text.includes("Task runner is offline."), "health report says so": report.status === "degraded" && report.parts.worker.status === "down" });

    await Promise.all(["429", "401", "badkey", "500", "hang"].map((ai) => one(`5 Quick mode AI ${ai}`, `[ai=${ai}]`, { url: "https://example.com/", wait: 75_000, expect: ({ task }) => ({ "fails with a reason": failedWith(task, { 429: "AI limit", 401: "API key", badkey: "API key" }[ai] ?? "overloaded or not answering") }) })));
    await pause(Math.max(0, 45_000 - (Date.now() - killed)));
    const stuck = await see(tab, "1-mid-task");
    note("1 engine killed mid-task, 45 s later", { task: brief((await running.task(mid)).task), ui: stuck }, { "says that the runner went offline": stuck.text.includes("The task runner went offline. This task goes on") });
    const [cancelRunning, cancelQueued] = [await running.api(`/tasks/${second}/cancel`, { method: "POST" }), await running.api(`/tasks/${waiting}/cancel`, { method: "POST" })];
    const fourth = await running.start("Another task [id=fourth]", "https://example.com/");
    note("1 cancel while the engine is down", { cancelRunning, cancelQueued, startAnother: { status: fourth.status, json: fourth.json } }, { "both are cancelled": [cancelRunning, cancelQueued].every((r) => r.status === 200 && r.json.data.status === "cancelled"), "a new task can start": fourth.status === 201 });

    // A task that waited for more than a day.
    const old = started[1].json.data.id;
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(old) }, { $set: { createdAt: new Date(Date.now() - 25 * 3_600_000), updatedAt: new Date(Date.now() - 25 * 3_600_000) } });
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(hung.json.data.id) }, { $set: { updatedAt: new Date(Date.now() - 120_000) } });
    await set({ tunnel: "pass" });
    await docker("start", NAMES.engineA);
    const back = Date.now();
    await engineReady();
    const resumed = await until("resume", async () => { const d = await Promise.all([mid, second, waiting].map((id) => running.task(id))); return d.every((x) => ended(x.task)) && d; }, 170_000, 1000);
    const resent = await until("resent", async () => { const t = (await slow.task(hung.json.data.id)).task; return ended(t) && t; }, 60_000);
    await clickTab.reload();
    await pause(2500);
    note("1 engine back", { afterSeconds: (Date.now() - back) / 1000, running: brief((await running.task(mid)).task), runningToo: brief((await running.task(second)).task), queued: brief((await running.task(waiting)).task), allEnded: !!resumed.value, sentAgainByItself: brief(resent.value) }, { "the interrupted task completed": (await running.task(mid)).task.status === "completed", "cancelled tasks stay cancelled": (await running.task(second)).task.status === "cancelled" && (await running.task(waiting)).task.status === "cancelled", "the waiting task started by itself": resent.value?.status === "completed" });
    const dayOld = (await click.task(old)).task;
    note("1 waiting task older than a day", { task: brief(dayOld), ui: await see(clickTab, "1-older-than-a-day") }, { "ended with a reason": failedWith(dayOld, "never started") });
  }),

  /** The engine's host sleeps when idle. The first call wakes it. */
  async asleep() {
    const p = await person();
    await set({ tunnel: "asleep" });
    const id = (await p.start(`List the bikes with prices [id=asleep-${RUN}] [click]`, `${SITE}/shop`)).json.data.id;
    const tab = await p.page();
    await tab.goto(dash(id));
    await tab.getByText("Waking up").waitFor({ timeout: 10_000 }).catch(() => {});
    const ui = await see(tab, "13-asleep");
    const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 60_000);
    note("13 host asleep", { ui, endedAfter: end.seconds, task: brief(end.value?.task) }, { "says that it is waking up": ui.text.includes("Waking up the task runner… This takes about 30 seconds."), "the task then completed by itself": end.value?.task.status === "completed" });
  },

  /** Quick mode takes over a reading task. */
  async quick() {
    await set({ tunnel: "offline" });
    await one("1 Quick mode reads a page", "", { url: "https://www.iana.org/help/example-domains", wait: 40_000, expect: ({ task }) => ({ "done in Quick mode": task.status === "completed" && task.mode === "quick" }) });
    await set({ tunnel: "pass" });
  },

  /** Redis forgets a running task, as it does 3 days after the start. */
  async lost() {
    const p = await person();
    const id = (await p.start("List the bikes with prices [id=lost] [slow=15]", `${SITE}/shop`)).json.data.id;
    await until("running", async () => (await p.task(id)).task.status === "running", 30_000);
    await docker("kill", NAMES.engineA);
    await docker("exec", NAMES.redis, "redis-cli", "-n", "0", "flushdb");
    await docker("start", NAMES.engineA);
    await engineReady();
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { updatedAt: new Date(Date.now() - 240_000) } }); // silent for 4 minutes
    await pause(40_000); // more than one scheduler call
    const tab = await p.page();
    await tab.goto(dash(id));
    await pause(2500);
    const { task } = await p.task(id);
    note("1 queue forgot a running task", { task: brief(task), ui: await see(tab, "1-lost") }, { "ended with a reason": failedWith(task, "lost this task") });
  },

  async crash() {
    for (const [name, pattern] of [["page process", "type=renderer"], ["whole browser", "chrom"]]) {
      const p = await person();
      const marker = `crash-${name.split(" ")[0]}-${RUN}`;
      const id = (await p.start(`List the bikes with prices [id=${marker}] [slow=6]`, `${SITE}/shop`)).json.data.id;
      const tab = await p.page();
      await tab.goto(dash(id));
      await until("deciding", async () => (await control()).calls[marker]?.some((c) => c.kind === "Decision"), 30_000);
      await pause(1000);
      const killed = await docker("exec", NAMES.engineA, "sh", "-c", `for f in /proc/[0-9]*/cmdline; do p=${"$"}{f#/proc/}; p=${"$"}{p%/cmdline}; [ $p != $$ ] && grep -qa -e "${pattern}" $f && kill -9 $p; done; true`).then(() => "killed", (e) => e.message);
      const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 100_000);
      await pause(2500);
      const events = (await p.api(`/tasks/${id}/events?limit=200`)).json.data.filter((e) => e.type === "error" || e.type === "status").map((e) => `${e.type}: ${e.message} ${e.payload.detail ?? ""}`);
      note(`2 Chromium crash: ${name}`, { killed, endedAfter: end.seconds, task: brief((end.value ?? (await p.task(id))).task), events, ui: await see(tab, marker) }, { "went on in a new browser and completed": end.value?.task.status === "completed", "told the user": events.some((e) => e.includes("The browser crashed. Going on in a new one")) });
    }
  },

  /** The web app itself is gone while a page is open and a task runs. */
  async web() {
    const p = await person();
    const id = (await p.start("List the bikes with prices [id=web] [slow=8]", `${SITE}/shop`)).json.data.id;
    const [task, compose] = [await p.page(), await p.page()];
    await task.goto(dash(id));
    await compose.goto(`${WEB}/dashboard/command`);
    await until("running", async () => (await p.task(id)).task.status === "running", 30_000);
    await control("/web/stop");
    await pause(4000);
    await compose.getByLabel("What should be done?").fill("List the bikes with prices");
    await compose.getByRole("button", { name: "Start task" }).click();
    await pause(1500);
    const [taskPage, newTask, typed] = [await see(task, "3-task"), await see(compose, "3-new-task"), await compose.getByLabel("What should be done?").inputValue()];
    note("3 web API down, page open", { taskPage, newTask, typed }, { "says so": taskPage.alerts.some((a) => a.includes("Can't reach the server")), "keeps the typed text": typed === "List the bikes with prices" });
    await pause(12_000); // the task finishes meanwhile
    await control("/web/start");
    const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 90_000);
    await pause(3000);
    note("3 web API back", { endedAfter: end.seconds, task: brief(end.value?.task), ui: await see(task, "3-task-back") }, { "the task completed": end.value?.task.status === "completed" });
  },

  async database() {
    for (const [name, off, on] of [["refuses", ["stop", "-t", "1"], ["start"]], ["does not answer", ["pause"], ["unpause"]]]) {
      const p = await person();
      const marker = `db-${off[0]}`;
      const id = (await p.start(`List the bikes with prices [id=${marker}] [slow=5]`, `${SITE}/shop`)).json.data.id;
      const [task, fresh, compose] = [await p.page(), await p.page(), await p.page()];
      await task.goto(dash(id));
      await compose.goto(`${WEB}/dashboard/command`);
      await until("running", async () => (await p.task(id)).task.status === "running", 30_000);
      await docker(...off, NAMES.mongo);
      const began = Date.now();
      await compose.getByLabel("What should be done?").fill("List the bikes with prices");
      await compose.getByRole("button", { name: "Start task" }).click();
      const load = fresh.goto(`${WEB}/dashboard`, { timeout: 45_000 }).then((r) => ({ status: r.status(), seconds: (Date.now() - began) / 1000 }), (e) => ({ error: e.message.split("\n")[0] }));
      const [health, list, start, opened] = await Promise.all([p.api("/health", { timeout: 45_000 }), p.api("/tasks", { timeout: 45_000 }), p.start("Another one please", null), load]);
      await pause(1500);
      note(`4 database ${name}`, { health, list, start, openDashboard: opened, dashboard: await see(fresh, `4-${marker}-dashboard`), taskPage: await see(task, `4-${marker}-task`), newTask: await see(compose, `4-${marker}-new`) }, {
        "API answers within 10 s with a clear message": [list, start].every((r) => r.status === 503 && r.json.error === "DATABASE_UNAVAILABLE" && r.json.message.includes("database") && r.seconds < 10),
        "health answers 503 within 10 s": health.status === 503 && health.seconds < 10, "pages answer within 12 s": opened.seconds < 12,
      });
      await docker(...on, NAMES.mongo);
      const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 100_000);
      note(`4 database back (${name})`, { endedAfter: end.seconds, task: brief(end.value?.task) }, { "the task completed": end.value?.task.status === "completed" });
    }
  },

  /** Schedules that were due while the engine was off. */
  async schedule() {
    const p = await person();
    await docker("stop", "-t", "2", NAMES.engineA);
    await docker("stop", "-t", "2", NAMES.engineB); // it also calls the scheduler
    const make = (name, late, days = [0, 1, 2, 3, 4, 5, 6]) => {
      const due = new Date(Date.now() - late * 3_600_000);
      return Workflow.create({ user: p.id, name, promptTemplate: `List the bikes with prices [id=${name.replaceAll(" ", "-")}]`, startUrl: `${SITE}/shop`, schedule: { days, time: due.toISOString().slice(11, 16), timezone: "UTC", nextRunAt: due, checkAt: due } });
    };
    await Promise.all([make("one hour late", 1), make("seven hours late", 7), make("three days late", 73)]);
    const tab = await p.page();
    await tab.goto(`${WEB}/dashboard/workflows`);
    await pause(2500);
    const off = await see(tab, "10-off");
    note("10 schedule due, engine off", { ui: off }, { "says why it waits": off.text.includes("Runs once when the task runner is back.") });
    await Promise.all([docker("start", NAMES.engineA), docker("start", NAMES.engineB)]);
    await engineReady();
    await until("ran", async () => (await Task.countDocuments({ user: p.id, status: "completed" })) === 3, 80_000);
    await pause(35_000); // one more scheduler call: nothing may start twice
    await tab.reload();
    await pause(2500);
    const flows = await Workflow.find({ user: p.id }).lean();
    const ran = await Task.find({ user: p.id }).select("status").lean();
    note("10 engine back", { tasks: (await Task.find({ user: p.id }).lean()).map((t) => `${t.title}: ${t.status}`), workflows: flows.map((w) => `${w.name}: next ${w.schedule.nextRunAt.toISOString()}, note: ${w.schedule.lastError}`), ui: await see(tab, "10-back") }, { "each ran exactly once, however late": ran.length === 3 && ran.every((t) => t.status === "completed"), "all are planned again": flows.every((w) => w.schedule.nextRunAt > new Date() && !w.schedule.lastError) });
  },

  async email() {
    await set({ smtp: "down" });
    const p = await person();
    const tab = await p.page();
    await tab.context().clearCookies();
    await tab.goto(`${WEB}/forgot-password`);
    await tab.getByLabel("Email").fill(p.email);
    await tab.getByRole("button", { name: "Send link" }).click();
    await pause(3000);
    const told = (await tab.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400);
    await pause(18_000); // all tries are used up
    const again = await p.api("/auth/forgot-password", { method: "POST", body: { email: p.email } });
    note("11 password reset, mail server down", { told, again }, { "says what to do if nothing arrives": told.includes("send it again"), "the next request says that emails cannot be sent": again.status === 503 && again.json.error === "EMAIL_UNAVAILABLE" });

    const due = new Date(Date.now() - 60_000);
    await Workflow.create({ user: p.id, name: "Mail test", promptTemplate: "List the bikes with prices [id=mail]", startUrl: `${SITE}/shop`, schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "09:00", timezone: "UTC", nextRunAt: due, checkAt: due } });
    const mail = await until("mail", () => Notification.findOne({ user: p.id, attempts: { $gte: 1 } }).lean(), 80_000);
    const task = await Task.findOne({ user: p.id }).lean();
    const signedIn = await p.page();
    await signedIn.goto(dash(task._id));
    await pause(2500);
    note("11 scheduled task, mail server down", { task: task.status, mail: mail.value && { subject: mail.value.subject, attempts: mail.value.attempts, sentAt: mail.value.sentAt, nextTryInSeconds: Math.round((mail.value.nextTryAt - Date.now()) / 1000) }, ui: await see(signedIn, "11-task") }, { "kept for another try": mail.value?.sentAt == null && mail.value?.attempts >= 1 });
    await set({ smtp: "ok" });
    await Notification.updateOne({ user: p.id }, { nextTryAt: new Date() }); // do not wait for the real pause
    const sent = await until("sent", async () => (await Notification.findOne({ user: p.id, sentAt: { $ne: null } }).lean()), 70_000);
    note("11 mail server back", { sent: !!sent.value, seconds: sent.seconds, received: (await control()).mails.map((m) => m.match(/^Subject: .*/m)?.[0]) }, { "sent by itself": !!sent.value });
  },
};

/** The user closes the tab in the middle of a run and comes back. */
async function closedTab() {
  const p = await person();
  const id = (await p.start("List the bikes with prices [id=tab] [engine=b] [slow=6]", `${SITE}/shop`)).json.data.id;
  const first = await p.page();
  await first.goto(dash(id));
  await until("running", async () => (await p.task(id)).task.status === "running", 50_000);
  await pause(2000);
  const before = await see(first, "12-before");
  await first.context().close();
  await pause(3000);
  const again = await p.page();
  await again.goto(`${WEB}/dashboard`);
  await pause(2000);
  const overview = await see(again, "12-overview");
  await again.goto(dash(id));
  await pause(2000);
  const back = await see(again, "12-back");
  await until("end", async () => ended((await p.task(id)).task), 60_000);
  await pause(2500);
  const last = await see(again, "12-end");
  note("12 tab closed during a run", { before: before.text, overview: overview.text, back: back.text, end: last.text }, { "listed on the overview": overview.text.includes("Running now"), "goes on live": back.text.includes("Running") && last.text.includes("Completed") });
}

const chosen = process.argv.slice(2);
await connect();
for (const name of chosen) {
  try {
    await groups[name]();
  } catch (error) {
    note(`${name} group`, { error: error.stack }, { "ran to the end": false });
  }
}
writeFileSync(`${OUT}/${chosen.join("-")}.json`, JSON.stringify(log, null, 2));
await closeBrowser();
await mongoose.disconnect();
process.exit(); // connections to stopped parts may still be open
