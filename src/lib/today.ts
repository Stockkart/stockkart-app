/** Today in India (`yyyy-MM-dd`, IST), whatever the phone's time zone is set to. */
export function todayIst(now: number = Date.now()): string {
  return new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** `day` moved by `n` days (`yyyy-MM-dd`). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
