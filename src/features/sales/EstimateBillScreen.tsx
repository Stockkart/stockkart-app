/**
 * "Turn into a GST bill" when something stands in the way: only the items that need a decision are
 * listed, each with its reason in plain words and the fix beside it (`estimateBill.ts`). The best
 * fix is already chosen, so most of the time this is one more tap: "Make GST bill" makes the bill
 * and opens Payment. An estimate with nothing in the way never shows this screen.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  SummaryBar,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  defaultChoices,
  fixesFor,
  linesOnBill,
  loadBillCheck,
  makeBill,
  type BillCheckLine,
  type BillFix,
} from './estimateBill';
import { useOpenForPayment } from './useOpenForPayment';

export function EstimateBillScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { id } = useRoute<RouteProp<RootParams, 'EstimateBill'>>().params;
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const openForPayment = useOpenForPayment();
  const { state, reload } = useLoad(() => loadBillCheck(client, id), [client, id]);
  // What the user picked; every other problem line keeps its best fix.
  const [picked, setPicked] = useState<Record<number, BillFix>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [nothingLeft, setNothingLeft] = useState(false);
  const inFlight = useRef(false);

  const check = state.data?.check ?? null;
  const estimate = state.data?.estimate ?? null;
  const choices = useMemo(
    () => (check ? { ...defaultChoices(check), ...picked } : {}),
    [check, picked],
  );

  const problems = check ? check.lines.filter((row) => row.problem !== null) : [];
  const onBill = check ? linesOnBill(check, choices) : 0;

  async function make() {
    if (!check || !estimate || inFlight.current) return;
    if (onBill === 0) {
      setNothingLeft(true);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const saleId = await makeBill(client, estimate, check, choices, shop.verticalId);
      await openForPayment(saleId);
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function choose(index: number, fix: BillFix) {
    setNothingLeft(false);
    setPicked((c) => ({ ...c, [index]: fix }));
  }

  const failed = failure ?? (state.status === 'failed' ? state.error : null);
  const failureText = failed ? errorText(failed) : null;

  return (
    <Screen
      title={t('estimateBill.title')}
      onBack={() => navigation.goBack()}
      backTestID="estimate-bill-back"
      scroll
      testID="estimate-bill"
      footer={
        check ? (
          <SummaryBar
            text={t('estimateBill.onBill', { count: onBill, total: check.lines.length })}
            message={nothingLeft ? t('estimateBill.nothingLeft') : undefined}
            testID="estimate-bill-bar"
          >
            <PrimaryButton
              label={t('estimateBill.make')}
              onPress={() => void make()}
              loading={busy}
              testID="estimate-bill-make"
            />
          </SummaryBar>
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            action={
              state.status === 'failed' && !failure
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="estimate-bill-error"
          />
        ) : null}
        {!check && state.status === 'loading' ? (
          <SkeletonList rows={3} testID="estimate-bill-loading" />
        ) : check && estimate ? (
          <>
            <Card testID="estimate-bill-head">
              <AppText variant="heading">
                {estimate.estimateNo ?? t('sellEstimates.noNumber')}
              </AppText>
              <AppText color="textSecondary">
                {dotJoin(
                  estimate.customerName || t('sellEstimates.noCustomer'),
                  tn('sellEstimates.items', check.lines.length),
                  rupees(estimate.grandTotal),
                )}
              </AppText>
            </Card>
            <AppText testID="estimate-bill-intro">
              {tn('estimateBill.intro', problems.length)}
            </AppText>
            {problems.map((row) => (
              <ProblemCard
                key={row.index}
                row={row}
                choice={choices[row.index] ?? null}
                onChoose={(fix) => choose(row.index, fix)}
              />
            ))}
            {check.needsNewBill ? (
              <AppText variant="secondary" color="textSecondary" testID="estimate-bill-stays">
                {t('estimateBill.staysLine')}
              </AppText>
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function ProblemCard({
  row,
  choice,
  onChoose,
}: {
  row: BillCheckLine;
  choice: BillFix | null;
  onChoose: (fix: BillFix) => void;
}) {
  const { tokens } = useTheme();
  const quantity = count(row.line.quantity);
  const reason =
    row.problem === 'estimateOnly'
      ? t('estimateBill.estimateOnly')
      : row.available > 0
      ? t('estimateBill.short', { available: count(row.available), quantity })
      : t('estimateBill.shortNone', { quantity });
  const fixes = fixesFor(row);
  const label = (fix: BillFix) =>
    fix === 'swap'
      ? t('estimateBill.swap')
      : fix === 'reduce'
      ? t('estimateBill.reduce', { count: count(row.available) })
      : t('estimateBill.drop');
  return (
    <Card testID={`estimate-bill-line-${row.index}`}>
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading">{row.line.name}</AppText>
        <AppText color="textSecondary">{reason}</AppText>
        {row.problem === 'estimateOnly' ? (
          <AppText variant="secondary" color="textSecondary">
            {row.billed
              ? t('estimateBill.billedLine', {
                  price: rupees(row.billed.sellingPrice ?? row.billed.priceToRetail),
                  count: count(row.billed.currentCount),
                })
              : t('estimateBill.noBilled')}
          </AppText>
        ) : null}
        <ChoiceChips
          choices={fixes.map((fix) => ({ value: fix, label: label(fix) }))}
          value={choice}
          onChange={onChoose}
          label={t('estimateBill.choose', { name: row.line.name })}
          layout={fixes.length > 1 ? 'fill' : 'wrap'}
          testID={`estimate-bill-fix-${row.index}`}
        />
      </View>
    </Card>
  );
}
