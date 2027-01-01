/**
 * A table's name and its colour on Dine In, in one place (the web's `EditTableDialog.tsx`). Only
 * what changed is sent; nothing changed just closes.
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { CafeTable, CafeTableInput } from '../../../api/cafeContracts';
import type { TableColor } from '../../../api/cafeTableContracts';
import { AppText, BottomSheet, ChoiceChips, FormField, PrimaryButton } from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';
import { colorChoices, isTableColor, tableChanges } from './tableColors';
import { cleanTableName, TABLE_NAME_MAX } from './tableNames';

export interface EditTableSheetProps {
  table: CafeTable;
  saving: boolean;
  /** The server's refusal of the last save, word for word. */
  refusal?: string | null;
  onSave: (input: CafeTableInput) => void;
  onClose: () => void;
}

export function EditTableSheet({ table, saving, refusal, onSave, onClose }: EditTableSheetProps) {
  const { tokens } = useTheme();
  const [name, setName] = useState(table.name);
  const [color, setColor] = useState<TableColor | 'none'>(
    isTableColor(table.color) ? table.color : 'none',
  );
  const [problem, setProblem] = useState<string | undefined>();

  function save() {
    if (saving) return;
    if (cleanTableName(name) === '') {
      setProblem(t('cafe.tableNameNeeded'));
      return;
    }
    const input = tableChanges(table, name, color);
    if (input) onSave(input);
    else onClose();
  }

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID="table-edit"
      title={t('cafeTbl.editTitle', { name: table.name })}
    >
      <View style={{ gap: tokens.space.sm }}>
        <FormField
          label={t('cafe.tableName')}
          value={name}
          onChangeText={(text) => {
            setProblem(undefined);
            setName(text);
          }}
          maxLength={TABLE_NAME_MAX}
          helper={t('cafe.tableNameHelper')}
          error={problem ?? refusal ?? undefined}
          testID="table-edit-name"
        />
        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="secondary" color="textSecondary">
            {t('cafeTbl.colorOnDineIn')}
          </AppText>
          <ChoiceChips<TableColor | 'none'>
            label={t('cafeTbl.colorOnDineIn')}
            layout="wrap"
            value={color}
            onChange={setColor}
            choices={colorChoices()}
            testID="table-edit-color"
          />
        </View>
        <PrimaryButton
          label={t('cafe.save')}
          onPress={save}
          loading={saving}
          disabled={saving}
          testID="table-edit-save"
        />
      </View>
    </BottomSheet>
  );
}
