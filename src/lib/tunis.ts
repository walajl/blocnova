/**
 * The hospital's clock, whatever zone the device is set to: a PC left on « Paris »
 * would otherwise plan, bound and print every case an hour off in summer.
 * Tunisia keeps UTC+1 all year (no summer time since 2009), so a typed time
 * becomes an instant with a fixed offset. Another country = a setting, not this.
 */
export const jourTunis = (d: Date = new Date()): string => d.toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

/** « 08:42 » on the given Tunis day (YYYY-MM-DD), as an instant. */
export const heureTunis = (jour: string, h: number, m: number): Date =>
  new Date(`${jour}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+01:00`);

/**
 * The last time it was h:m in Tunis, for past events (an operation's start or end).
 * « 23:40 » typed at 00:20 is yesterday's: read as today it would be in the future.
 * Up to 10 minutes ahead is a clock gap between devices, not tomorrow.
 */
export function derniereHeureTunis(h: number, m: number, maintenant: Date = new Date()): Date {
  const d = heureTunis(jourTunis(maintenant), h, m);
  return d.getTime() > maintenant.getTime() + 10 * 60_000 ? new Date(d.getTime() - 24 * 3600_000) : d;
}

/** Year, month, day, hour and minute on the Tunis wall clock, zero-padded. */
export function partiesTunis(d: Date): { a: string; mo: string; j: string; h: string; mi: string } {
  const [a, mo, j, h, mi] = d
    .toLocaleString('sv-SE', { timeZone: 'Africa/Tunis', hourCycle: 'h23' })
    .split(/\D+/);
  return { a, mo, j, h, mi };
}
