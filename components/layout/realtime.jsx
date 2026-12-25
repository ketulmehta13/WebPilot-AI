"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { useLiveStore } from "@/store/live";

/** Subscribes to change notices. Falls back to polling when realtime is off or the connection drops. */
export function Realtime() {
  const setMode = useLiveStore((s) => s.setMode);
  const bump = useLiveStore((s) => s.bump);

  useEffect(() => {
    let client;
    let stopped = false;
    (async () => {
      const grant = await api("/realtime/token").catch(() => null);
      if (stopped) return;
      if (!grant) return setMode("polling");
      const { Realtime: AblyRealtime } = await import("ably");
      if (stopped) return;
      let first = grant.tokenRequest;
      client = new AblyRealtime({
        authCallback: async (_, done) => {
          try {
            const token = first ?? (await api("/realtime/token")).tokenRequest;
            first = null;
            done(null, token);
          } catch (error) {
            done(error.message, null);
          }
        },
      });
      client.connection.on((change) => setMode(change.current === "connected" ? "live" : "polling"));
      client.channels.get(grant.channel).subscribe("task", ({ data }) => bump(data.taskId)).catch(() => setMode("polling"));
    })();
    return () => {
      stopped = true;
      client?.close();
    };
  }, [setMode, bump]);

  return null;
}
