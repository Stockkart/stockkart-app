/**
 * What a guest's buttons do, the same from the board's card and from the Order screen (web
 * `TableCard.tsx` `send` / `serve` / `pay`, `CafeOrdersPage.tsx` `sendToKitchen`):
 *
 * - KOT / Accept & KOT: a ready phone order is accepted (`…/table-orders/{id}/kot`, which makes
 *   the guest's bill); otherwise the bill's new plates are sent with a parked idempotency key
 *   (`punchKeys.ts`), so a lost answer never cooks twice. The tickets made are offered to share.
 * - Served / Not served yet: `POST` / `DELETE …/table-groups/{id}/served` with a key that is kept
 *   until the server answered.
 * - Free table / Close session: `POST …/table-groups/{id}/close`. Nothing else frees a table.
 *
 * One action at a time: `busy` names the guest being worked on.
 */
import { useCallback, useRef, useState } from 'react';

import type { CafeBoardSession, CafeBoardTable, CafeTableOrder } from '../../../api/cafeContracts';
import { isNotReachable } from '../../../api/transport';
import { useServices } from '../../../app/services';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { attemptId } from '../../../lib/ids';
import { actionRefused } from '../../../theme/haptics';
import { sendToKitchen } from '../punchKeys';
import type { Flash } from './boardFlash';
import { waitingOrders } from './boardView';

export interface GuestActionDeps {
  orders: readonly CafeTableOrder[];
  /** Shows a short message. */
  say: (flash: Flash) => void;
  /** Reads the board and the lists again. */
  refresh: () => Promise<void> | void;
  /** Opens the Order screen on the guest (the action needs the cashier to look). */
  open: (table: CafeBoardTable, session: CafeBoardSession) => void;
}

export interface GuestActions {
  /** The guest (`groupId`) an action is running for; null when idle. */
  busy: string | null;
  send(table: CafeBoardTable, session: CafeBoardSession): Promise<void>;
  serve(table: CafeBoardTable, session: CafeBoardSession, undo?: boolean): Promise<void>;
  /** Free table: the session ends, nothing else changes. */
  free(session: CafeBoardSession): Promise<boolean>;
  /** Close session: the guest's waiting phone orders are rejected and the session ends. */
  closeSession(session: CafeBoardSession): Promise<boolean>;
}

export function useGuestActions(deps: GuestActionDeps): GuestActions {
  const { client, punchKeys } = useServices();
  const [busy, setBusy] = useState<string | null>(null);
  const running = useRef(false);
  const servedKeys = useRef(new Map<string, string>());
  const latest = useRef(deps);
  latest.current = deps;

  const run = useCallback(async (groupId: string, work: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(groupId);
    try {
      await work();
      return true;
    } catch (error) {
      void actionRefused();
      const text = errorText(error);
      latest.current.say({ tone: 'danger', text: text.title, line: text.line });
      return false;
    } finally {
      running.current = false;
      setBusy(null);
      void latest.current.refresh();
    }
  }, []);

  const send = useCallback(
    async (table: CafeBoardTable, session: CafeBoardSession) => {
      await run(session.groupId, async () => {
        const { say, open, orders } = latest.current;
        const waiting = waitingOrders(orders, session.groupId);
        // The queue has not loaded the order the board counts: the Order screen shows it.
        if (!waiting.length && session.waitingCount + session.stalledCount > 0) {
          return open(table, session);
        }
        if (waiting.length) {
          const ready = waiting.filter((o) => o.status === 'READY' || o.kotPending);
          // An unconfirmed payment is settled on the order first.
          if (!ready.length) return open(table, session);
          const kotIds: string[] = [];
          let billError: string | null = null;
          let purchaseId: string | null = null;
          for (const order of ready) {
            const result = await client.sendTableOrderToKitchen(order.id);
            kotIds.push(...(result.tickets ?? []).map((ticket) => ticket.kotId));
            purchaseId = result.purchaseId ?? purchaseId;
            if (result.billError) {
              billError = t('dine.billNotMade', {
                number: order.orderNo,
                reason: result.billError,
              });
            }
          }
          say({
            tone: billError ? 'warning' : 'success',
            text: t('dine.sentToKitchen', { table: table.name }),
            line: billError ?? undefined,
            share: purchaseId && kotIds.length ? { purchaseId, kotIds, bill: false } : undefined,
          });
          return;
        }
        const purchaseId = session.purchaseId;
        if (!purchaseId) return open(table, session);
        const tickets = await sendToKitchen({ client, keys: punchKeys }, purchaseId, 'DINE_IN');
        if (!tickets.length) {
          say({ tone: 'info', text: t('dine.nothingNew', { table: table.name }) });
          return;
        }
        say({
          tone: 'success',
          text: t('dine.sentToKitchen', { table: table.name }),
          share: { purchaseId, kotIds: tickets.map((ticket) => ticket.kotId), bill: false },
        });
      });
    },
    [client, punchKeys, run],
  );

  const serve = useCallback(
    async (table: CafeBoardTable, session: CafeBoardSession, undo = false) => {
      await run(session.groupId, async () => {
        const scope = `${undo ? 'undo' : 'served'}:${session.groupId}`;
        const key = servedKeys.current.get(scope) ?? attemptId();
        servedKeys.current.set(scope, key);
        try {
          await client.groupServed(session.groupId, key, undo);
          servedKeys.current.delete(scope);
        } catch (error) {
          // Not reached: the same key goes again, so nothing is marked twice.
          if (!isNotReachable(error)) servedKeys.current.delete(scope);
          throw error;
        }
        latest.current.say({
          tone: 'success',
          text: undo
            ? t('dine.inKitchenAgain', { table: table.name })
            : t('dine.tableServed', { table: table.name }),
        });
      });
    },
    [client, run],
  );

  const end = useCallback(
    (session: CafeBoardSession, done: string) =>
      run(session.groupId, async () => {
        await client.closeSession(session.groupId);
        latest.current.say({ tone: 'success', text: done });
      }),
    [client, run],
  );

  return {
    busy,
    send,
    serve,
    free: (session) => end(session, t('dine.tableFreed')),
    closeSession: (session) => end(session, t('dine.sessionClosed')),
  };
}
