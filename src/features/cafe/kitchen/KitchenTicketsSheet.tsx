/**
 * A bill's kitchen tickets, newest first, each with "Print again" (web `ui/KotTicketStrip.tsx`).
 * Print again is always the STAMPED reprint (`POST /cafe/kots/{id}/reprint`, a fresh
 * idempotency key per press, one in flight), shared as a PDF: these tickets were handed out
 * before, and an unstamped copy reads to a cook as a second order. The plain document is never
 * offered here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { KotTicket } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  Notice,
  SecondaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { attemptId } from '../../../lib/ids';
import { isUnauthorizedDownload } from '../../../lib/invoiceFiles';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { ticketFileNo, ticketItems, ticketLine, ticketTitle } from './ticketsView';

export interface KitchenTicketsSheetProps {
  purchaseId: string | null;
  visible: boolean;
  onClose: () => void;
}

export function KitchenTicketsSheet({ purchaseId, visible, onClose }: KitchenTicketsSheetProps) {
  const { client, invoices, session } = useServices();
  const { tokens } = useTheme();
  const [tickets, setTickets] = useState<KotTicket[] | null>(null);
  const [loadFailure, setLoadFailure] = useState<unknown>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ kotId: string; text: string } | null>(null);
  const inFlight = useRef(false);
  const shown = visible && purchaseId != null;

  const load = useCallback(async () => {
    if (!purchaseId) return;
    setLoadFailure(null);
    try {
      setTickets(await client.billKots(purchaseId));
    } catch (error) {
      setLoadFailure(error);
    }
  }, [client, purchaseId]);

  useEffect(() => {
    if (!shown) return;
    setTickets(null);
    setFailed(null);
    void load();
  }, [shown, load]);

  async function printAgain(ticket: KotTicket) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPrinting(ticket.kotId);
    setFailed(null);
    try {
      // A new key per press: every press is a reprint of its own (the count goes up by one).
      await invoices.share(
        client.kotReprintPdf(ticket.kotId, attemptId()),
        ticketFileNo(ticket, true),
        'KOT',
      );
      void load();
    } catch (error) {
      if (isUnauthorizedDownload(error)) {
        session.sessionEnded();
      } else {
        void actionRefused();
        const said = errorText(error);
        setFailed({
          kotId: ticket.kotId,
          text: said.retry ? t('cafeKitchen.reprintFailed') : said.title,
        });
      }
    } finally {
      inFlight.current = false;
      setPrinting(null);
    }
  }

  const loadText = loadFailure ? errorText(loadFailure) : null;
  return (
    <BottomSheet
      visible={shown}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafeKitchen.ticketsTitle')}
      testID="tickets"
    >
      <View style={{ gap: tokens.space.md }}>
        {loadText ? (
          <Notice
            tone="danger"
            title={loadText.title}
            action={{ label: t('common.retry'), onPress: () => void load() }}
            testID="tickets-error"
          />
        ) : tickets == null ? (
          <SkeletonList rows={2} testID="tickets-loading" />
        ) : tickets.length === 0 ? (
          <AppText color="textSecondary" testID="tickets-empty">
            {t('cafeKitchen.noTickets')}
          </AppText>
        ) : (
          tickets.map((ticket, i) => {
            const line = ticketLine(ticket);
            const items = ticketItems(ticket);
            return (
              <View
                key={ticket.kotId}
                style={{
                  gap: tokens.space.xs,
                  paddingTop: i === 0 ? 0 : tokens.space.md,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: tokens.color.borderDefault,
                }}
                testID={`tickets-row-${ticket.kotId}`}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText style={{ flexShrink: 1 }} testID={`tickets-title-${ticket.kotId}`}>
                    {ticketTitle(ticket)}
                  </AppText>
                  {ticket.kind === 'CANCEL' ? (
                    <Chip
                      label={t('cafeKitchen.cancelTicket')}
                      tone="danger"
                      testID={`tickets-cancel-${ticket.kotId}`}
                    />
                  ) : null}
                </View>
                {line ? (
                  <AppText
                    variant="secondary"
                    color="textSecondary"
                    testID={`tickets-line-${ticket.kotId}`}
                  >
                    {line}
                  </AppText>
                ) : null}
                {items ? (
                  <AppText variant="secondary" color="textSecondary">
                    {items}
                  </AppText>
                ) : null}
                <SecondaryButton
                  label={t('cafeKitchen.printAgain')}
                  icon="share"
                  accessibilityLabel={t('cafeKitchen.printAgainFor', {
                    ticket: ticketTitle(ticket),
                  })}
                  onPress={() => void printAgain(ticket)}
                  loading={printing === ticket.kotId}
                  disabled={printing !== null && printing !== ticket.kotId}
                  testID={`tickets-reprint-${ticket.kotId}`}
                />
                {failed?.kotId === ticket.kotId ? (
                  <Notice
                    tone="danger"
                    title={failed.text}
                    testID={`tickets-failed-${ticket.kotId}`}
                  />
                ) : null}
              </View>
            );
          })
        )}
        {tickets?.length ? (
          <AppText variant="secondary" color="textSecondary">
            {t('cafeKitchen.stampHint')}
          </AppText>
        ) : null}
      </View>
    </BottomSheet>
  );
}
