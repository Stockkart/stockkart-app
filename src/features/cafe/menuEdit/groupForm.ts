/**
 * The extras group form's rules, without a screen (web `ExtraGroupsEditor.tsx`, server
 * `CafeMenuVerticalValidator.validateGroups` and `ExtraGroups.normalize`):
 * - a group needs a name and at least one named option; an option's price is 0 or more;
 * - `0 ≤ min ≤ max ≤ options`, `max ≥ 1`, and `required` exactly when `min ≥ 1`;
 * - ids are never typed: a saved group and its saved options keep theirs whatever they are
 *   renamed to; a new group or option is sent without one and the server makes a slug of its name.
 * A group is the shop's, shared by every dish that offers it.
 */
import type { ExtraGroup } from '../../../api/cafeContracts';
import type { SaveExtraGroup, SaveFoodType } from '../../../api/cafeMenuContracts';
import { t } from '../../../i18n';
import { rupeesShort } from '../../../lib/money';

export interface OptionDraft {
  /** Undefined for an option added now. */
  id?: string;
  name: string;
  price: string;
  foodType: SaveFoodType;
  available: boolean;
}

export interface GroupDraft {
  name: string;
  required: boolean;
  min: number;
  max: number;
  options: OptionDraft[];
}

const emptyOption = (): OptionDraft => ({ name: '', price: '', foodType: 'NONE', available: true });

/** A new group: optional, up to one pick, two empty option rows to type in. */
export function groupDraftOf(group: ExtraGroup | null): GroupDraft {
  if (!group) {
    return { name: '', required: false, min: 0, max: 1, options: [emptyOption(), emptyOption()] };
  }
  return {
    name: group.name,
    required: group.required,
    min: group.min,
    max: group.max,
    options: group.options.map((o) => ({
      id: o.id,
      name: o.name,
      price: o.price != null && o.price > 0 ? String(o.price) : '',
      foodType: o.foodType ?? 'NONE',
      available: o.available !== false,
    })),
  };
}

export function withOption(draft: GroupDraft): GroupDraft {
  return { ...draft, options: [...draft.options, emptyOption()] };
}

const named = (draft: GroupDraft) => draft.options.filter((o) => o.name.trim() !== '');

/** Required on = the guest must pick one (as the web sets it); off = up to `max`, none needed. */
export function withRequired(draft: GroupDraft, required: boolean): GroupDraft {
  return required
    ? { ...draft, required: true, min: 1, max: Math.max(1, draft.max) }
    : { ...draft, required: false, min: 0, max: Math.max(1, draft.max) };
}

/** The most that can be picked, kept between the least and the number of options. */
export function withMax(draft: GroupDraft, max: number): GroupDraft {
  const top = Math.max(1, named(draft).length);
  const next = Math.min(Math.max(max, 1, draft.min), top);
  return { ...draft, max: next };
}

/** The least that must be picked (a required group only), kept between 1 and the most. */
export function withMin(draft: GroupDraft, min: number): GroupDraft {
  if (!draft.required) return draft;
  return { ...draft, min: Math.min(Math.max(min, 1), draft.max) };
}

/** An option's price as typed: blank is free; null when it is not an amount of 0 or more. */
export function optionPrice(text: string): number | null {
  const cleaned = text.replace(/[,\s₹]/g, '');
  if (cleaned === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type GroupProblemKey = 'name' | 'options' | 'pick' | `option-${number}`;

export function groupProblems(draft: GroupDraft): Partial<Record<GroupProblemKey, string>> {
  const out: Partial<Record<GroupProblemKey, string>> = {};
  if (draft.name.trim() === '') out.name = t('menuEdit.needGroupName');
  const seen = new Set<string>();
  draft.options.forEach((o, i) => {
    const name = o.name.trim().toLowerCase();
    if (name === '') {
      if (o.price.trim() !== '') out[`option-${i}`] = t('menuEdit.needOptionName');
      return;
    }
    if (seen.has(name)) out[`option-${i}`] = t('menuEdit.optionTwice');
    else if (optionPrice(o.price) == null) out[`option-${i}`] = t('menuEdit.optionPriceWrong');
    seen.add(name);
  });
  const count = named(draft).length;
  if (count === 0) out.options = t('menuEdit.needOption');
  else if (draft.max > count || draft.min > draft.max) {
    out.pick = t('menuEdit.pickTooMany', { count });
  }
  return out;
}

/** The group a save sends: unnamed rows dropped, saved ids kept, new ones left to the server. */
export function groupOf(draft: GroupDraft, base: ExtraGroup | null): SaveExtraGroup {
  return {
    ...(base ? { id: base.id } : {}),
    name: draft.name.trim(),
    required: draft.required,
    min: draft.required ? Math.max(1, draft.min) : 0,
    max: draft.max,
    options: named(draft).map((o) => ({
      ...(o.id ? { id: o.id } : {}),
      name: o.name.trim(),
      price: optionPrice(o.price) ?? 0,
      foodType: o.foodType,
      available: o.available,
    })),
  };
}

/** "Must choose 1", "Must choose 1 to 2", "Up to 2, if wanted". */
export function groupRuleText(group: Pick<ExtraGroup, 'required' | 'min' | 'max'>): string {
  if (!group.required) return t('menuEdit.ruleUpTo', { count: group.max });
  if (group.min === group.max) return t('menuEdit.ruleExactly', { count: group.max });
  return t('menuEdit.ruleBetween', { min: group.min, max: group.max });
}

/** "Dairy milk, Oat milk +₹ 40": a group's options on its row. */
export function groupOptionsText(group: Pick<ExtraGroup, 'options'>): string {
  return group.options
    .map((o) => (o.price != null && o.price > 0 ? `${o.name} +${rupeesShort(o.price)}` : o.name))
    .join(', ');
}
