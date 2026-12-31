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
  AppText,
  ChoiceChips,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { estimateStateLabel } from './estimateView';
import { PagedList } from './PagedList';
import { useDebounced } from './useDebounced';
import { usePaged } from './usePaged';

type Tab = SellEstimateState | 'ALL';

const TABS: readonly Choice<Tab>[] = [
  { value: 'OPEN', label: t('sellEstimates.open') },
  { value: 'LOCKED', label: t('sellEstimates.locked') },
  { value: 'CONVERTED', label: t('sellEstimates.converted') },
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
          renderRow={(e: SellEstimate) => (
            <ListCard>
              <ListRow
                icon="document"
                label={e.estimateNo ?? t('sellEstimates.noNumber')}
                line={[
                  estimateStateLabel(e.estimateState),
                  e.customerName,
                  t('sellEstimates.items', { count: e.itemCount }),
                  e.updatedAt ? shortDate(e.updatedAt) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<AppText>{rupees(e.grandTotal)}</AppText>}
                onPress={() => navigation.navigate('EstimateDetail', { id: e.purchaseId })}
                last
                testID={`sell-estimate-${e.purchaseId}`}
              />
            </ListCard>
          )}
          testID="sell-estimates-list"
        />
      </View>
    </Screen>
  );
}
