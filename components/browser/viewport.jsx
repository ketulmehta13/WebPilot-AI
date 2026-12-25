"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** The latest screenshot, framed by an address line. A new image replaces the old one only once it has loaded. */
export function BrowserViewport({ taskId, screenshotId, url, title, className }) {
  const src = screenshotId && `/api/tasks/${taskId}/screenshots/${screenshotId}`;
  const [shown, setShown] = useState(null);
  const [failed, setFailed] = useState(null);
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-outline bg-card shadow-panel", className)}>
      <figcaption className="truncate border-b px-3 py-2 font-mono text-xs text-muted-foreground">{url || "No page open"}</figcaption>
      <div className="relative aspect-[8/5] bg-muted">
        {shown && shown !== src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="absolute inset-0 size-full object-contain" />
        )}
        {src && failed !== src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt={`Browser showing ${title || url}`} onLoad={() => setShown(src)} onError={() => setFailed(src)} className="absolute inset-0 size-full object-contain" />
        ) : (
          <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted-foreground">
            {failed ? "This screenshot is no longer available." : "The first screenshot appears when a page opens."}
          </p>
        )}
      </div>
    </figure>
  );
}
