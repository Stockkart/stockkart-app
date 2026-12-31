/**
 * Sell's product search with the options the desktop's Scan & Sell search has: the matching
 * batches in stock (sold-out ones never show: they cannot go on a bill), a row of company chips
 * with the server's counts when the matches come from more than one company (the top five, as on
 * the web), and "Show more" for the next page. The chips only appear while searching, so the
 * counter screen itself stays as it was.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import type { InventoryItem } from '../../api/contracts';
import type { FacetValue } from '../../api/searchCalls';
import { useServices } from '../../app/services';
import {
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import { stockLine } from '../products/productView';
import { SEARCH_DEBOUNCE_MS } from './directAdd';
import { companyChips, sellSearchRequest } from './searchRequest';

export type SellSearchState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'ready'; items: InventoryItem[]; total: number; more: boolean }
  | { status: 'failed'; error: unknown };

export interface SellSearch {
  results: SellSearchState;
  companies: FacetValue[];
  company: string | null;
  setCompany(company: string | null): void;
  loadingMore: boolean;
  loadMore(): void;
}

/** Debounced search for `query`; a newer keystroke or chip cancels an older answer. */
export function useSellSearch(query: string): SellSearch {
  const { client } = useServices();
  const [results, setResults] = useState<SellSearchState>({ status: 'idle' });
  const [companies, setCompanies] = useState<FacetValue[]>([]);
  const [company, setCompany] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const run = useRef(0);
  const page = useRef(0);
  const searched = useRef('');
  const text = query.trim();

  // New text starts again from every company.
  useEffect(() => {
    setCompany(null);
    setCompanies([]);
  }, [text]);

  useEffect(() => {
    const id = ++run.current;
    setLoadingMore(false);
    if (text === '') {
      setResults({ status: 'idle' });
      return;
    }
    setResults({ status: 'searching' });
    // Typing waits for a pause; a tapped company chip searches at once.
    const wait = searched.current === text ? 0 : SEARCH_DEBOUNCE_MS;
    const timer = setTimeout(() => {
      searched.current = text;
      client.searchProducts(sellSearchRequest(text, company, 0)).then(
        (answer) => {
          if (id !== run.current) return;
          page.current = 0;
          // A chosen company keeps the chips it was picked from (its own answer counts only it).
          if (company === null) setCompanies(answer.facets.companyName ?? []);
          setResults({
            status: 'ready',
            items: answer.data,
            total: answer.page.totalItems,
            more: answer.page.page + 1 < answer.page.totalPages,
          });
        },
        (error: unknown) => {
          if (id !== run.current) return;
          setResults({ status: 'failed', error });
        },
      );
    }, wait);
    return () => clearTimeout(timer);
  }, [text, company, client]);

  const loadMore = useCallback(() => {
    if (results.status !== 'ready' || !results.more || loadingMore) return;
    const id = run.current;
    const next = page.current + 1;
    setLoadingMore(true);
    client.searchProducts(sellSearchRequest(text, company, next)).then(
      (answer) => {
        if (id !== run.current) return;
        page.current = next;
        setLoadingMore(false);
        setResults((now) => {
          if (now.status !== 'ready') return now;
          const seen = new Set(now.items.map((item) => item.id));
          return {
            status: 'ready',
            items: [...now.items, ...answer.data.filter((item) => !seen.has(item.id))],
            total: answer.page.totalItems,
            more: answer.page.page + 1 < answer.page.totalPages,
          };
        });
      },
      () => {
        if (id !== run.current) return;
        // The rows on screen stay; "Show more" can be pressed again.
        setLoadingMore(false);
      },
    );
  }, [results, loadingMore, client, text, company]);

  return { results, companies, company, setCompany, loadingMore, loadMore };
}

const ALL = '__all';

/** A search row's second line: company, stock left, batch. */
export function sellResultLine(item: InventoryItem): string {
  return dotJoin(
    item.companyName,
    stockLine(item),
    item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
  );
}

export function SellSearchResults({
  search,
  onPick,
}: {
  search: SellSearch;
  onPick: (item: InventoryItem) => void;
}) {
  const { tokens } = useTheme();
  const { results, company } = search;
  const chips = companyChips(search.companies);
  // A company picked from the chips stays offered even when it is no longer in the top five.
  const offered =
    company && !chips.some((c) => c.value === company)
      ? [...chips, { value: company, label: company, count: 0 }]
      : chips;
  const chipRow =
    offered.length > 0 ? (
      <ChoiceChips
        layout="scroll"
        label={t('sell.companyFilter')}
        value={company ?? ALL}
        onChange={(value) => search.setCompany(value === ALL || value === company ? null : value)}
        choices={[
          { value: ALL, label: t('sell.companyAll') },
          ...offered.map((c) => ({
            value: c.value,
            label:
              c.count > 0
                ? t('sell.companyChip', { company: c.label || c.value, count: count(c.count) })
                : c.label || c.value,
          })),
        ]}
        testID="sell-companies"
      />
    ) : null;

  if (results.status === 'searching' || results.status === 'idle') {
    return (
      <View style={{ paddingHorizontal: SCREEN_PADDING, gap: tokens.space.md }}>
        {chipRow}
        <SkeletonList rows={4} testID="sell-results-loading" />
      </View>
    );
  }
  if (results.status === 'failed') {
    const text = errorText(results.error);
    return (
      <View style={{ paddingHorizontal: SCREEN_PADDING }}>
        <Notice tone="danger" title={text.title} line={text.line} testID="sell-results-error" />
      </View>
    );
  }
  if (results.items.length === 0) {
    return (
      <View style={{ paddingHorizontal: SCREEN_PADDING, gap: tokens.space.md }}>
        {chipRow}
        <EmptyState sentence={t('sell.noMatch')} testID="sell-no-match" />
      </View>
    );
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      testID="sell-results"
    >
      {chipRow}
      <ListCard>
        {results.items.map((item, i) => (
          <ListRow
            key={item.id}
            label={item.name ?? t('common.unnamed')}
            line={sellResultLine(item)}
            amount={rupees(item.priceToRetail)}
            onPress={() => onPick(item)}
            accessibilityLabel={t('sell.addItem', {
              name: item.name ?? t('common.unnamed'),
              price: rupees(item.priceToRetail),
            })}
            last={i === results.items.length - 1}
            testID={`sell-result-${item.id}`}
          />
        ))}
      </ListCard>
      {search.loadingMore ? (
        <ActivityIndicator color={tokens.color.brand} />
      ) : results.more ? (
        <TextButton
          label={t('sell.showMore', {
            shown: count(results.items.length),
            total: count(results.total),
          })}
          onPress={search.loadMore}
          testID="sell-more"
        />
      ) : null}
    </ScrollView>
  );
}
