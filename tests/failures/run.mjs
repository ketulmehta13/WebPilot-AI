// Runs failure scenarios against the running stack:  node tests/failures/run.mjs <group> [group …]
// Groups: smoke, parallel, spike, engine, quick, lost, crash, web, database, schedule, email. Only "parallel" and "smoke" may run next to others.
import { writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { Notification, Task, Workflow } from "../../models/index.js";
import { NAMES, PORTS, SITE, WEB } from "./env.mjs";
import { closeBrowser, connect, control, docker, OUT, pause, person, see, until } from "./tools.mjs";

const log = [];
const note = (scenario, facts) => { log.push({ scenario, ...facts }); console.log(`\n## ${scenario}\n${JSON.stringify(facts, null, 1)}`); };
const ended = (t) => ["completed", "failed", "cancelled"].includes(t?.status);
const brief = (t) => t && { status: t.status, mode: t.mode, error: t.error, dispatchError: t.dispatchError, action: t.currentAction, progress: t.progress };
const dash = (id) => `${WEB}/dashboard/tasks/${id}`;
const set = (values) => control(`/set?${new URLSearchParams(values)}`);
const engineReady = () => until("engine", async () => (await fetch(`http://127.0.0.1:${PORTS.engineA}/health`)).ok, 40_000);

/** Starts one marked task and reports how it ends and what the page shows. */
async function one(name, marker, { url = `${SITE}/shop`, preferences, wait = 110_000 } = {}) {
  const p = await person(preferences);
  const id = name.replace(/\W+/g, "-");
  const started = await p.start(`List the bikes with prices [id=${id}] ${marker}`, url);
  if (started.status !== 201) return note(name, { start: started });
  const taskId = started.json.data.id;
  const tab = await p.page();
  await tab.goto(dash(taskId));
  const end = await until(name, async () => { const d = await p.task(taskId); return ended(d.task) && d; }, wait, 1000);
  await pause(2500);
  const calls = (await control()).calls[id] ?? [];
  note(name, { workedFor: end.value ? (new Date(end.value.task.finishedAt) - new Date(end.value.task.startedAt)) / 1000 : null, endedAfter: end.value ? end.seconds : `not ended after ${end.seconds}s`, task: brief(end.value?.task ?? (await p.task(taskId)).task), verification: end.value?.task.verification,
    aiCalls: calls.map((c) => `${c.kind}@${((c.at - calls[0].at) / 1000).toFixed(1)}`).slice(0, 12).join(" "), aiCallCount: calls.length, ui: await see(tab, id) });
  await tab.context().close();
}

const groups = {
  smoke: () => one("0 normal task", ""),

  parallel: () => Promise.all([
    one("5 AI 429", "[engine=b] [ai=429]"),
    one("5 AI 429 once", "[engine=b] [ai=once429]"),
    one("5 AI 401", "[engine=b] [ai=401]"),
    one("5 AI wrong Gemini key", "[engine=b] [ai=badkey]"),
    one("5 AI 500", "[engine=b] [ai=500]"),
    one("5 AI never answers", "[ai=hang]"),
    one("6 provider without a key", "[engine=b]", { preferences: { provider: "openai" } }),
    one("7 site refuses 403", "[engine=b] [obstacle]", { url: `${SITE}/blocked` }),
    one("7 CAPTCHA", "[engine=b] [obstacle]", { url: `${SITE}/captcha` }),
    one("7 site never answers", "[engine=b] [obstacle]", { url: `${SITE}/never` }),
    one("7 page never finishes loading", "[engine=b] [obstacle]", { url: `${SITE}/drip` }),
    one("8 many steps past the limit (30s)", "[engine=b] [loop]", {}),
    one("8 one slow step past the limit (30s)", "[engine=b] [loop] [slow=45]", {}),
    closedTab(),
  ]),

  async spike() {
    const run = Date.now().toString(36);
    const mine = new RegExp(`\\[id=spike-${run}-`);
    const people = await Promise.all(Array.from({ length: 20 }, () => person()));
    const starts = await Promise.all(people.map((p, i) => p.start(`List the bikes with prices [id=spike-${run}-${i}] [slow=1]`, `${SITE}/shop`)));
    const began = Date.now();
    const last = await people[19].page();
    await last.goto(dash(starts[19].json.data?.id));
    await pause(3000);
    const early = await see(last, "9-waiting");
    let most = 0;
    const done = await until("spike", async () => {
      const tasks = await Task.find({ prompt: mine }).select("status").lean();
      most = Math.max(most, tasks.filter((t) => t.status === "running").length);
      return tasks.filter(ended).length === 20 && tasks;
    }, 240_000, 1000);
    const tasks = await Task.find({ prompt: mine }).select("status startedAt createdAt").lean();
    const waits = tasks.map((t) => Math.round((t.startedAt - t.createdAt) / 1000)).sort((a, b) => a - b);
    note("9 twenty at once", { startCodes: starts.map((s) => s.status).join(" "), slowestStart: Math.max(...starts.map((s) => s.seconds)), allDoneAfter: done.value ? (Date.now() - began) / 1000 : "not all done", mostAtOnce: most,
      results: Object.entries(Object.groupBy(tasks, (t) => t.status)).map(([k, v]) => `${k}: ${v.length}`), waits, uiWhileWaiting: early });
  },

  /** The engine stops: before a task starts, while it waits in line, and in the middle of it. */
  async engine() {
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
    note("1 engine down: health and start", { health, quickStart: { status: started[0].status, seconds: started[0].seconds, task: brief(started[0].json.data) }, clickStart: { status: started[1].status, seconds: started[1].seconds }, tunnelHangs: { status: hung.status, seconds: hung.seconds } });
    const quickEnd = await until("quick", async () => { const d = await quick.task(started[0].json.data.id); return ended(d.task) && d; }, 30_000);
    await until("click", async () => (await click.task(started[1].json.data.id)).task.status === "pending", 20_000);
    const clickTab = await click.page();
    await clickTab.goto(dash(started[1].json.data.id));
    const compose = await click.page();
    await compose.goto(`${WEB}/dashboard/command`);
    await pause(2500);
    note("1 engine down: reading task", { seconds: quickEnd.seconds, task: brief(quickEnd.value?.task) });
    note("1 engine down: task that needs the browser", { task: brief((await click.task(started[1].json.data.id)).task), ui: await see(clickTab, "1-needs-browser") });
    note("1 engine down: New task page", { ui: await see(compose, "1-new-task") });

    await Promise.all(["429", "401", "badkey", "500", "hang"].map((ai) => one(`5 Quick mode AI ${ai}`, `[ai=${ai}]`, { url: "https://example.com/", wait: ai === "hang" ? 40_000 : 30_000 })));
    await pause(Math.max(0, 45_000 - (Date.now() - killed)));
    note("1 engine killed mid-task, 45 s later", { task: brief((await running.task(mid)).task), ui: await see(tab, "1-mid-task") });
    const fourth = await running.start("Another task [id=fourth]", "https://example.com/");
    note("1 cancel while the engine is down", { cancelRunning: await running.api(`/tasks/${second}/cancel`, { method: "POST" }), cancelQueued: await running.api(`/tasks/${waiting}/cancel`, { method: "POST" }), startAnother: { status: fourth.status, json: fourth.json } });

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
    note("1 engine back", { afterSeconds: (Date.now() - back) / 1000, running: brief((await running.task(mid)).task), runningToo: brief((await running.task(second)).task), queued: brief((await running.task(waiting)).task), allEnded: !!resumed.value, sentAgainByItself: brief(resent.value) });
    note("1 waiting task older than a day", { task: brief((await click.task(old)).task), ui: await see(clickTab, "1-older-than-a-day") });
  },

  /** Quick mode takes over a reading task. */
  async quick() {
    await set({ tunnel: "offline" });
    await one("1 Quick mode reads a page", "", { url: "https://www.iana.org/help/example-domains", wait: 40_000 });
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
    await pause(40_000); // more than one scheduler call
    const tab = await p.page();
    await tab.goto(dash(id));
    await pause(2500);
    note("1 queue forgot a running task", { task: brief((await p.task(id)).task), ui: await see(tab, "1-lost"), cancel: await p.api(`/tasks/${id}/cancel`, { method: "POST" }) });
  },

  async crash() {
    for (const [name, pattern] of [["page process", "type=renderer"], ["whole browser", "chrom"]]) {
      const p = await person();
      const marker = `crash-${name.split(" ")[0]}`;
      const id = (await p.start(`List the bikes with prices [id=${marker}] [slow=6]`, `${SITE}/shop`)).json.data.id;
      const tab = await p.page();
      await tab.goto(dash(id));
      await until("deciding", async () => (await control()).calls[marker]?.some((c) => c.kind === "Decision"), 30_000);
      await pause(1000);
      const killed = await docker("exec", NAMES.engineA, "pkill", "-9", "-f", pattern).then(() => "killed", (e) => e.message);
      const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 100_000);
      await pause(2500);
      const events = (await p.api(`/tasks/${id}/events?limit=200`)).json.data.filter((e) => e.type === "error" || e.type === "status").map((e) => `${e.type}: ${e.message} ${e.payload.detail ?? ""}`);
      note(`2 Chromium crash: ${name}`, { killed, endedAfter: end.seconds, task: brief((end.value ?? (await p.task(id))).task), events, ui: await see(tab, marker) });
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
    note("3 web API down, page open", { taskPage: await see(task, "3-task"), newTask: await see(compose, "3-new-task"), typedTextKept: await compose.getByLabel("What should be done?").inputValue() });
    await pause(12_000); // the task finishes meanwhile
    await control("/web/start");
    const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 90_000);
    await pause(3000);
    note("3 web API back", { endedAfter: end.seconds, task: brief(end.value?.task), ui: await see(task, "3-task-back") });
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
      note(`4 database ${name}`, { health, list, start, openDashboard: opened, dashboard: await see(fresh, `4-${marker}-dashboard`), taskPage: await see(task, `4-${marker}-task`), newTask: await see(compose, `4-${marker}-new`) });
      await docker(...on, NAMES.mongo);
      const end = await until("end", async () => { const d = await p.task(id); return ended(d.task) && d; }, 100_000);
      note(`4 database back (${name})`, { endedAfter: end.seconds, task: brief(end.value?.task) });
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
    note("10 schedule due, engine off", { tasks: await Task.countDocuments({ user: p.id }), ui: await see(tab, "10-off") });
    await Promise.all([docker("start", NAMES.engineA), docker("start", NAMES.engineB)]);
    await engineReady();
    await until("ran", async () => (await Task.countDocuments({ user: p.id, status: "completed" })) > 0, 80_000);
    await pause(35_000); // one more scheduler call: nothing may start twice
    await tab.reload();
    await pause(2500);
    const flows = await Workflow.find({ user: p.id }).lean();
    note("10 engine back", { tasks: (await Task.find({ user: p.id }).lean()).map((t) => `${t.title}: ${t.status}`), workflows: flows.map((w) => `${w.name}: next ${w.schedule.nextRunAt.toISOString()}, note: ${w.schedule.lastError}`), ui: await see(tab, "10-back") });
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
    note("11 password reset, mail server down", { ui: { text: (await tab.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300) } });

    const due = new Date(Date.now() - 60_000);
    await Workflow.create({ user: p.id, name: "Mail test", promptTemplate: "List the bikes with prices [id=mail]", startUrl: `${SITE}/shop`, schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "09:00", timezone: "UTC", nextRunAt: due, checkAt: due } });
    const mail = await until("mail", () => Notification.findOne({ user: p.id, attempts: { $gte: 1 } }).lean(), 80_000);
    const task = await Task.findOne({ user: p.id }).lean();
    const signedIn = await p.page();
    await signedIn.goto(dash(task._id));
    await pause(2500);
    note("11 scheduled task, mail server down", { task: task.status, mail: mail.value && { subject: mail.value.subject, attempts: mail.value.attempts, sentAt: mail.value.sentAt, nextTryInSeconds: Math.round((mail.value.nextTryAt - Date.now()) / 1000) }, ui: await see(signedIn, "11-task") });
    await set({ smtp: "ok" });
    await Notification.updateOne({ user: p.id }, { nextTryAt: new Date() }); // do not wait for the real pause
    const sent = await until("sent", async () => (await Notification.findOne({ user: p.id, sentAt: { $ne: null } }).lean()), 70_000);
    note("11 mail server back", { sent: !!sent.value, seconds: sent.seconds, received: (await control()).mails.map((m) => m.match(/^Subject: .*/m)?.[0]) });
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
  note("12 tab closed during a run", { before: before.text, overview: overview.text, back: back.text, end: (await see(again, "12-end")).text });
}

const chosen = process.argv.slice(2);
await connect();
for (const name of chosen) {
  try {
    await groups[name]();
  } catch (error) {
    note(`${name} STOPPED`, { error: error.stack });
    process.exitCode = 1;
  }
}
writeFileSync(`${OUT}/${chosen.join("-")}.json`, JSON.stringify(log, null, 2));
await closeBrowser();
await mongoose.disconnect();
