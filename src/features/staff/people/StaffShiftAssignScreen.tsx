/**
 * Give a shift to several people at once (the web's tick boxes + "Assign shift" on the Employees
 * page): choose the shift (or the shop's hours) and the day it starts, then tick the people
 * (search narrows the list; "Everyone shown" ticks what is listed). The server takes up to 200
 * people a time and removes their own hours; the screen says how many of the ticked have them
 * before saving, and shows the server's count afterwards.
 */
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Employee } from '../../../api/contracts';
import type { ShiftChangeResult } from '../../../api/staffPeopleCalls';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SearchField,
  SkeletonList,
  SummaryBar,
  TextButton,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { todayIst } from '../../../lib/today';
import { useLoad } from '../../../lib/useLoad';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  hasOwnHours,
  hoursSourceLabel,
  SHIFT_CHANGE_MAX,
  shiftChangeBody,
  shiftOptions,
} from './hours';
import { ShiftPicker } from './ShiftPicker';

const PAGE = 100;

/** "3 people now on Morning. 1 who left was skipped.": the server's counts in a sentence. */
export function assignedLine(result: ShiftChangeResult, shift: string): string {
  return [
    tn('staffShiftAssign.done', result.changed, { shift }),
    result.skipped > 0 ? tn('staffShiftAssign.skipped', result.skipped) : null,
  ]
    .filter(Boolean)
    .join(' ');
}

export function StaffShiftAssignScreen() {
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(async () => {
    const [settings, first] = await Promise.all([
      client.peopleSettings().catch(() => null),
      client.peopleList({ status: 'ACTIVE', page: 0, size: PAGE }),
    ]);
    // The server takes 200 people a time: the first two pages of the name-ordered list.
    const second =
      first.page.totalPages > 1
        ? await client.peopleList({ status: 'ACTIVE', page: 1, size: PAGE })
        : null;
    return {
      settings,
      people: [...first.items, ...(second?.items ?? [])],
      total: first.page.totalItems,
    };
  }, [client, shop.shopId]);
  const [shiftId, setShiftId] = useState('');
  const [from, setFrom] = useState(todayIst());
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const inFlight = useRef(false);

  const people = useMemo(() => state.data?.people ?? [], [state.data]);
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return people;
    return people.filter((e) =>
      [e.name, e.code, e.designation, e.phone].some((v) => (v ?? '').toLowerCase().includes(q)),
    );
  }, [people, text]);
  const options = shiftOptions(state.data?.settings ?? null);
  const chosen = people.filter((e) => ticked.has(e.id));
  const withOwn = chosen.filter(hasOwnHours).length;
  const allShown = shown.length > 0 && shown.every((e) => ticked.has(e.id));

  function toggle(e: Employee) {
    setMessage(null);
    setDone(null);
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(e.id)) next.delete(e.id);
      else next.add(e.id);
      return next;
    });
  }

  function toggleShown() {
    setMessage(null);
    setTicked((prev) => {
      const next = new Set(prev);
      for (const e of shown) {
        if (allShown) next.delete(e.id);
        else next.add(e.id);
      }
      return next;
    });
  }

  async function save() {
    if (inFlight.current) return;
    if (chosen.length === 0) {
      setMessage(t('staffShiftAssign.pickPeople'));
      return;
    }
    if (chosen.length > SHIFT_CHANGE_MAX) {
      setMessage(t('staffShiftAssign.tooMany', { max: SHIFT_CHANGE_MAX }));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const result = await client.changeShifts(
        shiftChangeBody(
          chosen.map((e) => e.id),
          shiftId,
          from,
        ),
      );
      setDone(assignedLine(result, options.find((o) => o.id === shiftId)?.label ?? ''));
      setTicked(new Set());
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffShiftAssign.title')}
      area="people"
      testID="shift-assign"
      footer={(gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && state.data ? (
          <SummaryBar
            text={tn('staffShiftAssign.ticked', chosen.length)}
            message={message ?? undefined}
          >
            <PrimaryButton
              label={t('staffShiftAssign.save')}
              onPress={() => void save()}
              loading={busy}
              disabled={busy}
              testID="shift-assign-save"
            />
          </SummaryBar>
        ) : null
      }
    >
      {(gate) =>
        !gate.can('ADD_EDIT_EMPLOYEES') ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID="shift-assign-not-allowed" />
        ) : state.status === 'failed' && !state.data ? (
          <LoadFailed error={state.error} onRetry={reload} testID="shift-assign-error" />
        ) : !state.data ? (
          <SkeletonList rows={5} testID="shift-assign-loading" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            {done ? <Notice tone="success" title={done} testID="shift-assign-done" /> : null}
            <ActionFailed error={failure} testID="shift-assign-save-error" />
            <ShiftPicker
              options={options}
              shiftId={shiftId}
              onShift={setShiftId}
              from={from}
              onFrom={setFrom}
              testID="shift-assign-pick"
            />
            <AppText variant="heading">{t('staffShiftAssign.who')}</AppText>
            <SearchField
              value={text}
              onChangeText={setText}
              placeholder={t('staffPeople.search')}
              label={t('staffPeople.search')}
              clearLabel={t('common.clear')}
              testID="shift-assign-search"
            />
            {state.data.total > people.length ? (
              <AppText color="textSecondary" testID="shift-assign-first">
                {t('staffShiftAssign.firstOnly', { shown: people.length, total: state.data.total })}
              </AppText>
            ) : null}
            {shown.length === 0 ? (
              <EmptyState sentence={t('staffPeople.noMatch')} testID="shift-assign-none" />
            ) : (
              <>
                <TextButton
                  label={
                    allShown ? t('staffShiftAssign.untickShown') : t('staffShiftAssign.tickShown')
                  }
                  onPress={toggleShown}
                  testID="shift-assign-all"
                />
                <ListCard testID="shift-assign-people">
                  {shown.map((e, i) => (
                    <ListRow
                      key={e.id}
                      icon={ticked.has(e.id) ? 'check' : 'person'}
                      label={e.name}
                      line={dotJoin(e.code, e.designation, hoursSourceLabel(e))}
                      onPress={() => toggle(e)}
                      accessibilityLabel={
                        ticked.has(e.id)
                          ? t('staffShiftAssign.tickedName', { name: e.name })
                          : e.name
                      }
                      last={i === shown.length - 1}
                      testID={`shift-assign-row-${e.id}`}
                    />
                  ))}
                </ListCard>
              </>
            )}
            {withOwn > 0 ? (
              <Notice
                tone="warning"
                title={tn('staffShiftAssign.removesOwn', withOwn)}
                testID="shift-assign-removes-own"
              />
            ) : null}
          </View>
        )
      }
    </StaffScreen>
  );
}
