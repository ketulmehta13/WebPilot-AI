import { useId } from "react";
import { cn } from "@/lib/utils";

/** A course that turns into a pointer: the pilot steering a browser. The same mark is in app/icon.svg. */
export function Logo({ className, iconClassName, textClassName }) {
  const fill = useId();
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 40 40" className={cn("size-8 shrink-0 drop-shadow-[0_4px_12px_var(--glow)]", iconClassName)} aria-hidden="true">
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#5ac8fa" /><stop offset="0.55" stopColor="#0a84ff" /><stop offset="1" stopColor="#0050c8" /></linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill={`url(#${fill})`} />
        <path d="M31.5 8.5 L23.2 31 L18.6 21.4 L9 16.8 Z" fill="#fff" />
        <path d="M31.5 8.5 L18.6 21.4" stroke="#0a84ff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="10.5" cy="29.5" r="2.4" fill="#fff" fillOpacity="0.9" />
        <path d="M13.4 26.6 L16 24" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span className={textClassName}>WebPilot <span className="text-link">AI</span></span>
    </span>
  );
}
