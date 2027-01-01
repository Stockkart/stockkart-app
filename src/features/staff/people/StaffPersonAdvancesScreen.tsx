/**
 * Advances of one person (the web's Advances tab): each advance with its date, amount, what is
 * still to recover and the monthly cut, as the server counts them (cancelled ones say so). Main
 * action: Give advance (the existing screen). Needs VIEW_SALARIES and MANAGE_ADVANCES.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { rupees } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { advanceOrder } from '../payroll';
import { LoadFailed } from '../staffKit';
import { PersonTopic, usePerson } from './personKit';

export function StaffPersonAdvancesScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonAdvances'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const advances = useLoad(() => client.employeeAdvances(id), [client, id]);
  useFocusReload(advances.reload);

  return (
    <PersonTopic
      title={t('staffPersonAdvances.title')}
      testID="person-advances"
      person={person}
      allowed={(gate) => gate.can('VIEW_SALARIES') && gate.can('MANAGE_ADVANCES')}
      footer={(e) =>
        e.status === 'ACTIVE' ? (
          <PrimaryButton
            label={t('staffPersonAdvances.give')}
            onPress={() => navigation.navigate('StaffGiveAdvance', { employeeId: id })}
            testID="person-advances-give"
          />
        ) : null
      }
    >
      {() => {
        if (advances.state.status === 'failed' && !advances.state.data)
          return (
            <LoadFailed
              error={advances.state.error}
              onRetry={advances.reload}
              testID="person-advances-load-error"
            />
          );
        if (!advances.state.data) return <SkeletonList rows={3} testID="person-advances-loading" />;
        const items = advanceOrder(advances.state.data);
        return (
          <View style={{ gap: tokens.space.md }}>
            {items.length === 0 ? (
              <EmptyState sentence={t('staffPersonAdvances.none')} testID="person-advances-none" />
            ) : (
              <ListCard testID="person-advances-list">
                {items.map((a, i) => (
                  <ListRow
                    key={a.id}
                    icon="salary"
                    label={dayLabel(a.date)}
                    line={dotJoin(
                      a.status === 'CANCELLED'
                        ? t('staffPersonAdvances.cancelled')
                        : t('staffPersonAdvances.toRecover', { amount: rupees(a.outstanding) }),
                      a.status === 'CANCELLED'
                        ? null
                        : t('staffPersonAdvances.monthly', { amount: rupees(a.monthlyDeduction) }),
                      a.note,
                    )}
                    amount={rupees(a.amount)}
                    last={i === items.length - 1}
                    testID={`person-advances-row-${a.id}`}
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
