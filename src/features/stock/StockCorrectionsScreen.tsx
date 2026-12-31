/**
 * Stock corrections (the web's Stock corrections page): count what is on the shelf and send the
 * counts for approval. Count: search a product, add its batches, type what you counted; the change
 * and its money impact show as you type. Pending: the counts waiting; the owner or a manager
 * approves or rejects each (approving sets the batch's stock to the counted number). History: the
 * counts already decided.
 *
 * A count is the number on the shelf, not a change (inventory-api `InventoryCorrectionService`).
 * Only lines whose count differs from the system are sent.
 *
 * Opened from a purchase bill's "Count this bill" (wave 2), the bill's batches start on the count
 * list and the correction names the bill (`vendorPurchaseInvoiceId`, `invoiceNo`, vendor).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { Correction, CorrectionLine, InventoryItem } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  EmptyState,
  FormField,
  IconButton,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SecondaryButton,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count as countText, rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { correctionBillFields, type CountBill } from '../sales/countBill';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { num } from './stockDraft';

type Tab = 'count' | 'pending' | 'history';

export interface CountRow {
  item: InventoryItem;
  counted: string;
}

/** Change and money impact of one count (the web's rule: a loss at cost, a gain at selling price). */
export function countImpact(row: CountRow): { change: number; impact: number | null } | null {
  const counted = num(row.counted);
  if (counted === undefined || counted < 0) return null;
  const current = row.item.currentCount ?? 0;
  const change = Math.round((counted - current) * 10000) / 10000;
  const price = change < 0 ? row.item.costPrice : row.item.priceToRetail;
  return { change, impact: price == null ? null : Math.round(change * price * 100) / 100 };
}

/** The lines to send: counted, not negative, and different from the system. */
export function linesToSend(
  rows: readonly CountRow[],
): Array<{ inventoryId: string; requestedCurrentCount: number }> {
  return rows.flatMap((r) => {
    const impact = countImpact(r);
    if (!impact || impact.change === 0) return [];
    return [{ inventoryId: r.item.id, requestedCurrentCount: num(r.counted) as number }];
  });
}

export function StockCorrectionsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const bill = useRoute<RouteProp<RootParams, 'StockCorrections'>>().params?.bill;
  const shopData = useShopData();
  const { tokens } = useTheme();
  const [tab, setTab] = useState<Tab>('count');
  const canApprove =
    shopData.state.status === 'ready' &&
    Boolean(shopData.state.data.access.stockCorrection?.canApprove);
  const tabs: readonly Choice<Tab>[] = [
    { value: 'count', label: t('corrections.count') },
    { value: 'pending', label: t('corrections.pending') },
    { value: 'history', label: t('corrections.history') },
  ];
  return (
    <Screen
      title={t('corrections.title')}
      onBack={() => navigation.goBack()}
      backTestID="corrections-back"
      scroll
      testID="corrections"
    >
      <View style={{ gap: tokens.space.md }}>
        <ChoiceChips
          choices={tabs}
          value={tab}
          onChange={setTab}
          label={t('corrections.title')}
          testID="corrections-tabs"
        />
        {tab === 'count' ? (
          <CountTab bill={bill} onSent={() => setTab('pending')} />
        ) : tab === 'pending' ? (
          <PendingTab canApprove={canApprove} />
        ) : (
          <HistoryTab />
        )}
      </View>
    </Screen>
  );
}

function CountTab({ bill, onSent }: { bill?: CountBill; onSent: () => void }) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<InventoryItem[] | null>(null);
  const [rows, setRows] = useState<CountRow[]>(() =>
    (bill?.items ?? []).map((item) => ({ item, counted: '' })),
  );
  // The bill this count started from; cleared once its count is sent.
  const [fromBill, setFromBill] = useState<CountBill | undefined>(bill);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    if (query.trim() === '') {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      client.search(query, 'product-search').then(
        (answer) => id === run.current && setResults(answer.data ?? []),
        (error: unknown) => {
          if (id === run.current) {
            setResults([]);
            setFailure(error);
          }
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  function add(item: InventoryItem) {
    setRows((r) => (r.some((x) => x.item.id === item.id) ? r : [...r, { item, counted: '' }]));
    setQuery('');
  }

  async function send() {
    const lines = linesToSend(rows);
    if (lines.length === 0) {
      setMessage(t('corrections.nothingToSend'));
      return;
    }
    setSending(true);
    setFailure(null);
    setMessage(null);
    try {
      await client.createCorrection({
        note:
          note.trim() ||
          (fromBill?.invoiceNo
            ? t('corrections.billNote', { number: fromBill.invoiceNo })
            : t('corrections.defaultNote')),
        lines,
        ...(fromBill ? correctionBillFields(fromBill) : {}),
      });
      setRows([]);
      setNote('');
      setFromBill(undefined);
      onSent();
    } catch (error) {
      setFailure(error);
    } finally {
      setSending(false);
    }
  }

  const ready = linesToSend(rows).length;
  return (
    <View style={{ gap: tokens.space.md }}>
      {failure ? (
        <Notice tone="danger" title={errorText(failure).title} testID="count-error" />
      ) : null}
      {message ? <Notice tone="info" title={message} testID="count-message" /> : null}
      {fromBill ? (
        <Notice
          tone="info"
          title={t('corrections.fromBill', { number: fromBill.invoiceNo ?? '' })}
          testID="count-from-bill"
        />
      ) : null}
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('products.searchPlaceholder')}
        label={t('corrections.searchLabel')}
        clearLabel={t('common.clear')}
        testID="count-search"
      />
      {results ? (
        results.length === 0 ? (
          <EmptyState sentence={t('products.none')} testID="count-none" />
        ) : (
          <ListCard testID="count-results">
            {results.map((item, i) => (
              <ListRow
                key={item.id}
                icon="plus"
                label={item.name ?? t('common.unnamed')}
                line={[
                  item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
                  t('corrections.inSystem', { count: countText(item.currentCount) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={() => add(item)}
                last={i === results.length - 1}
                testID={`count-result-${item.id}`}
              />
            ))}
          </ListCard>
        )
      ) : rows.length === 0 ? (
        <AppText color="textSecondary">{t('corrections.hint')}</AppText>
      ) : null}

      {rows.map((row, i) => {
        const impact = countImpact(row);
        return (
          <Card key={row.item.id} testID={`count-row-${i}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <AppText>{row.item.name}</AppText>
                <AppText variant="secondary" color="textSecondary">
                  {[
                    row.item.batchNo ? t('sell.batch', { batch: row.item.batchNo }) : null,
                    t('corrections.inSystem', { count: countText(row.item.currentCount) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>
              <IconButton
                icon="close"
                size={20}
                label={t('corrections.removeRow', { name: row.item.name ?? '' })}
                onPress={() => setRows((r) => r.filter((x) => x.item.id !== row.item.id))}
                testID={`count-row-${i}-remove`}
              />
            </View>
            <FormField
              label={t('corrections.counted')}
              value={row.counted}
              onChangeText={(v) =>
                setRows((r) =>
                  r.map((x) =>
                    x.item.id === row.item.id ? { ...x, counted: v.replace(/[^0-9.]/g, '') } : x,
                  ),
                )
              }
              keyboardType="decimal-pad"
              testID={`count-row-${i}-counted`}
            />
            {impact ? (
              <AppText
                variant="secondary"
                color={
                  impact.change < 0 ? 'danger' : impact.change > 0 ? 'success' : 'textSecondary'
                }
                testID={`count-row-${i}-impact`}
              >
                {impact.change === 0
                  ? t('corrections.noChange')
                  : t('corrections.change', {
                      change: `${impact.change > 0 ? '+' : ''}${countText(impact.change)}`,
                      impact: impact.impact === null ? '—' : rupees(impact.impact),
                    })}
              </AppText>
            ) : null}
          </Card>
        );
      })}
      {rows.length > 0 ? (
        <>
          <FormField
            label={t('corrections.note')}
            value={note}
            onChangeText={setNote}
            maxLength={200}
            testID="count-note"
          />
          <PrimaryButton
            label={t('corrections.send', { count: ready })}
            onPress={() => void send()}
            loading={sending}
            disabled={ready === 0}
            testID="count-send"
          />
        </>
      ) : null}
    </View>
  );
}

interface PendingLine {
  correction: Correction;
  line: CorrectionLine;
}

function PendingTab({ canApprove }: { canApprove: boolean }) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.corrections('PENDING'), [client]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const lines: PendingLine[] = (state.data?.corrections ?? []).flatMap((c) =>
    c.lines.filter((l) => l.status === 'PENDING').map((line) => ({ correction: c, line })),
  );

  async function decide(items: PendingLine[], approve: boolean) {
    setFailure(null);
    for (const item of items) {
      setBusy(item.line.lineId);
      try {
        if (approve) await client.approveCorrectionLine(item.correction.id, item.line.lineId);
        else await client.rejectCorrectionLine(item.correction.id, item.line.lineId);
      } catch (error) {
        setFailure(error);
        break;
      }
    }
    setBusy(null);
    reload();
  }

  if (state.status === 'loading' && !state.data)
    return <SkeletonList rows={3} testID="pending-loading" />;
  if (state.status === 'failed')
    return (
      <Notice
        tone="danger"
        title={errorText(state.error).title}
        action={{ label: t('common.retry'), onPress: reload }}
        testID="pending-error"
      />
    );
  if (lines.length === 0)
    return <EmptyState sentence={t('corrections.noPending')} testID="pending-none" />;
  return (
    <View style={{ gap: tokens.space.md }}>
      {failure ? (
        <Notice tone="danger" title={errorText(failure).title} testID="pending-decide-error" />
      ) : null}
      {!canApprove ? (
        <Notice tone="info" title={t('corrections.waitForOwner')} testID="pending-wait" />
      ) : null}
      {lines.map((item) => (
        <Card key={item.line.lineId} testID={`pending-${item.line.lineId}`}>
          <AppText>{item.line.productName ?? t('common.unnamed')}</AppText>
          <AppText variant="secondary" color="textSecondary">
            {t('corrections.fromTo', {
              from: countText(item.line.previousCurrentCount),
              to: countText(item.line.requestedCurrentCount),
            })}
          </AppText>
          {canApprove ? (
            <View
              style={{ flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm }}
            >
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  label={t('corrections.approve')}
                  icon="check"
                  loading={busy === item.line.lineId}
                  disabled={busy !== null}
                  onPress={() => void decide([item], true)}
                  testID={`pending-${item.line.lineId}-approve`}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextButton
                  label={t('corrections.reject')}
                  onPress={() => void decide([item], false)}
                  testID={`pending-${item.line.lineId}-reject`}
                />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
      {canApprove && lines.length > 1 ? (
        <PrimaryButton
          label={t('corrections.approveAll', { count: lines.length })}
          onPress={() => void decide(lines, true)}
          disabled={busy !== null}
          testID="pending-approve-all"
        />
      ) : null}
    </View>
  );
}

function HistoryTab() {
  const { client } = useServices();
  const { state, reload } = useLoad(() => client.corrections(null, 80), [client]);
  const done = (state.data?.corrections ?? []).filter((c) => c.status !== 'PENDING');
  if (state.status === 'loading' && !state.data)
    return <SkeletonList rows={3} testID="history-loading" />;
  if (state.status === 'failed')
    return (
      <Notice
        tone="danger"
        title={errorText(state.error).title}
        action={{ label: t('common.retry'), onPress: reload }}
        testID="history-error"
      />
    );
  if (done.length === 0)
    return <EmptyState sentence={t('corrections.noHistory')} testID="history-none" />;
  return (
    <ListCard testID="history-list">
      {done
        .flatMap((c) => c.lines)
        .map((line, i, all) => (
          <ListRow
            key={line.lineId}
            icon={line.status === 'APPROVED' ? 'approved' : 'cross'}
            label={line.productName ?? t('common.unnamed')}
            line={[
              line.status === 'APPROVED'
                ? t('corrections.approved')
                : line.status === 'REJECTED'
                ? t('corrections.rejected')
                : line.status,
              t('corrections.fromTo', {
                from: countText(line.previousCurrentCount),
                to: countText(line.requestedCurrentCount),
              }),
              line.processedAt ? shortDate(line.processedAt) : null,
              line.rejectionReason,
            ]
              .filter(Boolean)
              .join(' · ')}
            last={i === all.length - 1}
            testID={`history-${line.lineId}`}
          />
        ))}
    </ListCard>
  );
}
