/**
 * Payslips by email (the web's "Email payslips" box; RUN_PAYROLL, finalised month only): tick who
 * gets theirs, everyone at first. A person whose record has no email address says so on the row
 * and starts unticked (known when this login may read the people list; the server decides again
 * when it sends). "Send n payslips" asks the server to queue the emails, PDF attached; the answer
 * is shown as it came: how many are on their way, and by name who was left out for having no
 * email address. One request at a time; nothing is sent twice by a second tap.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { EmailPayslipsResult } from '../../../api/staffPayCalls';
import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  Icon,
  ListCard,
  ListRow,
  MIN_TOUCH,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { dotJoin } from '../../../lib/text';
import { fontFamily, useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';
import { emailChunks, emailRows, firstSelection, mergeEmailResults } from './registerEmail';

export function StaffEmailPayslipsScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffEmailPayslips'>>();
  const { tokens } = useTheme();
  const runId = route.params.runId;
  const access = useStaffGate();
  const seesPeople = access.status === 'ready' && access.gate.can('VIEW_EMPLOYEES');
  const { state, reload } = useLoad(() => client.payrollRun(runId), [client, runId]);
  // Who has an email address: a help for the list, never a reason not to show it. Asked once
  // the login's access is known (until then this load simply waits).
  const accessReady = access.status === 'ready';
  const people = useLoad(
    () =>
      !accessReady
        ? new Promise<null>(() => undefined)
        : seesPeople
        ? client
            .employees({ size: 100 })
            .then((page) => page.items)
            .catch(() => null)
        : Promise.resolve(null),
    [client, runId, accessReady, seesPeople],
  );
  const run = state.data;
  // The list waits for the people answer, so the first ticks already leave out who has no email.
  const ready = !!run && accessReady && people.state.status !== 'loading';
  const rows = useMemo(
    () => (run && ready ? emailRows(run.lines ?? [], people.state.data) : []),
    [run, ready, people.state.data],
  );
  // Until the user ticks something the list's own first ticks stand: everyone, except the people
  // known to have no email address.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const selected = useMemo(() => picked ?? new Set(firstSelection(rows)), [picked, rows]);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [result, setResult] = useState<EmailPayslipsResult | null>(null);
  const [nonePicked, setNonePicked] = useState(false);

  const allOn = rows.length > 0 && selected.size === rows.length;

  function toggle(id: string) {
    setNonePicked(false);
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  }

  async function send() {
    if (sending) return;
    const chunks = emailChunks(rows, selected);
    if (chunks.length === 0) {
      setNonePicked(true);
      return;
    }
    setSending(true);
    setFailure(null);
    const answers: EmailPayslipsResult[] = [];
    try {
      for (const lineIds of chunks) answers.push(await client.emailPayslips(runId, lineIds));
      setResult(mergeEmailResults(answers));
    } catch (error) {
      setFailure(error);
      // Earlier calls of a long list did go out: say so next to the refusal.
      if (answers.length > 0) setResult(mergeEmailResults(answers));
    } finally {
      setSending(false);
    }
  }

  const final = run?.status === 'FINALISED';

  return (
    <StaffScreen
      title={t('staffEmail.title')}
      area="salaries"
      testID="email"
      footer={(gate) =>
        !run || !ready || !final || !gate.can('RUN_PAYROLL') || rows.length === 0 ? null : result &&
          !failure ? (
          <PrimaryButton
            label={t('common.done')}
            onPress={() => navigation.goBack()}
            testID="email-done"
          />
        ) : (
          <PrimaryButton
            label={tn('staffEmail.send', selected.size)}
            onPress={() => void send()}
            loading={sending}
            disabled={sending}
            testID="email-send"
          />
        )
      }
    >
      {(gate) => {
        if (state.status === 'failed' && !run)
          return <LoadFailed error={state.error} onRetry={reload} testID="email-error" />;
        if (!run || !ready) return <SkeletonList rows={5} testID="email-loading" />;
        if (!final || !gate.can('RUN_PAYROLL'))
          return (
            <Notice
              tone="info"
              title={final ? t('staff.notAllowed') : t('staffEmail.notFinal')}
              testID="email-not-ready"
            />
          );
        if (result && !failure)
          return (
            <View style={{ gap: tokens.space.md }}>
              <Notice
                tone={result.queued > 0 ? 'success' : 'warning'}
                title={
                  result.queued > 0
                    ? tn('staffEmail.queued', result.queued)
                    : t('staffEmail.noneSent')
                }
                line={result.queued > 0 ? t('staffEmail.queuedLine') : undefined}
                testID="email-result"
              />
              {result.skippedNoEmail.length > 0 ? (
                <>
                  <AppText variant="heading">{t('staffEmail.skippedTitle')}</AppText>
                  <AppText color="textSecondary">{t('staffEmail.skippedLine')}</AppText>
                  <ListCard testID="email-skipped">
                    {result.skippedNoEmail.map((s, i) => (
                      <ListRow
                        key={s.lineId}
                        icon="person"
                        label={s.name ?? s.code ?? t('common.unnamed')}
                        line={s.name ? s.code ?? undefined : undefined}
                        onPress={
                          s.employeeId && gate.can('VIEW_EMPLOYEES')
                            ? () => navigation.navigate('StaffPerson', { id: s.employeeId ?? '' })
                            : undefined
                        }
                        last={i === result.skippedNoEmail.length - 1}
                        testID={`email-skipped-${s.lineId}`}
                      />
                    ))}
                  </ListCard>
                </>
              ) : null}
            </View>
          );
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="email-send-error" />
            {failure && result && result.queued > 0 ? (
              <Notice
                tone="info"
                title={tn('staffEmail.queued', result.queued)}
                testID="email-partly"
              />
            ) : null}
            <AppText color="textSecondary" testID="email-intro">
              {t('staffEmail.intro', { month: periodLabel(run.period) })}
            </AppText>
            {nonePicked ? (
              <Notice
                tone="danger"
                title={t('staffEmail.pickSomeone')}
                testID="email-none-picked"
              />
            ) : null}
            {rows.length === 0 ? (
              <Notice tone="info" title={t('staffMonth.nobody')} testID="email-nobody" />
            ) : (
              <Card testID="email-list">
                <TickRow
                  label={t('staffEmail.everyone', { count: rows.length })}
                  on={allOn}
                  onPress={() => {
                    setNonePicked(false);
                    setPicked(allOn ? new Set() : new Set(rows.map((r) => r.lineId)));
                  }}
                  strong
                  testID="email-all"
                />
                {rows.map((r, i) => (
                  <TickRow
                    key={r.lineId}
                    label={r.name}
                    line={dotJoin(r.code, r.hasEmail === false ? t('staffEmail.noEmail') : null)}
                    warn={r.hasEmail === false}
                    on={selected.has(r.lineId)}
                    onPress={() => toggle(r.lineId)}
                    last={i === rows.length - 1}
                    testID={`email-row-${r.lineId}`}
                  />
                ))}
              </Card>
            )}
          </View>
        );
      }}
    </StaffScreen>
  );
}

/** One tick row: the whole row is the checkbox. */
function TickRow({
  label,
  line,
  warn = false,
  on,
  onPress,
  strong = false,
  last = false,
  testID,
}: {
  label: string;
  line?: string;
  warn?: boolean;
  on: boolean;
  onPress: () => void;
  strong?: boolean;
  last?: boolean;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={line ? `${label}. ${line}` : label}
      onPress={onPress}
      style={{
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.sm,
        paddingVertical: tokens.space.sm,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
      testID={testID}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: tokens.radius.sm,
          borderWidth: 2,
          borderColor: on ? tokens.color.brand : tokens.color.borderStrong,
          backgroundColor: on ? tokens.color.brand : tokens.color.bgElevated,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? (
          <View testID={`${testID}-tick`}>
            <Icon name="check" size={18} color="textInverse" />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <AppText style={strong ? { fontFamily: fontFamily.semiBold } : null}>{label}</AppText>
        {line ? (
          <AppText variant="secondary" color={warn ? 'warning' : 'textSecondary'}>
            {line}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}
