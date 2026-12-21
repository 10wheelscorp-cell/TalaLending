export const manilaToday = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000,
  );
export const dateLabel = (date?: string | null, short = false) =>
  date
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: date.length > 10 ? "Asia/Manila" : "UTC",
        month: short ? "short" : "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date(date.length > 10 ? date : `${date}T00:00:00Z`))
    : "—";
export const weekStart = (date: string) =>
  addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
export function rangeFor(
  period: string,
  today = manilaToday(),
): [string, string] {
  const month = today.slice(0, 7) + "-01";
  const d = new Date(`${month}T00:00:00Z`);
  const next = new Date(d);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const prev = new Date(d);
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const week = weekStart(today);
  switch (period) {
    case "Today":
      return [today, today];
    case "This Week":
      return [week, addDays(week, 6)];
    case "Last Week":
      return [addDays(week, -7), addDays(week, -1)];
    case "This Month":
      return [month, addDays(next.toISOString().slice(0, 10), -1)];
    case "Last Month":
      return [prev.toISOString().slice(0, 10), addDays(month, -1)];
    case "This Year":
      return [today.slice(0, 4) + "-01-01", today.slice(0, 4) + "-12-31"];
    default:
      return ["1900-01-01", "9999-12-31"];
  }
}
export const inRange = (date: string, range: [string, string]) =>
  date >= range[0] && date <= range[1];
