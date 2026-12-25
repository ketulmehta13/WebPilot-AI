export const compact = (n) => new Intl.NumberFormat("en", n >= 10_000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(n);

export function duration(ms) {
  if (ms == null) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export const dateTime = (value) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const clock = (value) => new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function hostOf(url) {
  return URL.parse(url ?? "")?.host ?? "";
}

/** CSV with formula injection neutralised: cells come from arbitrary websites. */
export function toCsv(columns, rows) {
  const cell = (v) => {
    const safe = /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d.,]+$/.test(v) ? `'${v}` : v;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return [columns, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}
