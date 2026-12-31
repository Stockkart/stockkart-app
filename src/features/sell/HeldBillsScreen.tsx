/**
 * Held bills: this user's other open bills (`GET /cart/quotations`, the web's open bills strip on
 * Scan & Sell). A bill is held from Sell ("Hold this bill") and stays open on the server; tapping
 * one here makes it the Sell tab's bill again, and the bill that was on Sell is held in its place.
 */
import { useNavigation } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { OpenBillSummary } from '../../api/contracts';
import { useBill, useServices } from '../../app/services';
import {
  AppText,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  Screen,
  SkeletonList,
} from '../../components';
import { t, tn } from '../../i18n';
import { dateTimeText } from '../../lib/dateText';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { BillClosedError } from './billController';
import { heldBillName, heldBills } from './sellView';

export function HeldBillsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { bill, state: billState } = useBill();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.openBills(), [client]);
  useFocusReload(reload);
  const [failure, setFailure] = useState<unknown>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const inFlight = useRef(false);

  const held = state.data ? heldBills(state.data, billState.bill?.purchaseId) : [];

  async function resume(row: OpenBillSummary) {
    if (inFlight.current) return;
    inFlight.current = true;
    setOpening(row.purchaseId);
    setFailure(null);
    try {
      await bill.open(row.purchaseId);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      reload();
    } finally {
      inFlight.current = false;
      setOpening(null);
    }
  }

  const failed = failure ?? (state.status === 'failed' ? state.error : null);
  const failureText = failed
    ? failed instanceof BillClosedError
      ? { title: t('held.gone'), line: undefined }
      : errorText(failed)
    : null;

  return (
    <Screen
      title={t('held.title')}
      onBack={() => navigation.goBack()}
      backTestID="held-back"
      scroll
      testID="held"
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
            testID="held-error"
          />
        ) : null}
        {!state.data && state.status === 'loading' ? (
          <SkeletonList rows={3} testID="held-loading" />
        ) : held.length === 0 ? (
          state.status === 'failed' ? null : (
            <EmptyState icon="sell" sentence={t('held.none')} testID="held-none" />
          )
        ) : (
          <>
            <AppText color="textSecondary">{t('held.intro')}</AppText>
            <ListCard testID="held-list">
              {held.map((row, i) => (
                <ListRow
                  key={row.purchaseId}
                  icon="sell"
                  label={heldBillName(row)}
                  line={dotJoin(
                    tn('held.items', row.itemCount),
                    row.updatedAt ? dateTimeText(row.updatedAt) : null,
                  )}
                  amount={rupees(row.grandTotal)}
                  onPress={() => void resume(row)}
                  disabled={opening !== null}
                  accessibilityLabel={t('held.resume', { name: heldBillName(row) })}
                  last={i === held.length - 1}
                  testID={`held-row-${row.purchaseId}`}
                />
              ))}
            </ListCard>
          </>
        )}
      </View>
    </Screen>
  );
}
