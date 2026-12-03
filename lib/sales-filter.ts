import { addDays, addMonths, firstDayOfMonth, pragueDate, startOfPragueDay } from "./time";

export const RANGES = ["today", "yesterday", "month", "prevmonth", "custom", "all"] as const;
export type Range = (typeof RANGES)[number];
const STATUSES = ["pending", "confirmed", "failed_permanent", "not_reportable"] as const;

export interface ResolvedFilter {
  range: Range;
  fromDay: string;
  toDay: string; // inclusive, for display / inputs
  from: Date;
  to: Date; // exclusive
  status?: (typeof STATUSES)[number];
  /** Search in receipt number / customer, LIKE wildcards escaped. */
  q?: string;
  qRaw: string;
  /** "production" | "playground" | "all"; undefined = use the user's current environment. */
  env?: "production" | "playground" | "all";
  query: string;
}

/** Turns ?range=&from=&to=&status= into a Prague-calendar date range. */
export function resolveFilter(params: Record<string, string | string[] | undefined>, now = new Date()): ResolvedFilter {
  const get = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : params[k]) ?? "";
  const range = (RANGES as readonly string[]).includes(get("range")) ? (get("range") as Range) : "today";
  const today = pragueDate(now);
  const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s);

  let fromDay: string;
  let toDay: string;
  switch (range) {
    case "yesterday":
      fromDay = toDay = addDays(today, -1);
      break;
    case "month":
      fromDay = firstDayOfMonth(today);
      toDay = today;
      break;
    case "prevmonth":
      fromDay = addMonths(today, -1);
      toDay = addDays(firstDayOfMonth(today), -1);
      break;
    case "custom":
      fromDay = isDay(get("from")) ? get("from") : today;
      toDay = isDay(get("to")) ? get("to") : fromDay;
      if (toDay < fromDay) [fromDay, toDay] = [toDay, fromDay];
      break;
    case "all":
      fromDay = "2026-01-01";
      toDay = addDays(today, 1);
      break;
    default:
      fromDay = toDay = today;
  }

  const status = (STATUSES as readonly string[]).includes(get("status")) ? (get("status") as ResolvedFilter["status"]) : undefined;
  const qRaw = get("q").trim().slice(0, 50);
  const env = (["production", "playground", "all"] as const).find((e) => e === get("env"));
  const q = new URLSearchParams({ range });
  if (range === "custom") {
    q.set("from", fromDay);
    q.set("to", toDay);
  }
  if (status) q.set("status", status);
  if (qRaw) q.set("q", qRaw);
  if (env) q.set("env", env);
  return {
    range,
    fromDay,
    toDay,
    from: startOfPragueDay(fromDay),
    to: startOfPragueDay(addDays(toDay, 1)),
    status,
    q: qRaw ? qRaw.replace(/[\\%_]/g, "\\$&") : undefined,
    qRaw,
    env,
    query: q.toString(),
  };
}

/** The environment whose sales to show: explicit ?env=, else the user's current one. */
export function effectiveEnvironment(f: ResolvedFilter, current: "production" | "playground"): "production" | "playground" | undefined {
  if (f.env === "all") return undefined;
  return f.env ?? current;
}
