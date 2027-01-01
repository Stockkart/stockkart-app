/**
 * Pieces the attendance screens share: the month switcher (back / next arrows and a sheet of the
 * last twelve months, never past the current one), the sessions editor (one check-in → check-out
 * pair per card, built on `TimeField`), and a day's flags as chips.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  AppText,
  Chip,
  FieldRow,
  Icon,
  IconButton,
  OptionSheet,
  TextButton,
} from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';
import { addMonths } from '../../../components/calendarGrid';
import { TimeField } from '../TimeField';
import type { DayFlag } from '../today';
import {
  BLANK_SESSION,
  MAX_SESSIONS,
  nextMorningFlags,
  type DraftSession,
  type SessionProblem,
} from './dayEdit';
import { monthText, recentMonths } from './register';

const ARROW = 22;
const ARROW_BOX = 48;
const LABEL_HEIGHT = 48;
const CHEVRON = 18;
const PRESSED = 0.85;

/** The month a register screen shows: one tap back or forward, or pick from the last twelve. */
export function MonthSwitcher({
  month,
  current,
  onChange,
  testID,
}: {
  month: string;
  /** The server's current month: there is nothing after it. */
  current: string;
  onChange: (month: string) => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [picking, setPicking] = useState(false);
  const months = recentMonths(current);
  const options = (months.includes(month) ? months : [...months, month]).map((m) => ({
    value: m,
    label: monthText(m),
  }));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} testID={testID}>
      <IconButton
        icon="monthBack"
        label={t('staffAttReg.monthBefore')}
        size={ARROW}
        onPress={() => onChange(addMonths(month, -1))}
        testID={`${testID}-back`}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('staffAttReg.pickMonth', { month: monthText(month) })}
        onPress={() => setPicking(true)}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: LABEL_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.xs,
          opacity: pressed ? PRESSED : 1,
        })}
        testID={`${testID}-label`}
      >
        <AppText variant="heading">{monthText(month)}</AppText>
        <Icon name="chevronDown" size={CHEVRON} color="textSecondary" />
      </Pressable>
      {month < current ? (
        <IconButton
          icon="monthNext"
          label={t('staffAttReg.monthAfter')}
          size={ARROW}
          onPress={() => onChange(addMonths(month, 1))}
          testID={`${testID}-next`}
        />
      ) : (
        <View style={{ width: ARROW_BOX }} />
      )}
      <OptionSheet
        visible={picking}
        title={t('staffAttReg.month')}
        options={options}
        value={month}
        onPick={(value) => {
          setPicking(false);
          onChange(value);
        }}
        onCancel={() => setPicking(false)}
        testID={`${testID}-sheet`}
      />
    </View>
  );
}

/**
 * The day's check-in → check-out pairs. Each pair is one row of two time boxes under a small
 * "Check-in 2" heading with Remove; "Add another check-in" adds a pair after the last, up to the
 * server's ten. The first problem shows under its box.
 */
export function SessionsEditor({
  sessions,
  onChange,
  problem,
  nextMorningBefore,
  testID,
}: {
  sessions: readonly DraftSession[];
  onChange: (sessions: DraftSession[]) => void;
  problem: SessionProblem | null;
  /** Night hours: said under the rows, and a time on the next morning is tagged. */
  nextMorningBefore?: string | null;
  testID: string;
}) {
  const { tokens } = useTheme();
  const set = (i: number, patch: Partial<DraftSession>) =>
    onChange(sessions.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const next = nextMorningFlags(
    sessions.flatMap((s) => [s.in, s.out]),
    nextMorningBefore,
  );
  const many = sessions.length > 1;
  const messageFor = (i: number, field: 'in' | 'out') =>
    problem && problem.index === i && problem.field === field ? problem.message : undefined;
  return (
    <View style={{ gap: tokens.space.sm }} testID={testID}>
      {sessions.map((s, i) => {
        const last = i === sessions.length - 1;
        return (
          <View key={i} style={{ gap: tokens.space.xs }} testID={`${testID}-${i}`}>
            {many ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: tokens.space.xl,
                }}
              >
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  style={{ flexGrow: 1, flexShrink: 0 }}
                >
                  {t('staffAttDay.sessionN', { n: i + 1 })}
                </AppText>
                <View style={{ flexShrink: 0 }}>
                  <TextButton
                    label={t('staffAttDay.remove')}
                    accessibilityLabel={t('staffAttDay.removeN', { n: i + 1 })}
                    onPress={() => onChange(sessions.filter((_, j) => j !== i))}
                    testID={`${testID}-${i}-remove`}
                  />
                </View>
              </View>
            ) : null}
            <FieldRow>
              <TimeField
                label={next[2 * i] ? t('staffAttDay.checkInNext') : t('staffAttDay.checkIn')}
                value={s.in}
                onChangeText={(value) => set(i, { in: value })}
                error={messageFor(i, 'in')}
                labelMinLines={next[2 * i] || next[2 * i + 1] ? 2 : undefined}
                testID={`${testID}-${i}-in`}
              />
              <TimeField
                label={next[2 * i + 1] ? t('staffAttDay.checkOutNext') : t('staffAttDay.checkOut')}
                value={s.out}
                onChangeText={(value) => set(i, { out: value })}
                error={messageFor(i, 'out')}
                helper={last ? t('staffAttDay.outEmpty') : undefined}
                labelMinLines={next[2 * i] || next[2 * i + 1] ? 2 : undefined}
                testID={`${testID}-${i}-out`}
              />
            </FieldRow>
          </View>
        );
      })}
      {nextMorningBefore ? (
        <AppText variant="secondary" color="textSecondary" testID={`${testID}-night`}>
          {t('staffAttDay.nightHelp', { time: nextMorningBefore })}
        </AppText>
      ) : null}
      {sessions.length < MAX_SESSIONS ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <TextButton
            label={t('staffAttDay.addSession')}
            icon="plus"
            onPress={() => onChange([...sessions, { ...BLANK_SESSION }])}
            testID={`${testID}-add`}
          />
        </View>
      ) : null}
    </View>
  );
}

/** A day's flags as chips that wrap; the words carry the meaning, the tint only helps. */
export function FlagChips({ flags, testID }: { flags: readonly DayFlag[]; testID: string }) {
  const { tokens } = useTheme();
  if (flags.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.xs }} testID={testID}>
      {flags.map((flag) => (
        <Chip
          key={flag.text}
          label={flag.text}
          tone={flag.tone}
          icon={flag.tone === 'neutral' ? undefined : 'warning'}
        />
      ))}
    </View>
  );
}
