import Link from "next/link";
import { summarizeChanges } from "@/lib/diff";
import { dateTime } from "@/lib/format";

function RowList({ title, rows }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">{rows.map((row, i) => <li key={i} className="break-words">{row.filter(Boolean).join(" · ")}</li>)}</ul>
    </div>
  );
}

/** What is different from the previous run of the same task. */
export function ChangesView({ changes }) {
  const { added, removed, changed, since, taskId } = changes;
  return (
    <section aria-label="Changes" className="rounded-xl border border-outline bg-card p-5 text-sm shadow-panel sm:p-6">
      <h2 className="text-lg font-semibold">Since the last run: {summarizeChanges(changes)}</h2>
      <p className="mt-1 text-muted-foreground">
        Compared with <Link href={`/dashboard/tasks/${taskId}`} className="text-link underline underline-offset-2">{dateTime(since)}</Link>
      </p>
      {added.length + removed.length + changed.length > 0 && (
        <div className="mt-4 max-h-96 space-y-4 overflow-auto">
          {changed.length > 0 && (
            <div>
              <h3 className="font-semibold">Changed</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {changed.map(({ name, cells }) => (
                  <li key={name} className="break-words">
                    {name}: {cells.map((c, i) => <span key={c.column}>{i > 0 && ", "}{c.column} <del className="text-muted-foreground">{c.before || "empty"}</del> → <strong>{c.after || "empty"}</strong></span>)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <RowList title="New" rows={added} />
          <RowList title="Gone" rows={removed} />
        </div>
      )}
    </section>
  );
}
