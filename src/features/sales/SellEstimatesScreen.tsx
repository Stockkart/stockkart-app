/**
 * Sell estimates (the web's Sell Estimate page): quotes for a customer that do not take payment.
 * Chips Open / Locked / Converted / All (all but thrown away), a search by estimate number or
 * customer, newest change first. "New estimate" opens an empty one on the server
 * (`POST /estimates`) and goes straight to adding items; a row opens the estimate.
 */
import { useNavigation } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { SellEstimate, SellEstimateState } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  ChoiceChips,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { estimateStateLabel } from './estimateView';
import { rowDay } from './salesView';
import { PagedList } from './PagedList';
import { useDebounced } from './useDebounced';
import { usePaged } from './usePaged';

type Tab = SellEstimateState | 'ALL';

const TABS: readonly Choice<Tab>[] = [
  { value: 'OPEN', label: t('sellEstimates.open') },
  { value: 'LOCKED', label: t('sellEstimates.locked') },
  { value: 'CONVERTED', label: t('sellEstimates.tabConverted') },
  { value: 'ALL', label: t('sellEstimates.all') },
];

export function SellEstimatesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const [tab, setTab] = useState<Tab>('OPEN');
  const [text, setText] = useState('');
  const query = useDebounced(text, SEARCH_DEBOUNCE_MS);
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const inFlight = useRef(false);
  const paged = usePaged(
    async (n) => {
      const page = await client.sellEstimates(tab === 'ALL' ? null : tab, query, n);
      return { rows: page.estimates ?? [], more: (page.page ?? n) + 1 < (page.totalPages ?? 0) };
    },
    (e) => e.purchaseId,
    [client, tab, query],
  );
  useFocusReload(paged.refresh);

  async function create() {
    if (inFlight.current) return;
    inFlight.current = true;
    setCreating(true);
    setFailure(null);
    try {
      const estimate = await client.createSellEstimate({ businessType: shop.verticalId });
      navigation.navigate('EstimateDetail', { id: estimate.purchaseId });
      navigation.navigate('EstimateEdit', { id: estimate.purchaseId });
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setCreating(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <Screen
      title={t('sellEstimates.title')}
      onBack={() => navigation.goBack()}
      backTestID="sell-estimates-back"
      testID="sell-estimates"
      footer={
        <PrimaryButton
          label={t('sellEstimates.new')}
          icon="plus"
          loading={creating}
          onPress={() => void create()}
          testID="sell-estimates-new"
        />
      }
    >
      <View style={{ flex: 1, gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="sell-estimates-error"
          />
        ) : null}
        <PagedList
          paged={paged}
          keyOf={(e) => e.purchaseId}
          header={
            <>
              <ChoiceChips
                choices={TABS}
                value={tab}
                onChange={setTab}
                label={t('sellEstimates.title')}
                layout="fill"
                testID="sell-estimates-tabs"
              />
              <SearchField
                value={text}
                onChangeText={setText}
                placeholder={t('sellEstimates.search')}
                label={t('sellEstimates.search')}
                clearLabel={t('common.clear')}
                testID="sell-estimates-search"
              />
            </>
          }
          empty={t('sellEstimates.none')}
          emptyIcon="document"
          renderRow={(e: SellEstimate, last) => (
            <ListRow
              label={e.customerName || t('sellEstimates.noCustomer')}
              line={dotJoin(
                e.estimateNo ?? t('sellEstimates.noNumber'),
                tab !== 'ALL'
                  ? null
                  : e.estimateState === 'CONVERTED'
                  ? t('sellEstimates.tabConverted')
                  : estimateStateLabel(e.estimateState),
                rowDay(e.updatedAt),
              )}
              amount={rupees(e.grandTotal)}
              amountLine={tn('sellEstimates.items', e.itemCount ?? 0)}
              onPress={() => navigation.navigate('EstimateDetail', { id: e.purchaseId })}
              last={last}
              testID={`sell-estimate-${e.purchaseId}`}
            />
          )}
          testID="sell-estimates-list"
        />
      </View>
    </Screen>
  );
}
