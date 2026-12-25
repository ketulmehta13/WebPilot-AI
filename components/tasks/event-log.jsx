"use client";

import { useEffect, useRef } from "react";
import { clock } from "@/lib/format";
import { cn } from "@/lib/utils";

const HIDDEN = new Set(["agent.started", "agent.completed", "screenshot"]);

function describe(event) {
  const { type, payload, message } = event;
  if (type === "action" && payload.outcome !== "ok") {
    return { text: message, detail: payload.detail, tone: "text-destructive", note: payload.outcome === "blocked" ? "Blocked" : "Did not work" };
  }
  if (type === "action") return { text: message, detail: payload.detail };
  if (type === "error") return { text: message, detail: payload.detail, tone: payload.recoverable ? "text-warning" : "text-destructive" };
  if (type === "status") return { text: message, detail: payload.error?.message, tone: "text-muted-foreground" };
  if (type.startsWith("approval")) return { text: message, tone: "text-warning" };
  return { text: message || type };
}

export function EventLog({ events, live }) {
  const box = useRef(null);
  const pinned = useRef(true);
  const visible = events.filter((e) => !HIDDEN.has(e.type));

  // Follow new entries unless the reader has scrolled up.
  useEffect(() => {
    if (pinned.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [visible.length]);

  return (
    <div
      ref={box} role="log" aria-label="Task log" tabIndex={0}
      onScroll={(e) => { const b = e.currentTarget; pinned.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }}
      className="max-h-[32rem] overflow-y-auto rounded-xl border border-outline bg-card shadow-panel"
    >
      <ol className="divide-y text-sm">
        {visible.map((event) => {
          const { text, detail, tone, note } = describe(event);
          return (
            <li key={event.seq} className="flex gap-3 px-4 py-2.5">
              <time dateTime={event.at} className="shrink-0 pt-px font-mono text-xs text-muted-foreground">{clock(event.at)}</time>
              <div className="min-w-0">
                <p className={cn("break-words", tone)}>{note && <strong>{note}: </strong>}{text}</p>
                {detail && <p className="mt-0.5 text-xs break-words text-muted-foreground">{detail}</p>}
              </div>
            </li>
          );
        })}
        {!visible.length && <li className="p-4 text-muted-foreground">{live ? "Waiting for the first event." : "No events were recorded."}</li>}
      </ol>
    </div>
  );
}
