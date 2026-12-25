import { dateTime } from "@/lib/format";

export function DateTime({ value }) {
  return <time dateTime={new Date(value).toISOString()}>{dateTime(value)}</time>;
}
