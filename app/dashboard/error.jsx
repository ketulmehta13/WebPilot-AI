"use client";

import { Button } from "@/components/ui/button";

/** Keeps the menu on screen when one page of the dashboard fails. */
export default function DashboardError({ retry }) {
  return (
    <div role="alert" className="panel grid place-items-center px-6 py-16 text-center">
      <div>
        <h1 className="text-title">This page could not be loaded</h1>
        <p className="mt-2 text-muted-foreground">The problem is on our side. Your tasks are not affected.</p>
        <Button className="mt-6" onClick={() => retry()}>Try again</Button>
      </div>
    </div>
  );
}
