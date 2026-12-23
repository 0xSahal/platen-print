/** A calendar day from a URL as midnight UTC, or null when it is missing, malformed or not a real date. */
export function dayParam(s?: string | null): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(s) ? d : null;
}
export const nextDay = (d: Date) => new Date(d.getTime() + 86_400_000);
