/**
 * Packaging units (GST UQCs) and "1 × N" packs, mirroring inventory-api `PackagingUnitService`:
 * - a unit that is its own pack (`defaultPackUqc === uqc`: BOX, BTL, PAC, …) must be 1 × 1;
 * - a PACK_ONLY unit (MLT, LTR, …) needs N above 1 (the web's rule; the server only needs > 0);
 * - a unit that does not allow packs takes no N;
 * - an unknown code is accepted as a plain unit.
 */

/** One entry of `GET /inventory/packaging-units` (`PackagingUnitDto`). */
export interface PackagingUnit {
  uqc: string;
  label: string;
  category?: string | null;
  sellUnitRule: 'FRACTIONAL_BASE' | 'PACK_ONLY' | string;
  defaultPackUqc: string | null;
  allowsUnitsPerPack: boolean;
  registrationHint?: string | null;
  sellHint?: string | null;
}

export type PackagingProblem =
  | 'packaging.unitMissing'
  | 'packaging.selfPack'
  | 'packaging.needsPack'
  | 'packaging.noPack';

/** What is wrong with `unitsPerPack` for `unit`, or null. `unitsPerPack` of 0/1/null = no pack. */
export function packagingProblem(
  unit: PackagingUnit | null | undefined,
  unitsPerPack: number | null | undefined,
): PackagingProblem | null {
  if (!unit) return 'packaging.unitMissing';
  const n = unitsPerPack ?? 0;
  if (unit.defaultPackUqc === unit.uqc && n > 1) return 'packaging.selfPack';
  if (unit.sellUnitRule === 'PACK_ONLY' && n <= 1) return 'packaging.needsPack';
  if (!unit.allowsUnitsPerPack && unit.sellUnitRule !== 'PACK_ONLY' && n > 1)
    return 'packaging.noPack';
  return null;
}

/** The unit for a code, matched case-insensitively. */
export function findUnit(
  units: readonly PackagingUnit[],
  code: string | null | undefined,
): PackagingUnit | null {
  const wanted = (code ?? '').trim().toUpperCase();
  if (!wanted) return null;
  return units.find((u) => u.uqc.toUpperCase() === wanted) ?? null;
}
