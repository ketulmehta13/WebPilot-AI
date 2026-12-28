"use client";

import { useEffect, useState } from "react";
import { useLiveStore } from "@/store/live";

const QUIET_SECONDS = 20;

/** Counts from the moment it appears. Give it a new key to start over. */
function QuietFor() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - start) / 1000)), 5_000);
    return () => clearInterval(timer);
  }, []);
  if (seconds < QUIET_SECONDS) return null;
  return <Note>No news for {seconds} seconds. The website or the AI may be slow. The task ends by itself if it gets stuck.</Note>;
}

const Note = ({ children }) => <p className="mb-4 text-sm text-muted-foreground">{children}</p>;

/** Tells the user why nothing seems to happen: the runner is away, others are first, or a step takes long. */
export function WaitNote({ task, queue, events }) {
  const offline = useLiveStore((s) => s.runner?.online === false);
  const quick = task.mode === "quick";
  if (task.waking) return <Note>Waking up the task runner… This takes about 30 seconds. Your task then starts by itself.</Note>;
  if (["pending", "queued"].includes(task.status)) {
    if (offline) return <Note>On hold: the task runner is offline. This task starts by itself when it’s back.{queue && ` It is number ${queue.position} in line.`}</Note>;
    if (!queue || task.status === "pending") return null;
    return <Note>Number {queue.position} in line.{queue.capacity && ` ${queue.capacity} ${queue.capacity === 1 ? "task runs" : "tasks run"} at the same time.`} You can close this page; the task goes on without it.</Note>;
  }
  if (task.status !== "running") return null;
  if (offline && !quick) return <Note>The task runner went offline. This task goes on from its last step when it’s back.</Note>;
  return <QuietFor key={events.length} />;
}
