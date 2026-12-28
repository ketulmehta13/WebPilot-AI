"use client";

import { Unplug } from "lucide-react";
import { useEffect } from "react";
import { useLiveStore } from "@/store/live";

const CHECK_MS = 45_000;

/** Reads the public health report. A failed request changes nothing: the pages themselves say when the server is away. */
async function readRunner() {
  const response = await fetch("/api/health").catch(() => null);
  const parts = (await response?.json().catch(() => null))?.parts;
  if (!parts || parts.worker.status === "unknown") return null;
  return { online: parts.worker.status === "ok", quickMode: parts.ai.quickMode };
}

/** Keeps the state of the task runner up to date for the whole dashboard and says when it is offline. */
export function RunnerStatus() {
  const runner = useLiveStore((s) => s.runner);
  const setRunner = useLiveStore((s) => s.setRunner);
  useEffect(() => {
    const check = async () => {
      const found = document.visibilityState === "visible" && (await readRunner());
      if (found) setRunner(found);
    };
    const first = setTimeout(check, 0);
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [setRunner]);

  if (!runner || runner.online) return null;
  return (
    <div role="status" className="panel mb-6 flex items-start gap-3 px-5 py-3 text-sm ring-1 ring-warning/50">
      <Unplug className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
      <p className="flex-1">
        <strong>Task runner is offline.</strong> You can still use workflows and past reports; new tasks will start when it’s back.
        {runner.quickMode && " Simple reading tasks run right away in Quick mode."}
      </p>
    </div>
  );
}
