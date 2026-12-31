/**
 * Entry estimates (the web's Entry Estimate page): stock entries saved as drafts on the server.
 * Tabs Open / Locked / Converted / All. Every estimate that can still become a vendor bill has
 * one main button, "Turn into a bill": it opens the check screen, which asks only for what is
 * missing and saves the bill (no lock step: the server converts an open estimate as it is). An
 * open estimate can also be edited; under its more action: "Keep as estimate stock" (the web's
 * Lock for an estimate without GST: stock that sells on estimates only) and "Throw away".
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';

import type { EntryEstimateSummary, EstimateState } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  ConfirmSheet,
  EmptyState,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { draftContextOf } from './stockContext';
import { useStockDraft } from './StockDraftContext';
import { emptyDraft, estimateToDraft } from './stockDraft';

type Tab = 'OPEN' | 'LOCKED' | 'CONVERTED' | 'ALL';

const TABS: readonly Choice<Tab>[] = [
  { value: 'OPEN', label: t('estimates.open') },
  { value: 'LOCKED', label: t('estimates.locked') },
  { value: 'CONVERTED', label: t('estimates.converted') },
  { value: 'ALL', label: t('estimates.all') },
];

type Pending = { kind: 'lock' | 'discard'; estimate: EntryEstimateSummary } | null;

export function EntryEstimatesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shopData = useShopData();
  const { drafts, state: draftState } = useStockDraft();
  const { tokens } = useTheme();
  const [tab, setTab] = useState<Tab>('OPEN');
  const { state, reload } = useLoad(
    () => client.entryEstimates(tab === 'ALL' ? null : (tab as EstimateState)),
    [client, tab],
  );
  useFocusReload(reload);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [replace, setReplace] = useState<null | (() => void)>(null);
  const [more, setMore] = useState<EntryEstimateSummary | null>(null);
  const data = shopData.state.status === 'ready' ? shopData.state.data : null;

  /** Opening an estimate replaces the draft on the phone: ask first when it has products. */
  function withDraftCheck(open: () => void) {
    if (draftState.draft && draftState.draft.lines.length > 0) setReplace(() => open);
    else open();
  }

  async function openEstimate(summary: EntryEstimateSummary, mode: 'estimate' | 'bill') {
    if (!data) return;
    setBusy(summary.id);
    setFailure(null);
    try {
      const estimate = await client.entryEstimate(summary.id);
      const vendor = estimate.vendorId
        ? await client.vendor(estimate.vendorId).catch(() => null)
        : null;
      const ctx = draftContextOf(data);
      drafts.start(estimateToDraft(estimate, vendor, mode, ctx));
      navigation.navigate(mode === 'bill' ? 'EstimateToBill' : 'StockEntry');
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function act(kind: 'lock' | 'discard', summary: EntryEstimateSummary) {
    setPending(null);
    setBusy(summary.id);
    setFailure(null);
    try {
      if (kind === 'lock') await client.lockEntryEstimate(summary.id);
      else await client.discardEntryEstimate(summary.id);
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const list = state.data?.estimates ?? [];
  const failureText = failure
    ? errorText(failure)
    : state.status === 'failed'
    ? errorText(state.error)
    : null;

  return (
    <Screen
      title={t('estimates.title')}
      onBack={() => navigation.goBack()}
      backTestID="estimates-back"
      testID="estimates"
      footer={
        <PrimaryButton
          label={t('estimates.new')}
          icon="plus"
          disabled={!data}
          onPress={() =>
            withDraftCheck(() => {
              if (!data) return;
              drafts.start(emptyDraft('estimate', draftContextOf(data).today));
              navigation.navigate('StockEntry');
            })
          }
          testID="estimates-new"
        />
      }
    >
      <View style={{ flex: 1, gap: tokens.space.md }}>
        <ChoiceChips
          choices={TABS}
          value={tab}
          onChange={setTab}
          label={t('estimates.title')}
          layout="scroll"
          testID="estimates-tabs"
        />
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="estimates-error"
          />
        ) : null}
        {state.status === 'loading' && list.length === 0 ? (
          <SkeletonList rows={3} testID="estimates-loading" />
        ) : list.length === 0 && state.status === 'ready' ? (
          <EmptyState icon="document" sentence={t('estimates.none')} testID="estimates-none" />
        ) : (
          <FlatList
            data={list}
            keyExtractor={(e) => e.id}
            ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
            renderItem={({ item }) => (
              <Card testID={`estimate-${item.id}`}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText variant="heading">{item.estimateNo}</AppText>
                  <AppText>{rupees(item.invoiceTotal)}</AppText>
                </View>
                <AppText variant="secondary" color="textSecondary">
                  {dotJoin(
                    stateLabel(item),
                    nb(tn('estimates.items', item.itemCount)),
                    nb(item.taxable ? t('estimates.withGst') : t('estimates.noGst')),
                    item.vendorInvoiceNo
                      ? t('estimates.billNo', { number: item.vendorInvoiceNo })
                      : null,
                    nb(shortDate(item.updatedAt ?? item.createdAt ?? '')),
                  )}
                </AppText>
                <View style={{ marginTop: tokens.space.sm, gap: tokens.space.sm }}>
                  {item.state === 'OPEN' || item.awaitingConversion ? (
                    <>
                      {item.itemCount > 0 ? (
                        <SecondaryButton
                          label={t('estimates.convert')}
                          icon="receipt"
                          loading={busy === item.id}
                          disabled={busy !== null && busy !== item.id}
                          onPress={() => withDraftCheck(() => void openEstimate(item, 'bill'))}
                          testID={`estimate-${item.id}-convert`}
                        />
                      ) : null}
                      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                        {item.state === 'OPEN' ? (
                          <View style={{ flex: 1 }}>
                            <TextButton
                              label={t('estimates.edit')}
                              onPress={() =>
                                withDraftCheck(() => void openEstimate(item, 'estimate'))
                              }
                              testID={`estimate-${item.id}-edit`}
                            />
                          </View>
                        ) : null}
                        <View style={{ flex: 1 }}>
                          {canLock(item) ? (
                            <TextButton
                              label={t('estimates.more')}
                              onPress={() => setMore(item)}
                              testID={`estimate-${item.id}-more`}
                            />
                          ) : (
                            <TextButton
                              label={t('estimates.discard')}
                              onPress={() => setPending({ kind: 'discard', estimate: item })}
                              testID={`estimate-${item.id}-discard`}
                            />
                          )}
                        </View>
                      </View>
                    </>
                  ) : null}
                </View>
              </Card>
            )}
            testID="estimates-list"
          />
        )}
      </View>
      <ConfirmSheet
        visible={pending !== null}
        question={
          pending?.kind === 'lock' ? t('estimates.lockQuestion') : t('estimates.discardQuestion')
        }
        explanation={
          pending?.kind === 'lock' ? t('estimates.lockBasic') : t('estimates.discardExplanation')
        }
        confirmLabel={pending?.kind === 'lock' ? t('estimates.keep') : t('estimates.discard')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => pending && void act(pending.kind, pending.estimate)}
        onCancel={() => setPending(null)}
        testID="estimates-confirm"
      />
      <OptionSheet
        visible={more !== null}
        title={t('common.moreActions')}
        options={[
          { value: 'lock', label: t('estimates.keep'), line: t('estimates.keepLine') },
          { value: 'discard', label: t('estimates.discard') },
        ]}
        value={null}
        onPick={(v) => {
          const estimate = more;
          setMore(null);
          if (estimate) setPending({ kind: v === 'lock' ? 'lock' : 'discard', estimate });
        }}
        onCancel={() => setMore(null)}
        testID="estimates-more"
      />
      <ConfirmSheet
        visible={replace !== null}
        question={t('estimates.replaceQuestion')}
        explanation={t('estimates.replaceExplanation')}
        confirmLabel={t('estimates.replaceConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const open = replace;
          setReplace(null);
          open?.();
        }}
        onCancel={() => setReplace(null)}
        testID="estimates-replace"
      />
    </Screen>
  );
}

/**
 * "Keep as estimate stock" (the server's lock) is offered only where it does something a shop
 * wants: an open estimate without GST, whose stock then sells on estimates. Locking one with GST
 * only freezes it until it becomes a bill, which "Turn into a bill" does without it.
 */
export function canLock(e: EntryEstimateSummary): boolean {
  return e.state === 'OPEN' && e.itemCount > 0 && !e.taxable;
}

function stateLabel(e: EntryEstimateSummary): string {
  if (e.awaitingConversion) return t('estimates.awaiting');
  switch (e.state) {
    case 'OPEN':
      return t('estimates.open');
    case 'LOCKED':
      return t('estimates.locked');
    case 'CONVERTED':
      return t('estimates.converted');
    default:
      return e.state;
  }
}
