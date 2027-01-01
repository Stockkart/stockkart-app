/**
 * The counter's paid bills still waiting for food, each with Served (web
 * `plugins/cafe/src/ui/CounterWaitingStrip.tsx`). Paying takes a counter bill off the open bills,
 * so it stays here until Served. Reads and polls by itself (every 5 s while the screen is in
 * front, like the other cafe lists); draws nothing when nothing waits. `refreshKey` changing makes
 * it read again.
 *
 * A server without the list answers 404: that is "not there", never an error. The strip then
 * draws nothing and stops asking. Right after a Served press the row offers Undo (the server has
 * `DELETE …/served`), because a wrong tap on a phone is easy and the bill would otherwise be gone
 * from every list.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { isNotThere } from '../../../api/cafeOrderCalls';
import type { CafeCounterWaiting } from '../../../api/cafeOrderContracts';
import { useServices } from '../../../app/services';
import { AppText, Card, Chip, Notice, SecondaryButton, TextButton } from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { usePolling } from '../usePolling';
import { waitingLine, waitingName } from './waitingView';

/** The other cafe lists are read this often. */
const POLL_MS = 5000;

export interface CounterWaitingStripProps {
  refreshKey?: number;
}

export function CounterWaitingStrip({ refreshKey }: CounterWaitingStripProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [bills, setBills] = useState<CafeCounterWaiting[]>([]);
  /** The server has no such list: nothing is drawn and nothing is asked again. */
  const missing = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** The bill just marked served: its name stays with an Undo until the next press. */
  const [justServed, setJustServed] = useState<{ purchaseId: string; name: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (missing.current) return;
    try {
      const list = await client.counterWaiting();
      if (alive.current) setBills(list);
    } catch (error) {
      if (isNotThere(error)) {
        missing.current = true;
        if (alive.current) setBills([]);
      }
      // Anything else: the last list stays; the next poll tries again.
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);
  usePolling(() => void load(), POLL_MS);

  async function mark(purchaseId: string, name: string, served: boolean) {
    if (busy) return;
    setBusy(purchaseId);
    setFailure(null);
    try {
      await client.setCounterServed(purchaseId, served);
      if (!alive.current) return;
      setJustServed(served ? { purchaseId, name } : null);
      await load();
    } catch (error) {
      if (!alive.current) return;
      void actionRefused();
      const said = errorText(error);
      setFailure(said.retry ? t('cafeCounter.notMarked') : said.title);
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  if (!bills.length && !justServed && !failure) return null;

  return (
    <Card testID="counter-waiting">
      <View style={{ gap: tokens.space.sm }}>
        {bills.length ? (
          <AppText variant="secondary" color="textSecondary" testID="counter-waiting-title">
            {t('cafeCounter.title', { count: bills.length })}
          </AppText>
        ) : null}
        {bills.map((bill, i) => {
          const name = waitingName(bill);
          return (
            <View
              key={bill.purchaseId}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.space.sm,
                paddingTop: i === 0 ? 0 : tokens.space.sm,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: tokens.color.borderDefault,
              }}
              testID={`counter-waiting-row-${bill.purchaseId}`}
            >
              <View style={{ flex: 1, minWidth: 0, gap: tokens.space.xs }}>
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText testID={`counter-waiting-name-${bill.purchaseId}`}>{name}</AppText>
                  {bill.takeAway ? (
                    <Chip
                      label={t('cafeCounter.takeAway')}
                      tone="warning"
                      testID={`counter-waiting-takeaway-${bill.purchaseId}`}
                    />
                  ) : null}
                </View>
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  testID={`counter-waiting-line-${bill.purchaseId}`}
                >
                  {waitingLine(bill)}
                </AppText>
              </View>
              <View style={{ width: 112 }}>
                <SecondaryButton
                  label={t('cafeCounter.served')}
                  accessibilityLabel={t('cafeCounter.servedFor', { name })}
                  onPress={() => void mark(bill.purchaseId, name, true)}
                  loading={busy === bill.purchaseId}
                  disabled={busy !== null && busy !== bill.purchaseId}
                  testID={`counter-waiting-served-${bill.purchaseId}`}
                />
              </View>
            </View>
          );
        })}
        {justServed ? (
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}
            testID="counter-waiting-done"
          >
            <AppText variant="secondary" color="success" style={{ flex: 1 }}>
              {t('cafeCounter.servedDone', { name: justServed.name })}
            </AppText>
            <View>
              <TextButton
                label={t('cafeCounter.undo')}
                onPress={() => void mark(justServed.purchaseId, justServed.name, false)}
                loading={busy === justServed.purchaseId}
                disabled={busy !== null && busy !== justServed.purchaseId}
                testID="counter-waiting-undo"
              />
            </View>
          </View>
        ) : null}
        {failure ? <Notice tone="danger" title={failure} testID="counter-waiting-error" /> : null}
      </View>
    </Card>
  );
}
