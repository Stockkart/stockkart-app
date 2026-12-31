/**
 * Barcodes (the web's Barcodes page, without printing): make new shop barcodes, see them by status,
 * stick an unused one on a product, and remove unused ones (the owner removes; anyone else asks
 * the owner). Printing labels and the label layout stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { BarcodeItem, BarcodeStatus, ProductSuggestion } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  EmptyState,
  FormField,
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
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';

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
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const [filter, setFilter] = useState<Filter>('UNUSED');
  const [query, setQuery] = useState('');
  const [howMany, setHowMany] = useState('10');
  const [batch, setBatch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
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

  const n = generateCount(howMany);
  const list = state.data ?? [];

  return (
    <Screen
      title={t('barcodes.title')}
      onBack={() => navigation.goBack()}
      backTestID="barcodes-back"
      scroll
      testID="barcodes"
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? (
          <Notice
            tone="danger"
            title={errorText(failure).title}
            line={errorText(failure).line}
            testID="barcodes-error"
          />
        ) : null}
        {message ? <Notice tone="success" title={message} testID="barcodes-message" /> : null}
        <Card testID="barcodes-generate">
          <AppText variant="heading">{t('barcodes.make')}</AppText>
          <View style={{ flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm }}>
            <View style={{ flex: 1 }}>
              <FormField
                label={t('barcodes.howMany')}
                value={howMany}
                onChangeText={(v) => setHowMany(v.replace(/\D/g, ''))}
                keyboardType="number-pad"
                error={n === null ? t('barcodes.howManyInvalid') : undefined}
                testID="barcodes-count"
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label={t('barcodes.batch')}
                value={batch}
                onChangeText={setBatch}
                testID="barcodes-batch"
              />
            </View>
          </View>
          <PrimaryButton
            label={t('barcodes.makeButton', { count: n ?? 0 })}
            disabled={n === null || busy !== null}
            loading={busy === 'generate'}
            onPress={() =>
              void run('generate', async () => {
                const made = await client.generateBarcodes(n ?? 1, batch);
                setFilter('UNUSED');
                return t('barcodes.made', { count: made.length });
              })
            }
            testID="barcodes-make"
          />
          <AppText variant="secondary" color="textSecondary" style={{ marginTop: tokens.space.sm }}>
            {t('barcodes.printOnComputer')}
          </AppText>
        </Card>

        <ChoiceChips
          choices={FILTERS}
          value={filter}
          onChange={setFilter}
          label={t('barcodes.show')}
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
          <EmptyState sentence={t('barcodes.none')} testID="barcodes-none" />
        ) : (
          list.map((item) => (
            <Card key={`${item.source}-${item.code}`} testID={`barcode-${item.code}`}>
              <AppText variant="heading">{item.code}</AppText>
              <AppText variant="secondary" color="textSecondary">
                {[
                  item.deleteRequestedAt
                    ? t('barcodes.askedToRemove', { name: item.deleteRequestedByName ?? '' })
                    : item.status === 'UNUSED'
                    ? t('barcodes.unused')
                    : t('barcodes.attached'),
                  item.labelName,
                  item.labelCompany,
                  item.batchId ? t('barcodes.batchLine', { batch: item.batchId }) : null,
                  item.productCount ? t('barcodes.stickers', { count: item.productCount }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
              {item.source !== 'EXISTING' && item.status === 'UNUSED' ? (
                <View
                  style={{ flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm }}
                >
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      label={t('barcodes.attach')}
                      disabled={busy !== null}
                      onPress={() => setAttaching(item)}
                      testID={`barcode-${item.code}-attach`}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    {owner ? (
                      item.deleteRequestedAt ? (
                        <TextButton
                          label={t('barcodes.keep')}
                          onPress={() =>
                            void run(
                              item.code,
                              async () => (
                                await client.rejectBarcodeDelete([item.code]), t('barcodes.kept')
                              ),
                            )
                          }
                          testID={`barcode-${item.code}-keep`}
                        />
                      ) : null
                    ) : null}
                    {owner ? (
                      <TextButton
                        label={t('barcodes.remove')}
                        onPress={() =>
                          void run(item.code, async () => {
                            const r = await client.deleteBarcodes([item.code]);
                            return t('barcodes.removed', { count: r.deleted });
                          })
                        }
                        testID={`barcode-${item.code}-remove`}
                      />
                    ) : !item.deleteRequestedAt ? (
                      <TextButton
                        label={t('barcodes.askRemove')}
                        onPress={() =>
                          void run(
                            item.code,
                            async () => (
                              await client.requestBarcodeDelete([item.code]), t('barcodes.asked')
                            ),
                          )
                        }
                        testID={`barcode-${item.code}-ask`}
                      />
                    ) : null}
                  </View>
                </View>
              ) : null}
            </Card>
          ))
        )}
      </View>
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
    >
      <AppText variant="heading" style={{ marginBottom: tokens.space.sm }}>
        {t('barcodes.attachTitle', { code: code?.code ?? '' })}
      </AppText>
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
                line={[p.companyName, p.barcode].filter(Boolean).join(' · ') || undefined}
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
      <TextButton
        label={t('common.cancel')}
        onPress={onCancel}
        style={{ marginTop: tokens.space.sm }}
      />
    </BottomSheet>
  );
}
