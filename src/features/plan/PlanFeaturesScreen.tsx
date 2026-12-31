/**
 * What your plan includes (the web's My Plan "What your plan includes" list): every gated feature
 * with a tick when this shop's plan has it (`/plans/shop/entitlements`), and a lock for the ones
 * an upgrade unlocks. Billing, stock, GST and the rest are in every plan.
 */
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import { AppText, Chip, ListCard, ListRow, Notice, Screen, SkeletonList } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { featureRows } from './planView';

export function PlanFeaturesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.entitlements(), [client, shop.shopId]);
  const rows = state.data ? featureRows(state.data) : null;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={t('plan.whatYouGet')}
      onBack={() => navigation.goBack()}
      backTestID="plan-features-back"
      scroll
      testID="plan-features"
    >
      <AppText color="textSecondary" style={{ marginBottom: tokens.space.md }}>
        {t('plan.everyPlan')}
      </AppText>
      {failure ? (
        <Notice
          tone="danger"
          title={failure.title}
          action={{ label: t('common.retry'), icon: 'refresh', onPress: reload }}
          testID="plan-features-error"
        />
      ) : !rows ? (
        <SkeletonList rows={6} testID="plan-features-loading" />
      ) : (
        <ListCard>
          {rows.map((row, i) => (
            <ListRow
              key={row.feature}
              icon={row.included ? 'check' : 'lock'}
              label={row.label}
              line={row.included ? undefined : t('plan.locked')}
              trailing={row.comingSoon ? <Chip label={t('plan.comingSoon')} /> : undefined}
              trailingBelow
              last={i === rows.length - 1}
              testID={`plan-feature-${row.feature}`}
            />
          ))}
        </ListCard>
      )}
    </Screen>
  );
}
