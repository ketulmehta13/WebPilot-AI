export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const pad = (n) => String(n).padStart(2, "0");

export function isTimezone(timezone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** What a clock in `timezone` shows at `instant`, expressed as if it were UTC. */
function wallClock(instant, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(instant);
  const { year, month, day, hour, minute, second } = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function toInstant(wall, timezone) {
  const guess = wall - (wallClock(wall, timezone) - wall);
  // The offset may differ between the guess and the real moment around a clock change, so correct once.
  return guess - (wallClock(guess, timezone) - wall);
}

/** The next moment after `after` at which the schedule is due, in its own timezone and across clock changes. */
export function nextRun({ days, time, timezone }, after = new Date()) {
  const [hour, minute] = time.split(":").map(Number);
  const today = new Date(wallClock(after, timezone));
  for (let offset = 0; offset <= 8; offset++) {
    const wall = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset, hour, minute);
    if (!days.includes(new Date(wall).getUTCDay())) continue;
    const instant = toInstant(wall, timezone);
    if (instant > after.getTime()) return new Date(instant);
  }
  throw new Error("A schedule needs at least one weekday");
}

export function describeSchedule({ days, time }) {
  const key = [...days].sort().join("");
  const on = { "0123456": "Every day", 12345: "Monday to Friday", "06": "Weekends" }[key]
    ?? [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAYS[d]).join(", ");
  const [h, m] = time.split(":");
  return `${on} at ${pad(h)}:${m}`;
}
