/**
 * Stock value (the web's MIS Stock page): a live snapshot of every lot, with the server's cost
 * value, selling value and possible profit for the rows the filter keeps. Chips All · Low ·
 * Never sold · both (the web's two tick boxes); search runs on submit. A row's sheet has the
 * rest of the web's columns and opens the product. Share sends the server's PDF or Excel.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import type { MisStockQuery, MisStockReport, MisStockRow } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import { ChoiceChips, EmptyState, Screen, SearchField, type Choice } from '../../components';
import { t } from '../../i18n';
import { reportFileName, type FileType } from '../../lib/reportFiles';
import { todayIst } from '../../lib/today';
import type { RootNavigation } from '../../navigation/routes';
import { MoreButton, ShareFooter } from './MoneyReportScreen';
import { ChartCard, SplitBar } from './charts/Charts';
import { stockFigures, stockFlags, stockItem, stockValueParts, type StockFilter } from './misView';
import {
  FigureCard,
  ItemList,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
  ShareProblem,
  useReportShare,
} from './ReportParts';
import { usePaged } from './usePaged';

const rowsOf = (r: MisStockReport) => r.rows ?? [];
const totalOf = (r: MisStockReport) => r.totalItems ?? 0;

export function StockValueScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [filter, setFilter] = useState<StockFilter>('all');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const { share, sharing, problem } = useReportShare();
  const stockQuery: MisStockQuery = { q: query, ...stockFlags(filter) };
  const paged = usePaged<MisStockReport, MisStockRow>(
    (page) => client.misStockRows({ ...stockQuery, page }),
    rowsOf,
    totalOf,
    [client, shop.shopId, filter, query],
  );
  const filters: readonly Choice<StockFilter>[] = [
    { value: 'all', label: t('mis.stockAll') },
    { value: 'low', label: t('mis.lowStock') },
    { value: 'dead', label: t('mis.neverSold') },
    { value: 'both', label: t('mis.lowAndNeverSold') },
  ];

  function onShare(type: FileType) {
    const today = todayIst();
    void share(
      client.misFile('stock', stockQuery, type === 'pdf' ? 'pdf' : 'excel'),
      reportFileName('stock', today, today, type),
      type,
    );
  }

  return (
    <Screen
      title={t('mis.stockTitle')}
      onBack={() => navigation.goBack()}
      backTestID="stock-value-back"
      testID="stock-value"
      footer={
        <ShareFooter
          disabled={paged.state.status !== 'ready'}
          sharing={sharing}
          onShare={onShare}
          testID="stock-value-share"
        />
      }
    >
      <ReportScroll refreshing={paged.refreshing} onRefresh={paged.reload}>
        <ChoiceChips
          choices={filters}
          value={filter}
          onChange={setFilter}
          label={t('mis.stockTitle')}
          layout="scroll"
          testID="stock-value-filter"
        />
        <SearchField
          value={text}
          onChangeText={setText}
          onSubmit={() => setQuery(text.trim())}
          placeholder={t('mis.searchStock')}
          label={t('common.search')}
          clearLabel={t('common.clear')}
          testID="stock-value-search"
        />
        <ShareProblem problem={problem} testID="stock-value-share-problem" />
        {paged.state.status === 'failed' ? (
          <ReportProblem
            error={paged.state.error}
            onRetry={paged.reload}
            testID="stock-value-error"
          />
        ) : paged.state.status === 'loading' && !paged.state.data ? (
          <ReportSkeleton testID="stock-value-loading" />
        ) : paged.state.data ? (
          <>
            <FigureCard
              figures={stockFigures(paged.state.data.summary)}
              note={t('mis.stockNote')}
              testID="stock-value-figures"
            />
            <ChartCard title={t('mis.stockSplit')} testID="stock-value-split-card">
              <SplitBar
                title={t('mis.stockSplit')}
                slices={stockValueParts(paged.state.data.summary)}
                testID="stock-value-split"
              />
            </ChartCard>
            {paged.rows.length === 0 ? (
              <EmptyState sentence={t('mis.noStock')} testID="stock-value-none" />
            ) : (
              <ItemList
                entries={paged.rows.map((row) => ({
                  item: stockItem(row),
                  action: {
                    label: t('mis.openProduct'),
                    onPress: () => navigation.navigate('ProductDetail', { id: row.inventoryId }),
                  },
                  testID: `stock-value-row-${row.inventoryId}`,
                }))}
                testID="stock-value-rows"
              />
            )}
            <MoreButton paged={paged} testID="stock-value-more" />
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}
