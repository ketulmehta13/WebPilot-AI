import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as agentHook } from "@/app/api/webhooks/agent/route";
import { POST as schedulerHook } from "@/app/api/webhooks/scheduler/route";
import { DELETE as unschedule, PUT as schedule } from "@/app/api/workflows/[id]/schedule/route";
import { PUT as edit } from "@/app/api/workflows/[id]/route";
import { POST as createWorkflow } from "@/app/api/workflows/route";
import { describeSchedule, nextRun } from "@/lib/schedule";
import { signatureHeaders } from "@/lib/signing";
import { Notification, Task, User, Workflow } from "@/models";
import { tick } from "@/services/schedule.service";
import { call, settled, signUp } from "../helpers";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const HOUR = 3_600_000;

describe("nextRun", () => {
  const next = (days, time, timezone, after) => nextRun({ days, time, timezone }, new Date(after)).toISOString();

  it("uses the schedule's own timezone and weekdays", () => {
    expect(next(ALL, "09:00", "Asia/Kolkata", "2026-12-25T03:29:00Z")).toBe("2026-12-25T03:30:00.000Z");
    expect(next(ALL, "09:00", "Asia/Kolkata", "2026-12-25T03:30:00Z")).toBe("2026-12-26T03:30:00.000Z");
    // Friday evening in UTC is already Saturday in Kolkata, so the next Monday is two days away there.
    expect(next([1], "00:15", "Asia/Kolkata", "2026-12-25T20:00:00Z")).toBe("2026-12-27T18:45:00.000Z");
    expect(next([5], "09:00", "UTC", "2026-12-25T09:00:00Z")).toBe("2027-01-01T09:00:00.000Z");
  });

  it("keeps the local time across clock changes and runs once a day", () => {
    expect(next(ALL, "09:00", "Europe/Berlin", "2026-03-28T12:00:00Z")).toBe("2026-03-29T07:00:00.000Z");
    expect(next(ALL, "09:00", "Europe/Berlin", "2026-10-24T12:00:00Z")).toBe("2026-10-25T08:00:00.000Z");
    for (const [time, day] of [["02:30", "2026-03-28T12:00:00Z"], ["02:30", "2026-10-24T12:00:00Z"]]) {
      const first = nextRun({ days: ALL, time, timezone: "Europe/Berlin" }, new Date(day));
      const second = nextRun({ days: ALL, time, timezone: "Europe/Berlin" }, first);
      expect(second - first).toBeGreaterThan(20 * HOUR);
      expect(second - first).toBeLessThan(28 * HOUR);
    }
  });

  it("reads naturally", () => {
    expect(describeSchedule({ days: [1, 2, 3, 4, 5], time: "09:00" })).toBe("Monday to Friday at 09:00");
    expect(describeSchedule({ days: [0, 6], time: "18:05" })).toBe("Weekends at 18:05");
    expect(describeSchedule({ days: [0, 1], time: "07:00" })).toBe("Mon, Sun at 07:00");
  });
});

describe("scheduled workflows", () => {
  let engine;
  let workflow;
  const when = { days: ALL, time: "09:00", timezone: "Asia/Kolkata", variables: { product: "bike" } };
  const save = (body = when, params = { id: workflow.id }) => call(schedule, { method: "PUT", params, body });
  const stored = () => Workflow.findById(workflow.id).lean();

  beforeEach(async () => {
    engine = vi.fn(async () => Response.json({ ok: true }, { status: 202 }));
    vi.stubGlobal("fetch", engine);
    await signUp();
    const body = { name: "Prices", promptTemplate: "Find the price of {{product}}", variables: [{ name: "product", label: "Product" }] };
    workflow = (await call(createWorkflow, { method: "POST", body })).data;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("checks the input and the owner", async () => {
    expect((await save({ ...when, variables: {} })).error.fields).toHaveProperty("product");
    for (const bad of [{ days: [] }, { days: [7] }, { time: "9am" }, { timezone: "Mars/Base" }]) expect((await save({ ...when, ...bad })).status).toBe(400);
    expect((await save()).data.schedule).toMatchObject({ time: "09:00", variables: { product: "bike" }, lastError: null });
    await signUp("intruder@example.com");
    expect((await save()).status).toBe(404);
    expect((await call(unschedule, { method: "DELETE", params: { id: workflow.id } })).status).toBe(404);
  });

  it("starts one task per occurrence, even with several ticks at once", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    await tick(new Date(due - 1000));
    expect(await Task.countDocuments()).toBe(0);
    await Promise.all([tick(due), tick(due), tick(due)]);
    await tick(new Date(due.getTime() + 60_000));
    const tasks = await Task.find().lean();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ prompt: "Find the price of bike", scheduled: true, status: "queued" });
    const { schedule: after, runCount } = await stored();
    expect(after.nextRunAt - due).toBe(24 * HOUR);
    expect(runCount).toBe(1);
  });

  it("does not start a second task when the first attempt died half way", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    await tick(due);
    await Workflow.updateOne({ _id: workflow.id }, { "schedule.nextRunAt": due, "schedule.checkAt": due });
    await tick(due);
    expect(await Task.countDocuments()).toBe(1);
  });

  it("waits while too many tasks are active, then runs", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    const { user } = await stored();
    await Task.insertMany([1, 2, 3].map((n) => ({ user, title: `t${n}`, prompt: "Something else", status: "running" })));
    await tick(due);
    expect((await stored()).schedule).toMatchObject({ nextRunAt: due, lastError: expect.stringContaining("Waiting") });
    await Task.updateMany({}, { status: "completed" });
    await tick(new Date(due.getTime() + 61_000));
    expect(await Task.countDocuments({ scheduled: true })).toBe(1);
    expect((await stored()).schedule.lastError).toBeNull();
  });

  it("makes up for days without the engine with a single run", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    const back = new Date(due.getTime() + 3 * 24 * HOUR + HOUR);
    await tick(back);
    await tick(new Date(back.getTime() + 61_000));
    expect(await Task.countDocuments()).toBe(1);
    const { schedule: after } = await stored();
    expect(after.lastError).toBeNull();
    expect(after.nextRunAt - due).toBe(4 * 24 * HOUR);
  });

  it("reports a workflow that was edited so that it can no longer run", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    const variables = [{ name: "city", label: "City" }];
    await call(edit, { method: "PUT", params: { id: workflow.id }, body: { name: "Prices", promptTemplate: "Weather in {{city}} today", variables } });
    await tick(due);
    expect((await stored()).schedule).toMatchObject({ lastError: 'Fill in "City".' });
    expect((await stored()).schedule.nextRunAt > due).toBe(true);
  });

  it("stops after the schedule is removed", async () => {
    const due = new Date((await save()).data.schedule.nextRunAt);
    expect((await call(unschedule, { method: "DELETE", params: { id: workflow.id } })).data.schedule).toBeNull();
    await tick(due);
    expect(await Task.countDocuments()).toBe(0);
  });

  it("only accepts signed ticks", async () => {
    const path = "/api/webhooks/scheduler";
    const send = (secret) => call(schedulerHook, { method: "POST", path, body: "{}", headers: signatureHeaders(secret, "POST", path, "{}") });
    expect((await send("x".repeat(40))).status).toBe(401);
    expect((await send(process.env.AGENT_SERVICE_SECRET)).json).toEqual({ started: 0, resent: 0 });
  });

  it("sends tasks again that the engine missed", async () => {
    await save();
    const past = new Date(Date.now() - 1000);
    await Workflow.updateOne({ _id: workflow.id }, { "schedule.nextRunAt": past, "schedule.checkAt": past });
    engine.mockRejectedValueOnce(new Error("down"));
    expect(await tick()).toEqual({ started: 1, resent: 0 });
    expect((await Task.findOne()).status).toBe("pending");
    await Task.updateOne({}, { updatedAt: new Date(Date.now() - 90_000) }, { timestamps: false });
    expect((await tick()).resent).toBe(1);
    expect((await Task.findOne()).status).toBe("queued");
  });

  describe("emails", () => {
    const path = "/api/webhooks/agent";
    let task;
    const deliver = async (events) => {
      const body = JSON.stringify({ taskId: String(task._id), events });
      const response = await call(agentHook, { method: "POST", path, body, headers: signatureHeaders(process.env.AGENT_SERVICE_SECRET, "POST", path, body) });
      expect(response.status).toBe(200);
      await settled();
    };
    const at = new Date().toISOString();
    const approval = { seq: 1, type: "approval.requested", at, payload: { approvalId: "appr-0001", action: "click", description: 'Click "Buy"', reason: "Purchase", expiresAt: at } };
    const done = { seq: 2, type: "status", at, payload: { status: "completed" } };

    beforeEach(async () => {
      await tick(new Date((await save()).data.schedule.nextRunAt));
      task = await Task.findOne().lean();
      await settled();
      await User.updateOne({}, { emailVerifiedAt: new Date() });
      globalThis.outbox.length = 0;
    });

    it("are sent once for an approval and for the end of a scheduled task", async () => {
      await deliver([approval]);
      await deliver([approval, done]);
      expect(globalThis.outbox.map((m) => m.subject)).toEqual(["Approval needed: Prices", "Finished: Prices"]);
      expect(globalThis.outbox[0].text).toContain(`/dashboard/tasks/${task._id}`);
    });

    it("are not sent for tasks started by hand, without a confirmed address, or when switched off", async () => {
      await User.updateOne({}, { emailVerifiedAt: null });
      await deliver([approval]);
      await User.updateOne({}, { emailVerifiedAt: new Date(), "preferences.emailNotifications": false });
      await deliver([{ ...approval, seq: 3, payload: { ...approval.payload, approvalId: "appr-0002" } }]);
      await User.updateOne({}, { "preferences.emailNotifications": true });
      await Task.updateOne({ _id: task._id }, { scheduled: false });
      await deliver([{ ...done, seq: 4 }]);
      expect(globalThis.outbox).toEqual([]);
    });

    it("are tried again after a mail server problem", async () => {
      const working = globalThis.sendMail;
      globalThis.sendMail = async () => { throw new Error("mail server down"); };
      await deliver([done]);
      globalThis.sendMail = working;
      await Notification.updateMany({}, { nextTryAt: new Date() });
      await tick();
      await tick();
      expect(globalThis.outbox).toHaveLength(1);
    });
  });
});
