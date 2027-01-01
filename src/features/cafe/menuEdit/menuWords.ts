/**
 * What the menu editor says, in plain words, when a save stops or fails: never a revision number,
 * never "conflict". Pure.
 */
import { t } from '../../../i18n';
import type { StringId } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { isRevisionClash, type SaveOutcome } from './menuSave';
import type { DishField, OpProblem } from './menuOps';

const FIELD: Record<DishField, StringId> = {
  name: 'menuEdit.fieldName',
  price: 'menuEdit.fieldPrice',
  station: 'menuEdit.fieldStation',
  foodType: 'menuEdit.fieldFoodType',
  spicy: 'menuEdit.fieldSpicy',
  description: 'menuEdit.fieldDescription',
  photo: 'menuEdit.fieldPhoto',
  extras: 'menuEdit.fieldExtras',
  onSale: 'menuEdit.fieldOnSale',
};

export interface SaveMessage {
  title: string;
  line?: string;
}

/** Why a change was not written, and what the user can do. Their edit is still on screen. */
export function problemText(problem: OpProblem): SaveMessage {
  switch (problem.kind) {
    case 'dishGone':
      return { title: t('menuEdit.dishGone'), line: t('menuEdit.dishGoneLine') };
    case 'sectionGone':
      return { title: t('menuEdit.sectionGone'), line: t('menuEdit.sectionGoneLine') };
    case 'groupGone':
      return { title: t('menuEdit.groupGone'), line: t('menuEdit.groupGoneLine') };
    case 'dishChanged':
      return {
        title: t('menuEdit.dishChanged', {
          fields: problem.fields.map((f) => t(FIELD[f])).join(', '),
        }),
        line: t('menuEdit.changedLine'),
      };
    case 'sectionRenamed':
      return {
        title: t('menuEdit.sectionRenamed', { title: problem.title }),
        line: t('menuEdit.changedLine'),
      };
    case 'sectionGrew':
      return {
        title: t('menuEdit.sectionGrew', { names: problem.names.join(', ') }),
        line: t('menuEdit.sectionGrewLine'),
      };
    case 'groupChanged':
      return { title: t('menuEdit.groupChanged'), line: t('menuEdit.changedLine') };
  }
}

/** The notice for an outcome that did not save; null when it saved. */
export function outcomeText(outcome: SaveOutcome): SaveMessage | null {
  if (outcome.kind === 'saved') return null;
  if (outcome.kind === 'stopped') return problemText(outcome.problem);
  // Two clashes in a row: someone is saving the menu right now. No revision numbers on screen.
  if (isRevisionClash(outcome.error)) {
    return { title: t('menuEdit.busyMenu'), line: t('menuEdit.busyMenuLine') };
  }
  const text = errorText(outcome.error);
  return { title: text.title, line: text.line };
}
