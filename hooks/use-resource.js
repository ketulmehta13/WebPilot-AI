"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/**
 * Loads GET `path`, again whenever `version` changes, and every `interval` ms while the tab is visible.
 * The previous data stays on screen during reloads.
 */
export function useResource(path, { interval = 0, version = 0 } = {}) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  const request = useRef(0);

  const reload = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await api(path);
      if (id === request.current) setState({ path, data, error: null });
    } catch (error) {
      if (id === request.current) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
    }
  }, [path]);

  useEffect(() => {
    const start = setTimeout(reload, 0);
    return () => clearTimeout(start);
  }, [reload, version]);

  useEffect(() => {
    if (!interval) return;
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), interval);
    return () => clearInterval(timer);
  }, [reload, interval]);

  const current = state.path === path;
  return { data: state.data, error: current ? state.error : null, loading: !current, reload };
}
