/** inventory-api takes a purchase (invoice) date within 30 days either side of today (`InventoryValidator`). */
export const PURCHASE_DATE_WINDOW_DAYS = 30;

/** `yyyy-MM-dd` days between `a` and `b` (b − a). */
export function daysBetween(a: string, b: string): number {
  const ms = (day: string) => {
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

export function purchaseDateOk(day: string, today: string): boolean {
  return Math.abs(daysBetween(today, day)) <= PURCHASE_DATE_WINDOW_DAYS;
}
