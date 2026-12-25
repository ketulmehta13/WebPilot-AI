"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

// Positions are hand-set so the course reads left to right and labels never touch the line.
const WAYPOINTS = [
  { x: 60, y: 330, code: "PLAN", note: "Goal and steps", dy: 34 },
  { x: 190, y: 210, code: "NAVIGATE", note: "Reads the page", dy: -42 },
  { x: 330, y: 270, code: "CHECK", note: "Asks you first", dy: 34 },
  { x: 440, y: 130, code: "COLLECT", note: "Copies the data", dy: -42 },
  { x: 560, y: 190, code: "VERIFY", note: "Against the page", dy: 34 },
  { x: 680, y: 70, code: "REPORT", note: "With sources", dy: -42 },
];
const PAUSE = 3000; // ms between two drawings
const route = WAYPOINTS.map(({ x, y }, i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

/** The route a task takes, drawn like a course on an aeronautical chart. */
export function FlightPlan() {
  const still = useReducedMotion();
  const [round, setRound] = useState({ number: 0, drawn: false });
  useEffect(() => {
    if (still || !round.drawn) return;
    const timer = setTimeout(() => setRound((r) => ({ number: r.number + 1, drawn: false })), PAUSE);
    return () => clearTimeout(timer);
  }, [round, still]);

  return (
    <svg viewBox="0 0 740 400" role="img" aria-label="Route of a task: plan, navigate, check, collect, verify, report" className="w-full">
      <g stroke="var(--grid)" strokeWidth="1">
        {Array.from({ length: 10 }, (_, i) => <line key={`v${i}`} x1={i * 82} x2={i * 82} y1="0" y2="400" />)}
        {Array.from({ length: 6 }, (_, i) => <line key={`h${i}`} y1={i * 80} y2={i * 80} x1="0" x2="740" />)}
      </g>
      <g fill="none" stroke="var(--link)" strokeOpacity="0.35" strokeWidth="1.5">
        <circle cx="330" cy="270" r="74" strokeDasharray="2 5" /><circle cx="560" cy="190" r="96" /><circle cx="560" cy="190" r="102" />
      </g>
      <motion.path key={`route-${round.number}`} d={route} fill="none" stroke="var(--link)" strokeWidth="4" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, ease: "easeInOut" }}
        onAnimationComplete={() => setRound((r) => ({ ...r, drawn: true }))} />
      {WAYPOINTS.map(({ x, y, code, note, dy }, i) => (
        <motion.g key={`${code}-${round.number}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 + i * 0.32, duration: 0.3 }}>
          <path d={`M${x} ${y - 11} L${x + 10} ${y + 7} L${x - 10} ${y + 7} Z`} fill="var(--background)" stroke="var(--foreground)" strokeWidth="2" />
          <text x={x} y={y + dy} textAnchor="middle" className="fill-foreground font-mono text-[15px] font-bold">{code}</text>
          <text x={x} y={y + dy + 17} textAnchor="middle" className="fill-muted-foreground text-[13px]">{note}</text>
        </motion.g>
      ))}
    </svg>
  );
}
