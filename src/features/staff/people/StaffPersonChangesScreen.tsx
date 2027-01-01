/**
 * Profile changes of one person (the web's Profile changes tab, with its Approved and Rejected
 * chips): every change of name or phone the person asked for from the Team app, newest first,
 * with what was asked, when, how it was decided and the reason given. A change still waiting is
 * decided on Requests (a row leads there). The server lists changes per shop and status, at most
 * 100 each, so an older change of a busy shop may be missing: the screen says so when a list is full.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import { AppText, EmptyState, ListCard, ListRow, SkeletonList } from '../../../components';
import { t } from '../../../i18n';
import { dateTimeText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { LoadFailed } from '../staffKit';
import { CHANGE_STATUSES, changeLine, changesOf, changeStatusLabel } from './history';
import { PersonTopic, usePerson } from './personKit';

/** The server's cap on one status list (`ProfileChangeService.MAX_LIST`). */
const LIST_MAX = 100;

export function StaffPersonChangesScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonChanges'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const lists = useLoad(
    () => Promise.all(CHANGE_STATUSES.map((status) => client.profileChangesOf(status))),
    [client],
  );

  return (
    <PersonTopic
      title={t('staffPersonChanges.title')}
      testID="person-changes"
      person={person}
      allowed={(gate) => gate.can('ADD_EDIT_EMPLOYEES')}
    >
      {() => {
        if (lists.state.status === 'failed' && !lists.state.data)
          return (
            <LoadFailed
              error={lists.state.error}
              onRetry={lists.reload}
              testID="person-changes-load-error"
            />
          );
        if (!lists.state.data) return <SkeletonList rows={3} testID="person-changes-loading" />;
        const changes = changesOf(lists.state.data, id);
        const full = lists.state.data.some((list) => list.length >= LIST_MAX);
        return (
          <View style={{ gap: tokens.space.md }}>
            {changes.length === 0 ? (
              <EmptyState sentence={t('staffPersonChanges.none')} testID="person-changes-none" />
            ) : (
              <ListCard testID="person-changes-list">
                {changes.map((c, i) => (
                  <ListRow
                    key={c.id}
                    icon={c.status === 'PENDING' ? 'clock' : 'person'}
                    label={changeLine(c) || t('staffPersonChanges.noChange')}
                    line={dotJoin(
                      changeStatusLabel(c.status),
                      dateTimeText(c.createdAt, { year: true }),
                      c.note,
                    )}
                    onPress={
                      c.status === 'PENDING'
                        ? () => navigation.navigate('StaffRequests')
                        : undefined
                    }
                    last={i === changes.length - 1}
                    testID={`person-changes-row-${c.id}`}
                  />
                ))}
              </ListCard>
            )}
            {full ? (
              <AppText color="textSecondary" testID="person-changes-full">
                {t('staffPersonChanges.capped', { max: LIST_MAX })}
              </AppText>
            ) : null}
          </View>
        );
      }}
    </PersonTopic>
  );
}
