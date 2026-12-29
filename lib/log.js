import "server-only";
import { inspect } from "node:util";

// The same patterns as python-agent/app/scrub.py.
const HIDDEN = "[hidden]";
/** Things that are a secret wherever they appear. */
const SECRETS = [
  [/(?<![A-Za-z0-9])(?:AIza[\w-]{30,}|AQ\.[\w-]{30,}|gsk_\w{20,}|gh[pousr]_\w{20,}|(?:sk|rk|pk)[-_](?=[\w-]*\d)[\w-]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*)/g, HIDDEN],
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:"'<>]*:[^\s/@"'<>]+@/gi, `$1${HIDDEN}@`], // user:password@ in an address
  [/([?&#;][\w.-]*(?:token|passw(?:or)?d|pwd|secret|api_?key|signature|session_?id)=)[^&#\s"'<>)\]]+/gi, `$1${HIDDEN}`],
];
/** Only for logs: in a report, these could be ordinary words. */
const LOG_ONLY = [
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  [/((?:set-)?cookie|authorization)(["']?\s*[:=]\s*)[^\r\n]+/gi, `$1$2${HIDDEN}`],
  [/((?:password|passwd|pwd|secret|api[_-]?key|token)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, `$1${HIDDEN}`],
];
const OWN = ["AUTH_SECRET", "AGENT_SERVICE_SECRET", "GEMINI_API_KEY", "REALTIME_API_SECRET", "TURNSTILE_SECRET_KEY", "SMTP_URL", "MONGODB_URI"];

const apply = (text, rules) => rules.reduce((t, [pattern, by]) => t.replace(pattern, by), text);

/** Removes keys and passwords from text that is stored or shown, and leaves everything else alone. */
export const scrub = (text) => apply(text, SECRETS);

/** The same for every text inside a value. */
export function scrubDeep(value) {
  if (typeof value === "string") return scrub(value);
  if (Array.isArray(value)) return value.map(scrubDeep);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "image" ? v : scrubDeep(v)]));
  return value;
}

export function scrubLog(text) {
  for (const name of OWN) if (process.env[name]?.length >= 8) text = text.replaceAll(process.env[name], HIDDEN);
  return apply(apply(text, SECRETS), LOG_ONLY);
}

/** The only way server code writes to the log. */
export const logError = (tag, ...details) =>
  console.error(tag, scrubLog(details.map((d) => (typeof d === "string" ? d : inspect(d, { depth: 3 }))).join(" ")));
