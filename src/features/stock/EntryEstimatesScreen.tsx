/**
 * Entry estimates (the web's Entry Estimate page): stock entries saved as drafts on the server.
 * Tabs Open / Locked / Converted / All. An open estimate can be edited, locked or thrown away; a
 * locked estimate with GST waits to be turned into a bill (it opens Add stock with its lines);
 * locking one without GST adds its stock at once, sellable only on estimates.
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
      navigation.navigate('StockEntry');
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
                  {item.state === 'OPEN' ? (
                    <>
                      <SecondaryButton
                        label={t('estimates.edit')}
                        icon="edit"
                        loading={busy === item.id}
                        onPress={() => withDraftCheck(() => void openEstimate(item, 'estimate'))}
                        testID={`estimate-${item.id}-edit`}
                      />
                      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                        <View style={{ flex: 1 }}>
                          <SecondaryButton
                            label={t('estimates.lock')}
                            icon="lock"
                            disabled={item.itemCount <= 0 || busy !== null}
                            onPress={() => setPending({ kind: 'lock', estimate: item })}
                            testID={`estimate-${item.id}-lock`}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <TextButton
                            label={t('estimates.discard')}
                            onPress={() => setPending({ kind: 'discard', estimate: item })}
                            testID={`estimate-${item.id}-discard`}
                          />
                        </View>
                      </View>
                    </>
                  ) : item.awaitingConversion ? (
                    <>
                      <SecondaryButton
                        label={t('estimates.convert')}
                        icon="addStock"
                        loading={busy === item.id}
                        onPress={() => withDraftCheck(() => void openEstimate(item, 'bill'))}
                        testID={`estimate-${item.id}-convert`}
                      />
                      <TextButton
                        label={t('estimates.discard')}
                        onPress={() => setPending({ kind: 'discard', estimate: item })}
                        testID={`estimate-${item.id}-discard`}
                      />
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
          pending?.kind === 'lock'
            ? pending.estimate.taxable
              ? t('estimates.lockTaxable')
              : t('estimates.lockBasic')
            : t('estimates.discardExplanation')
        }
        confirmLabel={pending?.kind === 'lock' ? t('estimates.lock') : t('estimates.discard')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => pending && void act(pending.kind, pending.estimate)}
        onCancel={() => setPending(null)}
        testID="estimates-confirm"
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
