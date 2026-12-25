"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { Backdrop } from "@/components/shared/backdrop";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <Backdrop />
      <MotionConfig reducedMotion="user">
        <TooltipProvider>{children}</TooltipProvider>
      </MotionConfig>
      <Toaster position="bottom-right" toastOptions={{ className: "animate-rise-up", style: { background: "var(--popover)", color: "var(--popover-foreground)", border: 0, borderRadius: "0.75rem", boxShadow: "var(--shadow-float)" } }} />
    </ThemeProvider>
  );
}
