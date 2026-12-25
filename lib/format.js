export const compact = (n) => new Intl.NumberFormat("en", n >= 10_000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(n);

export function duration(ms) {
  if (ms == null) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export const dateTime = (value) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const clock = (value) => new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** "Chrome on Windows", from a User-Agent header. Edge and Opera also call themselves Chrome, so they come first. */
export function deviceName(userAgent) {
  const find = (list) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find([[/Edg/, "Edge"], [/OPR/, "Opera"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  const system = find([[/iPhone|iPad/, "iOS"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "macOS"], [/Linux|CrOS/, "Linux"]]);
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? "Unknown device";
}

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
