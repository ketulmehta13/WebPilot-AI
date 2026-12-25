import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadError({ error, onRetry }) {
  return (
    <div role="alert" className="panel flex flex-wrap items-center gap-3 p-4 text-sm">
      <AlertCircle className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
      <p className="flex-1">{error.message}</p>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Empty({ title, children, action, icon: Icon = Inbox, className }) {
  return (
    <div className={cn("panel hero-glow grid place-items-center px-6 py-12 text-center", className)}>
      <div>
        <span aria-hidden="true" className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-link"><Icon className="size-5" /></span>
        <p className="font-semibold">{title}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{children}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

/** Loading state shaped like a list: title, details, status badge. */
export function Rows({ count = 4 }) {
  return (
    <div className="panel divide-y" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 max-w-md" style={{ width: `${70 - (i % 3) * 15}%` }} />
            <Skeleton className="h-3 w-36" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Loading state shaped like a grid of cards. */
export function Cards({ count = 3 }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="panel space-y-3 p-5">
          <Skeleton className="size-10 rounded-xl" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

export function PageHeader({ title, children, action }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {children && <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function Pager({ page, pages, onPage }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Newer</Button>
      <span className="text-muted-foreground tabular-nums">Page {page} of {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Older</Button>
    </nav>
  );
}
