"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isTerminal } from "@/lib/constants";
import { useLiveStore } from "@/store/live";

const PAGE = 500;

/** Task detail plus its event stream. Realtime notices trigger a fetch; polling covers the rest. */
export function useTask(id) {
  const [detail, setDetail] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);
  const cursor = useRef(0);
  const busy = useRef(false);
  const again = useRef(false);
  const version = useLiveStore((s) => s.versions[id] ?? 0);
  const mode = useLiveStore((s) => s.mode);

  const refresh = useCallback(async () => {
    if (busy.current) {
      again.current = true; // something changed while we were loading: go round once more
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        const fresh = await api(`/tasks/${id}/events?after=${cursor.current}&limit=${PAGE}`);
        if (fresh.length) {
          cursor.current = fresh.at(-1).seq;
          setEvents((list) => [...list, ...fresh]);
          if (fresh.length === PAGE) again.current = true;
        }
        setDetail(await api(`/tasks/${id}`));
        setError(null);
      } while (again.current);
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
    }
  }, [id]);

  const finished = detail && isTerminal(detail.task.status);
  useEffect(() => {
    const start = setTimeout(refresh, 0);
    return () => clearTimeout(start);
  }, [refresh, version]);
  useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), mode === "live" ? 15_000 : 2_000);
    return () => clearInterval(timer);
  }, [refresh, finished, mode]);

  return { detail, events, error, refresh };
}
