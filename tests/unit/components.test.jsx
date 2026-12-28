import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Field } from "@/components/shared/field";
import { Empty, LoadError, Pager, Rows } from "@/components/shared/states";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { RunnerStatus } from "@/components/layout/runner-status";
import { WaitNote } from "@/components/tasks/wait-note";
import DashboardError from "@/app/dashboard/error";
import GlobalError from "@/app/global-error";
import { statusLabel, TaskStatus, Verdict } from "@/components/tasks/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TASK_STATUSES } from "@/lib/constants";
import { compact, deviceName, duration, hostOf, toCsv } from "@/lib/format";
import { loginSchema, registerSchema } from "@/lib/validations/auth";
import { createTaskSchema } from "@/lib/validations/task";
import { workflowSchema } from "@/lib/validations/workflow";
import { useLiveStore } from "@/store/live";

beforeAll(() => {
  window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
});
afterEach(cleanup);
const messages = (schema, value) => Object.fromEntries((schema.safeParse(value).error?.issues ?? []).map((i) => [i.path.join("."), i.message]));

describe("components", () => {
  it("button: default is filled, others are not, disabled blocks clicks", () => {
    const click = vi.fn();
    render(<><Button onClick={click}>Go</Button><Button variant="secondary">Later</Button><Button disabled onClick={click}>Off</Button></>);
    fireEvent.click(screen.getByText("Go"));
    fireEvent.click(screen.getByText("Off"));
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Go").dataset.variant).toBe("default");
    expect(screen.getByText("Later").dataset.variant).toBe("secondary");
  });

  it("badge carries its tone", () => {
    render(<Badge tone="good">Done</Badge>);
    expect(screen.getByText("Done").dataset.tone).toBe("good");
  });

  it("field ties label, hint and error to the input", () => {
    render(<Field label="Email" hint="Work address" error={{ message: "Enter a valid email address" }}>{(p) => <Input {...p} />}</Field>);
    const input = screen.getByLabelText("Email");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const described = input.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).textContent);
    expect(described).toEqual(["Enter a valid email address", "Work address"]);
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address");
  });

  it("skeleton and list loading state", () => {
    const { container } = render(<><Skeleton className="h-4" /><Rows count={2} /></>);
    expect(container.querySelector(".skeleton.h-4")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Loading" }).children).toHaveLength(2);
  });

  it("empty state shows its action, error state retries, pager hides for one page", () => {
    const retry = vi.fn();
    const { container } = render(<><Empty title="No tasks yet" action={<button>Begin</button>}>Text</Empty><LoadError error={{ message: "Offline" }} onRetry={retry} /></>);
    expect(screen.getByText("Begin")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Offline");
    fireEvent.click(screen.getByText("Try again"));
    expect(retry).toHaveBeenCalled();
    cleanup();
    expect(container.textContent).toBe("");
    render(<Pager page={1} pages={1} onPage={() => {}} />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("theme toggle switches the class on the page", () => {
    render(<ThemeProvider attribute="class" defaultTheme="light"><ThemeToggle /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Switch between light and dark" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    fireEvent.click(screen.getByRole("button"));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

describe("when the task runner is away", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    useLiveStore.setState({ runner: null });
  });
  const health = (worker, quickMode) => vi.stubGlobal("fetch", async () => Response.json({ parts: { worker: { status: worker }, ai: { quickMode } } }));

  it("shows the banner only while it is offline", async () => {
    health("down", false);
    render(<RunnerStatus />);
    expect((await screen.findByRole("status")).textContent).toContain("Task runner is offline. You can still use workflows and past reports; new tasks will start when it’s back.");
    expect(screen.getByRole("status").textContent).not.toContain("Quick mode");
    cleanup();
    health("ok", true);
    render(<RunnerStatus />);
    await vi.waitFor(() => expect(useLiveStore.getState().runner).toEqual({ online: true, quickMode: true }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("tells a waiting task's place in line, and that it is on hold", () => {
    const queued = { status: "queued", mode: null };
    const { container, rerender } = render(<WaitNote task={queued} queue={{ position: 3, capacity: 2 }} events={[]} />);
    expect(container.textContent).toContain("Number 3 in line. 2 tasks run at the same time.");
    act(() => useLiveStore.setState({ runner: { online: false, quickMode: false } }));
    expect(container.textContent).toContain("On hold");
    rerender(<WaitNote task={{ status: "pending", waking: true }} queue={null} events={[]} />);
    expect(container.textContent).toContain("Waking up the task runner… This takes about 30 seconds.");
    rerender(<WaitNote task={{ status: "running", mode: null }} queue={null} events={[]} />);
    expect(container.textContent).toContain("goes on from its last step");
    rerender(<WaitNote task={{ status: "completed", mode: null }} queue={null} events={[]} />);
    expect(container.textContent).toBe("");
  });

  it("explains a long silence and starts over with the next event", () => {
    vi.useFakeTimers();
    const running = { status: "running", mode: null };
    const { container, rerender } = render(<WaitNote task={running} queue={null} events={[1]} />);
    expect(container.textContent).toBe("");
    act(() => vi.advanceTimersByTime(30_000));
    expect(container.textContent).toContain("No news for 30 seconds");
    rerender(<WaitNote task={running} queue={null} events={[1, 2]} />);
    expect(container.textContent).toBe("");
  });
});

describe("error pages", () => {
  it("offer to load the page again and never show the error itself", () => {
    vi.spyOn(console, "error").mockImplementation(() => {}); // <html> inside the test page
    for (const Page of [DashboardError, GlobalError]) {
      const retry = vi.fn();
      render(<Page retry={retry} error={new Error("secret detail")} />);
      expect(document.body.textContent).not.toContain("secret detail");
      fireEvent.click(screen.getByText("Try again"));
      expect(retry).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });
});

describe("status", () => {
  it("every status has a label and a tone", () => {
    const tones = {};
    for (const status of TASK_STATUSES) {
      render(<TaskStatus status={status} />);
      tones[status] = screen.getByText(statusLabel(status)).dataset.tone;
      cleanup();
    }
    expect(tones).toEqual({ pending: "warning", queued: "neutral", running: "active", paused: "neutral", awaiting_approval: "warning", completed: "good", failed: "bad", cancelled: "neutral" });
  });
  it("running pulses, verdicts are named", () => {
    const { container } = render(<><TaskStatus status="running" /><Verdict status="partial" /><Verdict status={null} /></>);
    expect(container.querySelector(".dot-running")).toBeTruthy();
    expect(screen.getByText("Partly verified").dataset.tone).toBe("warning");
  });
});

describe("formatting", () => {
  it("numbers, durations and hosts", () => {
    expect([compact(999), compact(9_999), compact(12_345), compact(4_100_000)]).toEqual(["999", "9,999", "12.3K", "4.1M"]);
    expect([duration(null), duration(420), duration(8_000), duration(125_000)]).toEqual(["–", "420 ms", "8 s", "2 min 5 s"]);
    expect([hostOf("https://a.example.com/x"), hostOf(null), hostOf("nope")]).toEqual(["a.example.com", "", ""]);
  });
  it("devices", () => {
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140")).toBe("Edge on Windows");
    expect(deviceName("curl")).toBe("Unknown device");
  });
  it("csv neutralises formulas and quotes", () => {
    expect(toCsv(["a"], [["=1+1"], ['say "hi"'], ["-5"]])).toBe('"a"\r\n"\'=1+1"\r\n"say ""hi"""\r\n"-5"');
  });
});

describe("form schemas", () => {
  it("sign up and sign in", () => {
    expect(messages(registerSchema, { name: " ", email: "x", password: "short" })).toEqual({ name: "Enter your name", email: "Enter a valid email address", password: "Use at least 10 characters" });
    expect(registerSchema.parse({ name: "A", email: "A@B.co", password: "long-enough-1" }).email).toBe("a@b.co");
    expect(messages(loginSchema, { email: "a@b.co", password: "" })).toEqual({ password: "Enter your password" });
  });
  it("tasks and workflows", () => {
    expect(Object.keys(messages(createTaskSchema, { prompt: "", startUrl: "nope" })).sort()).toEqual(["prompt", "startUrl"]);
    expect(createTaskSchema.safeParse({ prompt: "Collect the top stories", startUrl: "https://example.com" }).success).toBe(true);
    expect(Object.keys(messages(workflowSchema, { name: "", promptTemplate: "", variables: [] }))).toEqual(expect.arrayContaining(["name", "promptTemplate"]));
  });
});
