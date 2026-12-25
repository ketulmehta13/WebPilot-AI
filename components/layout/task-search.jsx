"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Opens the history with the search filled in. Pressing "/" anywhere outside a field jumps here. */
export function TaskSearch() {
  const ref = useRef(null);
  const router = useRouter();

  useEffect(() => {
    function onKey(event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.closest?.("input, textarea, select, [contenteditable], [role=dialog]")) return;
      event.preventDefault();
      ref.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submit(event) {
    event.preventDefault();
    const q = ref.current.value.trim();
    router.push(q ? `/dashboard/history?q=${encodeURIComponent(q)}` : "/dashboard/history");
    ref.current.value = "";
    ref.current.blur();
  }

  return (
    <form role="search" onSubmit={submit} className="relative hidden w-full max-w-md md:block">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input ref={ref} type="search" name="q" maxLength={100} aria-label="Search all tasks" placeholder="Search all tasks"
        className="h-10 w-full rounded-full border bg-card pr-12 pl-11 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
      <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-muted px-2 py-0.5 font-sans text-xs text-muted-foreground">/</kbd>
    </form>
  );
}
