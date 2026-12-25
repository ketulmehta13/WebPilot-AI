import { z } from "zod";
import { route } from "@/lib/route";
import { getAnalytics } from "@/services/task.service";

const isTimezone = (tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
const schema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
  timezone: z.string().max(60).refine(isTimezone, "Unknown timezone").default("UTC"),
});

export const GET = route(({ userId, query }) => {
  const { days, timezone } = schema.parse(query);
  return getAnalytics(userId, days, timezone);
});
