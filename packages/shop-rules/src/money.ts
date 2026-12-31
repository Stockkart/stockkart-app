/** Rounds to paise (2 decimals), half away from zero, the way inventory-api stores money. */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return (Math.sign(value) * Math.round(Math.abs(value) * 100)) / 100;
}
