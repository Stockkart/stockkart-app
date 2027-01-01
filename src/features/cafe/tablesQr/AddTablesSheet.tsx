/**
 * Add tables (the web's `AddTablesDialog.tsx`): one table by name, or many in one go ("T13 to
 * T20"). Many starts at the number after the highest table with the same start and skips nothing
 * silently: names already taken are listed and block the press. A cafe with no tables opens on
 * "Many tables", one that has tables opens on "One table".
 *
 * The button is never dead: pressed with something missing it says what. Tables are made one after
 * another, in order (the screen's `onAdd`), and the sheet stays open with the server's words when
 * one is refused.
 */
import { useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FieldRow,
  FormField,
  Notice,
  PrimaryButton,
} from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';
import {
  boxNumber,
  cleanTableName,
  MAX_TABLES_AT_ONCE,
  namesPreview,
  nextTableNumber,
  TABLE_NAME_MAX,
  TABLE_PREFIX_MAX,
  tableRange,
  takenNames,
  tooManyTables,
} from './tableNames';

type Mode = 'one' | 'many';

export interface AddProgress {
  done: number;
  count: number;
}

export interface AddTablesSheetProps {
  /** Names the shop's tables have now. */
  existing: readonly string[];
  /** Makes the tables in order; resolves with null when all were made, else what to show. */
  onAdd: (names: string[], progress: (p: AddProgress) => void) => Promise<string | null>;
  onClose: () => void;
}

const DEFAULT_PREFIX = 'T';

export function AddTablesSheet({ existing, onAdd, onClose }: AddTablesSheetProps) {
  const { tokens } = useTheme();
  const [mode, setMode] = useState<Mode>(existing.length === 0 ? 'many' : 'one');
  const [name, setName] = useState('');
  const [prefix, setPrefix] = useState(DEFAULT_PREFIX);
  const [fromText, setFromText] = useState(() => String(nextTableNumber(existing, DEFAULT_PREFIX)));
  const [toText, setToText] = useState(() => String(nextTableNumber(existing, DEFAULT_PREFIX) + 3));
  const [problem, setProblem] = useState<string | undefined>();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [progress, setProgress] = useState<AddProgress | null>(null);
  const busy = progress != null;

  const from = boxNumber(fromText);
  const to = boxNumber(toText);
  const one = cleanTableName(name);
  const names = mode === 'one' ? (one ? [one] : []) : tableRange(prefix, from, to);
  const taken = takenNames(names, existing);
  const tooMany = mode === 'many' && tooManyTables(from, to);

  function changed<T>(set: (value: T) => void) {
    return (value: T) => {
      setProblem(undefined);
      setRefusal(null);
      set(value);
    };
  }

  async function add() {
    if (busy) return;
    if (names.length === 0) {
      setProblem(
        mode === 'one'
          ? t('cafe.tableNameNeeded')
          : tooMany
          ? t('cafeTbl.tooMany', { max: MAX_TABLES_AT_ONCE })
          : t('cafeTbl.rangeNeeded'),
      );
      return;
    }
    if (taken.length > 0) return;
    setRefusal(null);
    setProgress({ done: 0, count: names.length });
    const failed = await onAdd(names, setProgress);
    setProgress(null);
    if (failed == null) onClose();
    else setRefusal(failed);
  }

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={busy ? () => undefined : onClose}
      testID="table-name"
      title={t('cafeTbl.addTables')}
    >
      <View style={{ gap: tokens.space.sm }}>
        <ChoiceChips<Mode>
          label={t('cafeTbl.howMany')}
          layout="fill"
          value={mode}
          onChange={changed(setMode)}
          choices={[
            { value: 'many', label: t('cafeTbl.many') },
            { value: 'one', label: t('cafeTbl.one') },
          ]}
          testID="table-add-mode"
        />
        {mode === 'one' ? (
          <FormField
            label={t('cafe.tableName')}
            value={name}
            onChangeText={changed(setName)}
            maxLength={TABLE_NAME_MAX}
            autoFocus
            helper={t('cafeTbl.oneHelper')}
            error={problem}
            testID="table-name-input"
          />
        ) : (
          <>
            <FormField
              label={t('cafeTbl.prefix')}
              value={prefix}
              maxLength={TABLE_PREFIX_MAX}
              onChangeText={changed((text: string) => {
                setPrefix(text);
                const next = nextTableNumber(existing, text);
                const span = Number.isInteger(from) && Number.isInteger(to) ? to - from : 3;
                setFromText(String(next));
                setToText(String(next + Math.max(0, span)));
              })}
              testID="table-add-prefix"
            />
            <FieldRow>
              <FormField
                label={t('cafeTbl.from')}
                value={fromText}
                numeric="whole"
                onChangeText={changed((text: string) => setFromText(text.replace(/\D/g, '')))}
                error={problem ? ' ' : undefined}
                testID="table-add-from"
              />
              <FormField
                label={t('cafeTbl.to')}
                value={toText}
                numeric="whole"
                onChangeText={changed((text: string) => setToText(text.replace(/\D/g, '')))}
                error={problem ? ' ' : undefined}
                testID="table-add-to"
              />
            </FieldRow>
            {problem ? (
              <AppText
                variant="secondary"
                color="danger"
                accessibilityLiveRegion="polite"
                testID="table-add-problem"
              >
                {problem}
              </AppText>
            ) : null}
          </>
        )}
        {names.length > 0 ? (
          <AppText
            variant="secondary"
            color="textSecondary"
            accessibilityLiveRegion="polite"
            testID="table-add-preview"
          >
            {names.length === 1
              ? t('cafeTbl.addsOne', { names: names[0] ?? '' })
              : t('cafeTbl.addsMany', { count: names.length, names: namesPreview(names) })}
          </AppText>
        ) : tooMany && !problem ? (
          <AppText variant="secondary" color="textSecondary" testID="table-add-too-many">
            {t('cafeTbl.tooMany', { max: MAX_TABLES_AT_ONCE })}
          </AppText>
        ) : null}
        {taken.length > 0 ? (
          <Notice
            tone="warning"
            title={t('cafeTbl.taken', { names: taken.join(', ') })}
            testID="table-add-taken"
          />
        ) : null}
        {refusal ? <Notice tone="danger" title={refusal} testID="table-add-refused" /> : null}
        <PrimaryButton
          label={
            progress
              ? t('cafeTbl.adding', { done: progress.done, count: progress.count })
              : names.length > 1
              ? t('cafeTbl.addCount', { count: names.length })
              : t('cafe.addTable')
          }
          onPress={() => void add()}
          loading={busy}
          disabled={busy}
          testID="table-name-save"
        />
      </View>
    </BottomSheet>
  );
}
