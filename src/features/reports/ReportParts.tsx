/**
 * Pieces every wave 4 report screen shares: the period chips with the calendar sheet for Custom,
 * a summary card of server figures, a report row card, the error notice that answers a busy
 * server calmly (503 + `Retry-After`: Try again appears once the wait is over), an "Open on
 * computer" row, and sharing a report file (PDF / Excel / JSON) with one share in flight.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  Chip,
  DateSheet,
  dayLabel,
  Icon,
  ListCard,
  ListRow,
  Notice,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { busyWait } from '../../lib/busy';
import { errorText } from '../../lib/errors';
import { downloadProblem, type FileType } from '../../lib/reportFiles';
import {
  makePeriod,
  PERIOD_CHOICES,
  type DayRange,
  type Period,
  type PeriodChoice,
} from '../../lib/reportPeriod';
import { todayIst } from '../../lib/today';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import type { Figure, ReportItem } from './reportView';

const PERIOD_LABEL: Record<PeriodChoice, StringId> = {
  today: 'period.today',
  week: 'period.week',
  month: 'period.month',
  lastMonth: 'period.lastMonth',
  custom: 'period.custom',
};

/** "1 Dec 2026 – 31 Dec 2026", or one day. */
export function rangeLabel(range: DayRange): string {
  return range.from === range.to
    ? dayLabel(range.from)
    : t('period.range', { from: dayLabel(range.from), to: dayLabel(range.to) });
}

/** This month, the default period of every report. */
export function defaultPeriod(): Period {
  return makePeriod('month', todayIst());
}

/**
 * Today · This week · This month · Last month · Custom. Custom opens the calendar twice, From
 * then To (never a day after today), and keeps the last custom days for the next tap.
 */
export function PeriodChips({
  value,
  onChange,
  testID,
}: {
  value: Period;
  onChange: (period: Period) => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const today = todayIst();
  const [step, setStep] = useState<'from' | 'to' | null>(null);
  const [from, setFrom] = useState(value.from);
  const choices: readonly Choice<PeriodChoice>[] = PERIOD_CHOICES.map((c) => ({
    value: c,
    label: t(PERIOD_LABEL[c]),
  }));
  return (
    <View style={{ gap: tokens.space.xs }}>
      <ChoiceChips
        choices={choices}
        value={value.choice}
        onChange={(choice) => {
          if (choice === 'custom') {
            setFrom(value.from);
            setStep('from');
          } else {
            onChange(makePeriod(choice, today));
          }
        }}
        label={t('period.label')}
        layout="scroll"
        testID={testID}
      />
      <AppText variant="secondary" color="textSecondary" testID={`${testID}-range`}>
        {rangeLabel(value)}
      </AppText>
      <DateSheet
        visible={step === 'from'}
        title={t('period.from')}
        value={from}
        max={today}
        today={today}
        onDone={(day) => {
          setFrom(day);
          setStep('to');
        }}
        onCancel={() => setStep(null)}
        testID={`${testID}-from`}
      />
      <DateSheet
        visible={step === 'to'}
        title={t('period.to')}
        value={value.to >= from ? value.to : from}
        min={from}
        max={today}
        today={today}
        onDone={(day) => {
          setStep(null);
          onChange(makePeriod('custom', today, { from, to: day }));
        }}
        onCancel={() => setStep(null)}
        testID={`${testID}-to`}
      />
    </View>
  );
}

/** A card of server figures: label on the left, the number on the right. */
export function FigureCard({
  title,
  figures,
  note,
  testID,
}: {
  title?: string;
  figures: readonly Figure[];
  note?: string;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Card testID={testID}>
      <View style={{ gap: tokens.space.sm }}>
        {title ? (
          <AppText variant="heading" accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        <FigureLines figures={figures} testID={testID} />
        {note ? (
          <AppText variant="secondary" color="textMuted">
            {note}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

/** Label on the left, number on the right, one per line (a totals card, a detail sheet). */
export function FigureLines({ figures, testID }: { figures: readonly Figure[]; testID: string }) {
  const { tokens } = useTheme();
  return (
    <View style={{ gap: tokens.space.sm }}>
      {figures.map((f) => (
        <View key={f.key} testID={`${testID}-${f.key}`}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              columnGap: tokens.space.md,
            }}
          >
            <AppText color="textSecondary" style={{ flexShrink: 1 }}>
              {f.label}
            </AppText>
            <AppText
              align="right"
              style={{ marginLeft: 'auto' }}
              testID={`${testID}-${f.key}-value`}
            >
              {f.value}
            </AppText>
          </View>
          {f.line ? (
            <AppText variant="secondary" color="textMuted">
              {f.line}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export interface ItemListEntry {
  item: ReportItem;
  /** Opens the row's own screen. A row without it opens its details sheet when it has `more`. */
  onPress?: () => void;
  /** A button under the details in the row's sheet (Open product, See the ledger). */
  action?: { label: string; onPress: () => void };
  testID: string;
}

/**
 * Report rows grouped in one card with hairlines: the name, one detail line, the amount at the
 * right. A row with `more` opens a sheet with the rest (how it was paid, the balance after it).
 */
export function ItemList({
  entries,
  testID,
}: {
  entries: readonly ItemListEntry[];
  testID?: string;
}) {
  const { tokens } = useTheme();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const opened = entries.find((e) => e.item.key === openKey) ?? null;
  const open = opened?.item ?? null;
  const setOpen = (item: ReportItem | null) => setOpenKey(item?.key ?? null);
  return (
    <>
      <ListCard testID={testID}>
        {entries.map(({ item, onPress, testID: rowId }, i) => {
          const press = item.muted
            ? undefined
            : onPress ?? (item.more?.length ? () => setOpen(item) : undefined);
          return (
            <ListRow
              key={item.key}
              label={item.title}
              line={[item.line, item.detail].filter(Boolean).join('\n') || undefined}
              amount={item.value}
              amountLine={item.valueLine}
              trailing={
                item.flag ? (
                  <Chip label={item.flag} tone="warning" testID={`${rowId}-flag`} />
                ) : undefined
              }
              trailingBelow
              onPress={press}
              last={i === entries.length - 1}
              testID={rowId}
            />
          );
        })}
      </ListCard>
      <BottomSheet
        visible={open !== null}
        title={open?.title}
        closeLabel={t('common.done')}
        onClose={() => setOpen(null)}
        testID={testID ? `${testID}-sheet` : 'report-item-sheet'}
      >
        {open ? (
          <View style={{ gap: tokens.space.md }}>
            {open.line ? (
              <AppText variant="secondary" color="textSecondary">
                {open.line}
              </AppText>
            ) : null}
            <FigureLines figures={open.more ?? []} testID="report-item-more" />
            {opened?.action ? (
              <SecondaryButton
                label={opened.action.label}
                onPress={() => {
                  const run = opened.action?.onPress;
                  setOpen(null);
                  run?.();
                }}
                testID="report-item-action"
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </>
  );
}

/** The active filters of a report as chips; tapping one takes it off. */
export function ActiveFilters({
  filters,
  testID,
}: {
  filters: ReadonlyArray<{ key: string; label: string; onClear: () => void }>;
  testID: string;
}) {
  const { tokens } = useTheme();
  if (filters.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ flexDirection: 'row', gap: tokens.space.sm }}
      testID={testID}
    >
      {filters.map((f) => (
        <Pressable
          key={f.key}
          accessibilityRole="button"
          accessibilityLabel={t('reports.removeFilter', { filter: f.label })}
          onPress={f.onClear}
          hitSlop={8}
          style={{
            minHeight: 32,
            flexDirection: 'row',
            alignItems: 'center',
            gap: tokens.space.xs,
            paddingHorizontal: tokens.space.sm + tokens.space.xs,
            borderRadius: tokens.radius.pill,
            backgroundColor: tokens.color.brandSoft,
          }}
          testID={`${testID}-${f.key}`}
        >
          <AppText variant="secondary" color="textPrimary">
            {f.label}
          </AppText>
          <Icon name="close" size={14} color="textSecondary" />
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * Tick several: the web's check boxes as chips (transaction types). Nothing ticked is allowed;
 * what that means is the caller's to say.
 */
export function ToggleChips({
  choices,
  values,
  onToggle,
  label,
  testID,
}: {
  choices: ReadonlyArray<{ value: string; label: string }>;
  values: readonly string[];
  onToggle: (value: string) => void;
  label: string;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <View
      accessibilityLabel={label}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
      testID={testID}
    >
      {choices.map((choice) => {
        const checked = values.includes(choice.value);
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={choice.label}
            onPress={() => onToggle(choice.value)}
            style={({ pressed }) => ({
              minHeight: 48,
              maxWidth: '100%',
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.space.xs,
              paddingHorizontal: tokens.space.md,
              paddingVertical: tokens.space.xs,
              borderRadius: tokens.radius.pill,
              borderWidth: 1,
              borderColor: checked ? tokens.color.brand : tokens.color.borderStrong,
              backgroundColor: checked ? tokens.color.brand : tokens.color.bgElevated,
              opacity: pressed ? 0.85 : 1,
            })}
            testID={`${testID}-${choice.value}`}
          >
            {checked ? <Icon name="check" size={18} color="textInverse" /> : null}
            <AppText color={checked ? 'textInverse' : 'textPrimary'} style={{ flexShrink: 1 }}>
              {choice.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A failed load. A busy server (503) gets a calm line and Try again once its `Retry-After` has
 * passed; anything else gets the app's usual text (the server's refusal word for word).
 */
export function ReportProblem({
  error,
  onRetry,
  testID,
}: {
  error: unknown;
  onRetry: () => void;
  testID: string;
}) {
  const wait = busyWait(error);
  const [waiting, setWaiting] = useState(wait !== null);
  useEffect(() => {
    if (wait === null) return undefined;
    setWaiting(true);
    const timer = setTimeout(() => setWaiting(false), wait * 1000);
    return () => clearTimeout(timer);
  }, [error, wait]);
  if (wait !== null) {
    return (
      <Notice
        tone="info"
        title={t('reports.busy')}
        line={waiting ? t('reports.busyWait', { seconds: wait }) : undefined}
        action={
          waiting ? undefined : { label: t('common.retry'), icon: 'refresh', onPress: onRetry }
        }
        testID={testID}
      />
    );
  }
  const text = errorText(error);
  return (
    <Notice
      tone={text.line ? 'warning' : 'danger'}
      title={text.title}
      line={text.line}
      action={
        text.retry ? { label: t('common.retry'), icon: 'refresh', onPress: onRetry } : undefined
      }
      testID={testID}
    />
  );
}

/** The body of a report screen: scrolls, pull to refresh, the screen's padding already applied. */
export function ReportScroll({
  refreshing,
  onRefresh,
  children,
  testID,
}: {
  refreshing: boolean;
  onRefresh?: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[tokens.color.brand]}
          />
        ) : undefined
      }
      keyboardShouldPersistTaps="handled"
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}

/** Loading: a skeleton shaped like a summary card and a few rows. */
export function ReportSkeleton({ testID }: { testID: string }) {
  return <SkeletonList rows={5} testID={testID} />;
}

/** Rows that stay on the computer, each opening its web page. */
export function ComputerRows({
  rows,
  testID,
}: {
  rows: ReadonlyArray<{ label: StringId; path: string }>;
  testID: string;
}) {
  const { openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  return (
    <View style={{ gap: tokens.space.sm }}>
      <AppText variant="secondary" color="textSecondary">
        {t('reports.onComputer')}
      </AppText>
      <ListCard testID={testID}>
        {rows.map((row, i) => (
          <ListRow
            key={row.label}
            icon="computer"
            label={t(row.label)}
            line={t('common.openOnComputer')}
            onPress={() => openUrl(webLink(webUrl, row))}
            accessibilityLabel={t('more.openPage', { page: t(row.label) })}
            last={i === rows.length - 1}
            testID={`${testID}-${i}`}
          />
        ))}
      </ListCard>
    </View>
  );
}

const DOWNLOAD_TEXT = {
  busy: 'reports.fileBusy',
  tooManyRows: 'reports.fileTooMany',
  failed: 'reports.fileFailed',
} as const;

/**
 * Sharing a report file: one at a time (the server builds one export at a time), the download's
 * status read into a sentence, and a 401 ending the session like the invoice share does.
 */
export function useReportShare() {
  const { invoices, session } = useServices();
  const [sharing, setSharing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  async function share(
    source: { url: string; headers: Record<string, string> },
    fileName: string,
    type: FileType,
  ) {
    if (busy.current) return;
    busy.current = true;
    setSharing(true);
    setProblem(null);
    try {
      await invoices.shareFile(source, fileName, type);
    } catch (error) {
      const kind = downloadProblem(error);
      if (kind === 'signedOut') session.sessionEnded();
      else setProblem(t(DOWNLOAD_TEXT[kind]));
    } finally {
      busy.current = false;
      setSharing(false);
    }
  }

  return { share, sharing, problem };
}

/** The share problem, when there is one. */
export function ShareProblem({ problem, testID }: { problem: string | null; testID: string }) {
  return problem ? <Notice tone="warning" title={problem} testID={testID} /> : null;
}
