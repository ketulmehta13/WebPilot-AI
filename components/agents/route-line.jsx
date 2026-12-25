"use client";

import { motion } from "motion/react";
import { AGENTS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const DOES = {
  planner: "Plans", navigator: "Decides", safety: "Checks", executor: "Acts",
  extractor: "Collects", verifier: "Verifies", recovery: "Recovers", reporter: "Reports",
};

/** The agents as waypoints: visited ones are filled, the working one is ringed. */
export function RouteLine({ executions, current }) {
  const runs = Object.groupBy(executions, (e) => e.agent);
  return (
    <ol className="grid grid-cols-4 gap-y-4 sm:grid-cols-8" aria-label="Agents">
      {AGENTS.map((agent, i) => {
        const count = runs[agent]?.length ?? 0;
        const active = agent === current;
        return (
          <li key={agent} aria-current={active ? "step" : undefined} className="relative text-center">
            {i > 0 && <span aria-hidden="true" className={cn("absolute top-[7px] right-1/2 h-0.5 w-full", count ? "bg-primary" : "bg-border", i === 4 && "max-sm:hidden")} />}
            <span aria-hidden="true" className="relative z-10 mx-auto grid size-4 place-items-center">
              {active && <motion.span layoutId="active-agent" className="absolute -inset-1 rounded-full border-2 border-primary" />}
              <span className={cn("size-3 rounded-full border-2", count ? "border-primary bg-primary" : "border-input bg-card")} />
            </span>
            <span className="mt-2 block text-xs font-medium">{DOES[agent]}</span>
            <span className="block text-xs text-muted-foreground">{active ? "Working" : count ? `${count}×` : "–"}</span>
          </li>
        );
      })}
    </ol>
  );
}
