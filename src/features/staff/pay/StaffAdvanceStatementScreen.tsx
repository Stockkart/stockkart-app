/**
 * One person's advances (the web's advance statement drawer and its "Cancel" button): what the
 * server says is still owed now, each advance given to them, and the statement, oldest first:
 * money given, money taken back from each finalised salary month, and the balance after each row
 * (`GET /hr/employees/{id}/advance-statement`; the balance is the server's running figure).
 *
 * An advance nothing was taken back from yet can be cancelled here, with a reason (the server
 * audits it and reverses the accounts entry). Once any of it was recovered the server refuses, so
 * the button is not drawn. The monthly cut of an advance cannot be changed anywhere (no such
 * call); one month's cut is changed on that month's draft salary.
 */
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Advance } from '../../../api/contracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SkeletonList,
  TextButton,
} from '../../../components';
import { t } from '../../../i18n';
import { rupees } from '../../../lib/money';
import { useLoad } from '../../../lib/useLoad';
import type { RootParams } from '../../../navigation/routes';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import { advanceOrder } from '../payroll';
import { LoadFailed, StaffScreen } from '../staffKit';
import { canCancelAdvance, statementKey, statementLabel } from './advanceView';
import { methodLabel } from './lineView';
import { ReasonConfirmSheet } from './payKit';

/** The monthly cut and what is back so far, then how it was paid and its note. */
function advanceDetail(a: Advance): string {
  const how = dotJoin(
    methodLabel(a.paidBy),
    a.status === 'ACTIVE' && !a.journalPosted ? t('staffAdvances.notInAccounts') : null,
    a.note,
  );
  if (a.status === 'CANCELLED') return how;
  return [
    t('staffAdvances.cut', { amount: rupees(a.monthlyDeduction) }),
    a.recovered > 0 ? t('staffAdvances.recovered', { amount: rupees(a.recovered) }) : null,
    how,
  ]
    .filter(Boolean)
    .join('\n');
}

export function StaffAdvanceStatementScreen() {
  const { client } = useServices();
  const route = useRoute<RouteProp<RootParams, 'StaffAdvanceStatement'>>();
  const { tokens } = useTheme();
  const employeeId = route.params.employeeId;
  const { state, refreshing, reload } = useLoad(
    () =>
      Promise.all([client.advanceStatement(employeeId), client.advancesOf(employeeId)]).then(
        ([statement, advances]) => ({ statement, advances: advanceOrder(advances) }),
      ),
    [client, employeeId],
  );
  const [cancelling, setCancelling] = useState<Advance | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const data = state.data;

  async function cancel(reason: string) {
    if (busy || !cancelling) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.cancelAdvance(cancelling.id, reason);
      setCancelling(null);
      setDoneLine(t('staffStatement.cancelled'));
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffStatement.title')}
      area="advances"
      testID="statement"
      refreshing={refreshing}
      onRefresh={reload}
    >
      {() => {
        if (state.status === 'failed' && !data)
          return <LoadFailed error={state.error} onRetry={reload} testID="statement-error" />;
        if (!data) return <SkeletonList rows={5} testID="statement-loading" />;
        const { statement, advances } = data;
        return (
          <View style={{ gap: tokens.space.md }}>
            {doneLine ? <Notice tone="success" title={doneLine} testID="statement-done" /> : null}
            <Card testID="statement-owed">
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="heading" testID="statement-name">
                  {statement.employeeName ?? statement.employeeCode ?? t('common.unnamed')}
                </AppText>
                {statement.employeeName && statement.employeeCode ? (
                  <AppText variant="secondary" color="textSecondary">
                    {statement.employeeCode}
                  </AppText>
                ) : null}
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  style={{ marginTop: tokens.space.sm }}
                >
                  {t('staffStatement.owedNow')}
                </AppText>
                <AppText variant="display" testID="statement-owed-value">
                  {rupees(statement.outstanding)}
                </AppText>
              </View>
            </Card>
            {advances.length === 0 && statement.rows.length === 0 ? (
              <EmptyState sentence={t('staffStatement.none')} testID="statement-none" />
            ) : null}
            {advances.length > 0 ? (
              <>
                <AppText variant="heading">{t('staffAdvances.title')}</AppText>
                <ListCard testID="statement-advances">
                  {advances.map((a, i) => (
                    <ListRow
                      key={a.id}
                      label={t('staffAdvances.given', { date: dayLabel(a.date) })}
                      line={advanceDetail(a) || undefined}
                      amount={rupees(a.amount)}
                      amountLine={
                        a.status !== 'ACTIVE'
                          ? t('staffAdvances.cancelled')
                          : a.outstanding > 0
                          ? t('staffAdvances.owed', { amount: rupees(a.outstanding) })
                          : t('staffAdvances.repaid')
                      }
                      trailing={
                        canCancelAdvance(a) ? (
                          <TextButton
                            label={t('staffStatement.cancel')}
                            onPress={() => {
                              setSheetError(null);
                              setCancelling(a);
                            }}
                            disabled={busy}
                            testID={`statement-cancel-${a.id}`}
                          />
                        ) : undefined
                      }
                      trailingBelow
                      last={i === advances.length - 1}
                      testID={`statement-advance-${a.id}`}
                    />
                  ))}
                </ListCard>
              </>
            ) : null}
            {statement.rows.length > 0 ? (
              <>
                <AppText variant="heading">{t('staffStatement.rows')}</AppText>
                <ListCard testID="statement-rows">
                  {statement.rows.map((row, i) => (
                    <ListRow
                      key={statementKey(row, i)}
                      label={statementLabel(row)}
                      line={dayLabel(row.date)}
                      amount={
                        row.kind === 'RECOVERED'
                          ? t('staffAdjust.minus', { amount: rupees(row.amount) })
                          : row.cancelled
                          ? rupees(row.amount)
                          : t('staffAdjust.plus', { amount: rupees(row.amount) })
                      }
                      amountLine={t('staffAdvances.owed', { amount: rupees(row.balance) })}
                      last={i === statement.rows.length - 1}
                      testID={`statement-row-${i}`}
                    />
                  ))}
                </ListCard>
                <AppText variant="secondary" color="textSecondary">
                  {t('staffStatement.rowsHint')}
                </AppText>
              </>
            ) : null}

            <ReasonConfirmSheet
              visible={cancelling !== null}
              title={t('staffStatement.cancelQuestion')}
              explanation={[
                cancelling
                  ? t('staffStatement.cancelWhat', {
                      amount: rupees(cancelling.amount),
                      date: dayLabel(cancelling.date),
                    })
                  : '',
                t('staffStatement.cancelExplain'),
              ]}
              reasonLabel={t('staffStatement.cancelReason')}
              reasonNeeded={t('staffStatement.cancelReasonNeeded')}
              confirmLabel={t('staffStatement.cancel')}
              busy={busy}
              error={sheetError}
              onConfirm={(reason) => void cancel(reason)}
              onCancel={() => setCancelling(null)}
              testID="statement-cancel-sheet"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
