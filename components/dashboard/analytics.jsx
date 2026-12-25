"use client";

import { ChartColumn, Table2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty, LoadError, PageHeader } from "@/components/shared/states";
import { StatCards } from "@/components/shared/stat-cards";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="rounded-xl bg-popover px-3 py-2 text-xs shadow-float">
      <p className="font-semibold">{shortDay(label)}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.fill }} />{p.name}: <span className="tabular-nums">{p.value.toLocaleString()}</span></p>
      ))}
    </div>
  );
}

function DailyChart({ title, data, series }) {
  const [table, setTable] = useState(false);
  return (
    <section aria-label={title} className="panel min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {(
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
      <Button variant="ghost" size="sm" className="mt-2 -ml-2.5 text-muted-foreground" aria-expanded={table} onClick={() => setTable(!table)}><Table2 />{table ? "Hide table" : "Show as table"}</Button>
      {table && (
        <Table className="animate-fade-up mt-2">
          <TableHeader><TableRow><TableHead>Day</TableHead>{series.map((s) => <TableHead key={s.key} className="text-right">{s.name}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {data.filter((d) => series.some((s) => d[s.key])).map((d) => (
              <TableRow key={d.date}><TableCell>{shortDay(d.date)}</TableCell>{series.map((s) => <TableCell key={s.key} className="text-right tabular-nums">{d[s.key].toLocaleString()}</TableCell>)}</TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export function Analytics() {
  const [days, setDays] = useState("30");
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, reload } = useResource(`/analytics?days=${days}&timezone=${encodeURIComponent(timezone)}`);
  const daily = data && fillDays(data.daily, data.days);
  return (
    <div className="stagger space-y-6">
      <PageHeader title="Analytics" action={
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger aria-label="Period" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{["7", "30", "90"].map((d) => <SelectItem key={d} value={d}>Last {d} days</SelectItem>)}</SelectContent>
        </Select>
      } />
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <><StatCards days={days} /><div className="grid gap-6 xl:grid-cols-2">{[0, 1].map((i) => <div key={i} className="panel space-y-4 p-5"><Skeleton className="h-5 w-40" /><Skeleton className="h-56 w-full" /></div>)}</div></>}
      {data && data.totals.tasks === 0 && !data.daily.length && <Empty title="Nothing to show for this period" icon={ChartColumn} action={<Button asChild><Link href="/dashboard/command">Start a task</Link></Button>}>Numbers appear once you have run a task.</Empty>}
      {data && (data.totals.tasks > 0 || data.daily.length > 0) && (
        <div className="space-y-6">
          <StatCards totals={data.totals} days={data.days} />
          <div className="grid gap-6 xl:grid-cols-2">
            <DailyChart title="Finished tasks per day" data={daily} series={TASK_SERIES} />
            <DailyChart title="Tokens per day" data={daily} series={TOKEN_SERIES} />
          </div>
          <section className="panel p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Work by agent</h2>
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
    </div>
  );
}
