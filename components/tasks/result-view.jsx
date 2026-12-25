"use client";

import { Download } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toCsv } from "@/lib/format";
import { Verdict } from "./status";

const isUrl = (v) => /^https?:\/\/\S+$/.test(v);
const External = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-words text-link underline underline-offset-2">{children}</a>
);
const markdown = { a: External };

function download(result) {
  const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(result.columns, result.rows)], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: "webpilot-result.csv" }).click();
  URL.revokeObjectURL(url);
}

export function ResultView({ result }) {
  const { report, columns, rows, sources, verification } = result;
  return (
    <section aria-label="Report" className="space-y-6 panel p-5 sm:p-6">
      <div className="report max-w-[68ch]">
        <Markdown remarkPlugins={[remarkGfm]} components={markdown} disallowedElements={["img"]}>{report}</Markdown>
      </div>
      {rows.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-section">Collected data ({rows.length})</h2>
            <Button variant="outline" size="sm" onClick={() => download(result)}><Download />Download CSV</Button>
          </div>
          <div className="max-h-[28rem] overflow-auto rounded-xl shadow-hairline">
            <Table>
              <TableHeader><TableRow>{columns.map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {rows.map((row, i) => (
                  <TableRow key={i}>
                    {row.map((value, j) => (
                      <TableCell key={j} className="max-w-80 align-top break-words whitespace-normal">
                        {isUrl(value) ? <External href={value}>{URL.parse(value)?.host ?? value}</External> : value || "–"}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
      <div className="border-t pt-4 text-sm">
        <Verdict status={verification.status} />
        <p className="mt-1 max-w-prose">{verification.summary}</p>
        {verification.issues.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{verification.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
        )}
      </div>
      {sources.length > 0 && (
        <div className="text-sm">
          <h2 className="text-section">Pages used</h2>
          <ul className="mt-1 space-y-1 pointer-coarse:[&_a]:inline-block pointer-coarse:[&_a]:py-3">{sources.map((s) => <li key={s.url}><External href={s.url}>{s.title}</External></li>)}</ul>
        </div>
      )}
    </section>
  );
}
