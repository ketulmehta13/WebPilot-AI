import LIST from "@/python-agent/app/browser/blocked_sites.json";

// The same rules as blocked_category() in python-agent/app/browser/policy.py, on the same list. Both have the same test cases.
const KINDS = { banking: "banking or payment", government: "government", health: "health", adult: "adult" };

/** "banking", "government", "health", "adult" or null. */
export function blockedCategory(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const parts = host.split(".");
  const [ending, before] = [parts.at(-1), parts.at(-2)];
  const words = parts.slice(0, -1).flatMap((part) => part.split("-"));
  for (const category of Object.keys(KINDS)) {
    const { domains = [], endings = [], beforeCountry = [], words: inside = [], firstWords = [], lastWords = [], not = [] } = LIST[category];
    if (
      endings.includes(ending) || (ending.length === 2 && beforeCountry.includes(before)) ||
      domains.some((d) => host === d || host.endsWith(`.${d}`)) ||
      words.some((w) => !not.includes(w) && (inside.some((x) => w.includes(x)) || firstWords.some((x) => w.startsWith(x)) || lastWords.some((x) => w.endsWith(x))))
    ) return category;
  }
  return null;
}

/** Why a site is not opened, for the user, or null. */
export function blockedReason(hostname) {
  const category = blockedCategory(hostname);
  return category && `${hostname} is a ${KINDS[category]} site. For your safety, WebPilot does not open banking, government, health or adult sites.`;
}
