/**
 * Barcodes (the web's Barcodes page, without printing): the shop's barcodes by status (one row of
 * filter chips that scrolls sideways, then the search, then the list right away), "Make new
 * barcodes" pinned at the bottom (how many and a batch name in a sheet), and a tap on an unused
 * one for what can be done with it: put it on a product, or remove it (the owner removes; anyone
 * else asks the owner). Printing labels and the label layout stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Share, View } from 'react-native';

import type { BarcodeItem, BarcodeStatus, ProductSuggestion } from '../../api/contracts';
import { MAX_LABEL_CODES } from '../../api/setupCalls';
import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { dotJoin } from '../../lib/text';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { ActionSheet, type SheetAction } from '../sales/ActionSheet';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { labelCodes, labelListText } from './labelShare';

type Filter = 'UNUSED' | 'ATTACHED' | 'DELETE_REQUESTED' | 'ALL' | 'EXISTING';

const FILTERS: readonly Choice<Filter>[] = [
  { value: 'UNUSED', label: t('barcodes.unused') },
  { value: 'ATTACHED', label: t('barcodes.attached') },
  { value: 'DELETE_REQUESTED', label: t('barcodes.deleteRequested') },
  { value: 'ALL', label: t('barcodes.all') },
  { value: 'EXISTING', label: t('barcodes.existing') },
];

/** Whole number 1–500 (inventory-api's limit), or null. */
export function generateCount(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= 1 && n <= 500 ? n : null;
}

export function BarcodesScreen() {
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const [filter, setFilter] = useState<Filter>('UNUSED');
  const [query, setQuery] = useState('');
  const [making, setMaking] = useState(false);
  const [howMany, setHowMany] = useState('10');
  const [howManyError, setHowManyError] = useState<string | undefined>();
  const [batch, setBatch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [chosen, setChosen] = useState<BarcodeItem | null>(null);
  const [attaching, setAttaching] = useState<BarcodeItem | null>(null);
  const owner = shopData.state.status === 'ready' && shopData.state.data.access.owner;

  const status: BarcodeStatus | null = filter === 'ALL' || filter === 'EXISTING' ? null : filter;
  const source = filter === 'EXISTING' ? 'EXISTING' : 'GENERATED';
  const { state, reload } = useLoad(
    () => client.barcodes({ source, status, query }),
    [client, source, status, query],
  );

  async function run(id: string, work: () => Promise<string | null>) {
    setBusy(id);
    setFailure(null);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage(text);
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  function make() {
    const n = generateCount(howMany);
    if (n === null) {
      setHowManyError(t('barcodes.howManyInvalid'));
      return;
    }
    if (busy !== null) return;
    setMaking(false);
    void run('generate', async () => {
      const made = await client.generateBarcodes(n, batch);
      setFilter('UNUSED');
      return tn('barcodes.made', made.length);
    });
  }

  const n = generateCount(howMany);
  const list = state.data ?? [];

  /** Parity: the codes on screen as a text list (the server has label data, no label file). */
  function shareList() {
    if (busy !== null) return;
    const codes = labelCodes(list.map((item) => item.code)).slice(0, MAX_LABEL_CODES);
    void run('share', async () => {
      const labels = await client.barcodeLabels(codes);
      await Share.share({ message: labelListText(shop.shopName, codes, labels) });
      return null;
    });
  }
  const actions: SheetAction[] = chosen ? rowActions(chosen, owner) : [];

  function act(key: string, item: BarcodeItem) {
    if (key === 'attach') setAttaching(item);
    else if (key === 'keep')
      void run(
        item.code,
        async () => (await client.rejectBarcodeDelete([item.code]), t('barcodes.kept')),
      );
    else if (key === 'remove')
      void run(item.code, async () => {
        const r = await client.deleteBarcodes([item.code]);
        return t('barcodes.removed', { count: r.deleted });
      });
    else if (key === 'ask')
      void run(
        item.code,
        async () => (await client.requestBarcodeDelete([item.code]), t('barcodes.asked')),
      );
  }

  return (
    <Screen
      title={t('barcodes.title')}
      onBack={() => navigation.goBack()}
      backTestID="barcodes-back"
      scroll
      testID="barcodes"
      footer={
        <PrimaryButton
          label={t('barcodes.make')}
          icon="plus"
          loading={busy === 'generate'}
          onPress={() => {
            setHowManyError(undefined);
            setMaking(true);
          }}
          testID="barcodes-make-open"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <ChoiceChips
          choices={FILTERS}
          value={filter}
          onChange={setFilter}
          label={t('barcodes.show')}
          layout="scroll"
          testID="barcodes-filter"
        />
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('barcodes.searchPlaceholder')}
          label={t('barcodes.searchLabel')}
          clearLabel={t('common.clear')}
          testID="barcodes-search"
        />
        {failure ? (
          <Notice
            tone="danger"
            title={errorText(failure).title}
            line={errorText(failure).line}
            testID="barcodes-error"
          />
        ) : null}
        {message ? <Notice tone="success" title={message} testID="barcodes-message" /> : null}

        {state.status === 'loading' && list.length === 0 ? (
          <SkeletonList rows={4} testID="barcodes-loading" />
        ) : state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="barcodes-load-error"
          />
        ) : list.length === 0 ? (
          <EmptyState
            icon="barcode"
            sentence={
              filter === 'UNUSED' && !query.trim() ? t('barcodes.noneUnused') : t('barcodes.none')
            }
            testID="barcodes-none"
          />
        ) : (
          <ListCard testID="barcodes-list">
            <ListRow
              icon="share"
              label={t('labels.share')}
              line={tn('labels.shareLine', Math.min(list.length, MAX_LABEL_CODES))}
              onPress={shareList}
              loading={busy === 'share'}
              testID="barcodes-share"
            />
            {list.map((item, i) => {
              const tappable = rowActions(item, owner).length > 0;
              return (
                <ListRow
                  key={`${item.source}-${item.code}`}
                  label={item.code}
                  line={barcodeLine(item)}
                  onPress={tappable ? () => setChosen(item) : undefined}
                  loading={busy === item.code}
                  disabled={busy !== null}
                  last={i === list.length - 1}
                  testID={`barcode-${item.code}`}
                />
              );
            })}
          </ListCard>
        )}
      </View>
      <ActionSheet
        visible={chosen !== null}
        title={chosen?.code ?? ''}
        actions={actions.map((a) => ({
          ...a,
          onPress: () => {
            if (chosen) act(a.key, chosen);
          },
        }))}
        onClose={() => setChosen(null)}
        testID="barcode-sheet"
      />
      <BottomSheet
        visible={making}
        closeLabel={t('common.cancel')}
        onClose={() => setMaking(false)}
        title={t('barcodes.make')}
        testID="barcodes-generate"
      >
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('barcodes.howMany')}
            value={howMany}
            onChangeText={(v) => {
              setHowMany(v.replace(/\D/g, ''));
              setHowManyError(undefined);
            }}
            numeric="whole"
            maxLength={3}
            helper={t('barcodes.howManyHelper')}
            error={howManyError}
            testID="barcodes-count"
          />
          <FormField
            label={t('barcodes.batch')}
            value={batch}
            onChangeText={setBatch}
            helper={t('barcodes.batchHelper')}
            testID="barcodes-batch"
          />
          <PrimaryButton
            label={n === null ? t('barcodes.make') : tn('barcodes.makeButton', n)}
            onPress={make}
            testID="barcodes-make"
          />
          <AppText variant="secondary" color="textSecondary">
            {t('barcodes.printOnComputer')}
          </AppText>
        </View>
      </BottomSheet>
      <AttachSheet
        code={attaching}
        onCancel={() => setAttaching(null)}
        onPick={(product) => {
          const code = attaching;
          setAttaching(null);
          if (code)
            void run(
              code.code,
              async () => (
                await client.attachBarcode(code.code, product.id),
                t('barcodes.attachedTo', { name: product.name })
              ),
            );
        }}
      />
    </Screen>
  );
}

/** A barcode row's second line: where it is, then what it is on. */
export function barcodeLine(item: BarcodeItem): string {
  return dotJoin(
    item.deleteRequestedAt
      ? item.deleteRequestedByName
        ? t('barcodes.askedToRemove', { name: item.deleteRequestedByName })
        : t('barcodes.deleteRequested')
      : item.status === 'UNUSED'
      ? t('barcodes.unused')
      : t('barcodes.attached'),
    item.labelName,
    item.labelCompany,
    item.batchId ? t('barcodes.batchLine', { batch: item.batchId }) : null,
    item.productCount ? tn('barcodes.stickers', item.productCount) : null,
  );
}

/**
 * What a tap on a barcode offers: an unused shop barcode can go on a product; the owner removes
 * it (or keeps one somebody asked to remove), anyone else asks the owner. A barcode already on a
 * product, or a product's own, has nothing to do.
 */
export function rowActions(item: BarcodeItem, owner: boolean): SheetAction[] {
  if (item.source === 'EXISTING' || item.status !== 'UNUSED') return [];
  const none = () => undefined;
  const actions: SheetAction[] = [
    { key: 'attach', icon: 'products', label: t('barcodes.attach'), onPress: none },
  ];
  if (owner) {
    if (item.deleteRequestedAt)
      actions.push({ key: 'keep', icon: 'check', label: t('barcodes.keep'), onPress: none });
    actions.push({ key: 'remove', icon: 'trash', label: t('barcodes.remove'), onPress: none });
  } else if (!item.deleteRequestedAt) {
    actions.push({ key: 'ask', icon: 'trash', label: t('barcodes.askRemove'), onPress: none });
  }
  return actions;
}

function AttachSheet({
  code,
  onPick,
  onCancel,
}: {
  code: BarcodeItem | null;
  onPick: (product: ProductSuggestion) => void;
  onCancel: () => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ProductSuggestion[]>([]);
  const run = useRef(0);
  useEffect(() => {
    if (!code) setQuery('');
  }, [code]);
  useEffect(() => {
    const id = ++run.current;
    if (query.trim().length < 2) {
      setFound([]);
      return;
    }
    const timer = setTimeout(() => {
      client.suggestProducts(query).then(
        (list) => id === run.current && setFound(list.slice(0, 8)),
        () => undefined,
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);
  return (
    <BottomSheet
      visible={code !== null}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID="barcode-attach-sheet"
      title={t('barcodes.attachTitle', { code: code?.code ?? '' })}
    >
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('products.searchPlaceholder')}
        label={t('barcodes.attachSearch')}
        clearLabel={t('common.clear')}
        testID="barcode-attach-search"
      />
      <View style={{ marginTop: tokens.space.sm }}>
        {found.length > 0 ? (
          <ListCard>
            {found.map((p, i) => (
              <ListRow
                key={p.id}
                icon="products"
                label={p.name}
                line={dotJoin(p.companyName, p.barcode) || undefined}
                onPress={() => onPick(p)}
                last={i === found.length - 1}
                testID={`barcode-attach-${p.id}`}
              />
            ))}
          </ListCard>
        ) : (
          <AppText color="textSecondary">{t('barcodes.attachHint')}</AppText>
        )}
      </View>
    </BottomSheet>
  );
}
