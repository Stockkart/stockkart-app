/**
 * Pay of one person (the web's Salary tab): the pay that applies this month and every pay change
 * newest first with the month it starts in and how it is split. Main action: Change pay
 * (ADD_EDIT_EMPLOYEES, for someone still working). Only for a login that sees salaries.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import { AppText, Card, EmptyState, ListCard, ListRow, PrimaryButton } from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { payText, revisionsNewestFirst, splitLine } from './pay';
import { PersonTopic, usePerson } from './personKit';

export function StaffPersonPayScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonPay'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const settings = useLoad(() => client.peopleSettings().catch(() => null), [client]);
  const shopSplits = Boolean(settings.state.data?.salaryStructure?.enabled);

  return (
    <PersonTopic
      title={t('staffPersonPay.title')}
      testID="person-pay"
      person={person}
      allowed={(gate) => gate.can('VIEW_SALARIES')}
      footer={(e, gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && e.status === 'ACTIVE' && !e.payHidden ? (
          <PrimaryButton
            label={t('staffPersonPay.change')}
            onPress={() => navigation.navigate('StaffPersonPayChange', { id })}
            testID="person-pay-change"
          />
        ) : null
      }
    >
      {(e) => {
        const revisions = revisionsNewestFirst(e.salaryRevisions);
        return (
          <View style={{ gap: tokens.space.md }}>
            <Card testID="person-pay-now">
              <AppText color="textSecondary">{t('staffPersonPay.thisMonth')}</AppText>
              <AppText variant="heading">{payText(e.payType, e.salaryAmount)}</AppText>
            </Card>
            <AppText variant="heading">{t('staffPersonPay.changes')}</AppText>
            {revisions.length === 0 ? (
              <EmptyState sentence={t('staffPersonPay.none')} testID="person-pay-none" />
            ) : (
              <ListCard testID="person-pay-list">
                {revisions.map((r, i) => (
                  <ListRow
                    key={r.effectiveFrom}
                    icon="calendar"
                    label={t('staffPersonPay.fromMonth', { month: periodLabel(r.effectiveFrom) })}
                    line={`${payText(r.payType, r.amount)}\n${splitLine(r, shopSplits)}`}
                    last={i === revisions.length - 1}
                    testID={`person-pay-row-${r.effectiveFrom}`}
                  />
                ))}
              </ListCard>
            )}
          </View>
        );
      }}
    </PersonTopic>
  );
}
