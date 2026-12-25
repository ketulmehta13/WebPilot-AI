"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }) {
  return (
    <main role="alert" className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-3xl font-semibold">This page could not be loaded</h1>
        <p className="mt-2 text-muted-foreground">The problem is on our side. Your tasks are not affected.</p>
        <Button className="mt-6" onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
