import { create } from "zustand";

/** Live-update state shared across the dashboard. `versions` counts change notices per task. */
export const useLiveStore = create((set) => ({
  mode: "connecting", // connecting | live | polling
  versions: {},
  latest: 0,
  runner: null, // { online, quickMode } once known
  setRunner: (runner) => set({ runner }),
  setMode: (mode) => set({ mode }),
  bump: (taskId) =>
    set((s) => ({ latest: s.latest + 1, versions: { ...s.versions, [taskId]: (s.versions[taskId] ?? 0) + 1 } })),
}));
