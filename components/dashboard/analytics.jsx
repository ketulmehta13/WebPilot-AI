"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty, LoadError, PageHeader, Rows } from "@/components/shared/states";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useResource } from "@/hooks/use-resource";
import { compact, duration } from "@/lib/format";

const TASK_SERIES = [
  { key: "completed", name: "Completed", color: "var(--chart-completed)" },
  { key: "unfinished", name: "Failed or cancelled", color: "var(--chart-unfinished)" },
];
const TOKEN_SERIES = [{ key: "tokens", name: "Tokens", color: "var(--chart-completed)" }];

const shortDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** One entry per calendar day, so quiet days show as gaps instead of disappearing. */
function fillDays(daily, days) {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (days - 1 - i));
    const date = day.toLocaleDateString("en-CA");
    const d = byDate.get(date) ?? { completed: 0, failed: 0, cancelled: 0, tokens: 0 };
    return { date, completed: d.completed, unfinished: d.failed + d.cancelled, tokens: d.tokens };
  });
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
      <p className="font-bold">{shortDay(label)}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.fill }} />{p.name}: <span className="tabular-nums">{p.value.toLocaleString()}</span></p>
      ))}
    </div>
  );
}

function DailyChart({ title, data, series }) {
  return (
    <section aria-label={title} className="rounded-xl border border-outline bg-card shadow-panel p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {series.length > 1 && (
          <ul className="flex gap-4 text-xs text-muted-foreground">
            {series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</li>)}
          </ul>
        )}
      </div>
      <div className="h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="date" tickFormatter={shortDay} tickLine={false} axisLine={{ stroke: "var(--grid)" }} minTickGap={32} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
            <YAxis allowDecimals={false} tickFormatter={compact} tickLine={false} axisLine={false} width={44} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
            <Tooltip content={<ChartTip />} cursor={{ fill: "var(--muted)" }} />
            {series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} stackId="day" fill={s.color} maxBarSize={24} stroke="var(--card)" strokeWidth={series.length > 1 ? 1 : 0} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
        <Table className="mt-2">
          <TableHeader><TableRow><TableHead>Day</TableHead>{series.map((s) => <TableHead key={s.key} className="text-right">{s.name}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {data.filter((d) => series.some((s) => d[s.key])).map((d) => (
              <TableRow key={d.date}><TableCell>{shortDay(d.date)}</TableCell>{series.map((s) => <TableCell key={s.key} className="text-right tabular-nums">{d[s.key].toLocaleString()}</TableCell>)}</TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </section>
  );
}

export function Analytics() {
  const [days, setDays] = useState("30");
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, reload } = useResource(`/analytics?days=${days}&timezone=${encodeURIComponent(timezone)}`);
  const finished = data && data.totals.completed + data.totals.failed;
  const daily = data && fillDays(data.daily, data.days);
  return (
    <>
      <PageHeader title="Analytics" action={
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger aria-label="Period" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{["7", "30", "90"].map((d) => <SelectItem key={d} value={d}>Last {d} days</SelectItem>)}</SelectContent>
        </Select>
      } />
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Rows />}
      {data && data.totals.tasks === 0 && !data.daily.length && <Empty title="Nothing to show for this period">Numbers appear once you have run a task.</Empty>}
      {data && (data.totals.tasks > 0 || data.daily.length > 0) && (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-outline bg-border shadow-panel lg:grid-cols-4">
            {[
              ["Tasks", compact(data.totals.tasks)],
              ["Success rate", finished ? `${Math.round((100 * data.totals.completed) / finished)}%` : "–"],
              ["Average working time", duration(data.totals.avgDurationMs)],
              ["Tokens used", compact(data.totals.inputTokens + data.totals.outputTokens)],
            ].map(([label, value]) => (
              <div key={label} className="bg-card p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-bold">{value}</dd></div>
            ))}
          </dl>
          <DailyChart title="Finished tasks per day" data={daily} series={TASK_SERIES} />
          <DailyChart title="Tokens per day" data={daily} series={TOKEN_SERIES} />
          <section className="rounded-xl border border-outline bg-card shadow-panel p-4">
            <h2 className="mb-3 text-lg font-semibold">Work by agent</h2>
            <Table>
              <TableHeader><TableRow><TableHead>Agent</TableHead><TableHead className="text-right">Runs</TableHead><TableHead className="text-right">Tokens</TableHead><TableHead className="text-right">Average time</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.agents.map((a) => (
                  <TableRow key={a.agent}><TableCell className="capitalize">{a.agent}</TableCell><TableCell className="text-right tabular-nums">{a.runs.toLocaleString()}</TableCell><TableCell className="text-right tabular-nums">{a.tokens.toLocaleString()}</TableCell><TableCell className="text-right tabular-nums">{duration(a.avgDurationMs)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </div>
      )}
    </>
  );
}
