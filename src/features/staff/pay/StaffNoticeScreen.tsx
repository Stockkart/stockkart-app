/**
 * One sent notice (the web's notice box): the whole text, when it was sent and by whom, who it
 * went to, and who has read it: chips All / Not yet / Read over the server's list
 * (`GET /hr/notices/{id}`), people who have not read it first. Main action while it is live:
 * "Withdraw notice", asked first; it then disappears from the Stockkart Team app for everyone it
 * was sent to. A withdrawn notice stays in the list, marked, and cannot be sent again from here
 * (the server has no "send again"; write a new notice).
 */
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  Chip,
  ChoiceChips,
  DangerButton,
  ListCard,
  ListRow,
  Notice,
  SkeletonList,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { dateTimeText } from '../../../lib/dateText';
import { useLoad } from '../../../lib/useLoad';
import type { RootParams } from '../../../navigation/routes';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  audienceLine,
  readerCounts,
  readerMatches,
  readerOrder,
  sentLine,
  type ReaderFilter,
} from './noticeView';

export function StaffNoticeScreen() {
  const { client } = useServices();
  const route = useRoute<RouteProp<RootParams, 'StaffNotice'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const { state, refreshing, reload } = useLoad(() => client.notice(id), [client, id]);
  const [filter, setFilter] = useState<ReaderFilter>('ALL');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const notice = state.data;

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await client.withdrawNotice(id);
      setDoneLine(t('staffNotice.withdrawnDone'));
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffNotice.title')}
      area="notices"
      testID="notice"
      refreshing={refreshing}
      onRefresh={reload}
      footer={() =>
        notice?.status === 'ACTIVE' ? (
          <DangerButton
            label={t('staffNotice.withdraw')}
            question={t('staffNotice.withdrawQuestion')}
            explanation={t('staffNotice.withdrawExplain')}
            confirmLabel={t('staffNotice.withdrawConfirm')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => void withdraw()}
            loading={busy}
            disabled={busy}
            testID="notice-withdraw"
          />
        ) : null
      }
    >
      {() => {
        if (state.status === 'failed' && !notice)
          return <LoadFailed error={state.error} onRetry={reload} testID="notice-error" />;
        if (!notice) return <SkeletonList rows={5} testID="notice-loading" />;
        const recipients = readerOrder(notice.recipients ?? []);
        const counts = readerCounts(recipients);
        const shown = recipients.filter((r) => readerMatches(r, filter));
        const chips: readonly Choice<ReaderFilter>[] = [
          { value: 'ALL', label: t('staffNotice.chipAll', { count: counts.ALL }) },
          { value: 'NOT_YET', label: t('staffNotice.chipNotYet', { count: counts.NOT_YET }) },
          { value: 'READ', label: t('staffNotice.chipRead', { count: counts.READ }) },
        ];
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="notice-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="notice-done" /> : null}
            <Card testID="notice-card">
              <View style={{ gap: tokens.space.sm }}>
                {notice.important || notice.status === 'WITHDRAWN' ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
                    {notice.important ? (
                      <Chip
                        label={t('staffNotices.important')}
                        tone="warning"
                        testID="notice-important"
                      />
                    ) : null}
                    {notice.status === 'WITHDRAWN' ? (
                      <Chip
                        label={t('staffNotices.withdrawn')}
                        tone="neutral"
                        testID="notice-withdrawn"
                      />
                    ) : null}
                  </View>
                ) : null}
                <AppText variant="heading" testID="notice-title">
                  {notice.title}
                </AppText>
                <AppText testID="notice-body">{notice.body}</AppText>
                <AppText variant="secondary" color="textSecondary" testID="notice-sent">
                  {sentLine(notice)}
                </AppText>
                <AppText variant="secondary" color="textSecondary" testID="notice-audience">
                  {dotJoin(
                    audienceLine(notice),
                    t('staffNotices.read', { read: notice.readCount, of: notice.recipientCount }),
                  )}
                </AppText>
                {notice.status === 'WITHDRAWN' && notice.withdrawnAt ? (
                  <AppText variant="secondary" color="textSecondary" testID="notice-withdrawn-at">
                    {t('staffNotice.withdrawnAt', {
                      when: dateTimeText(notice.withdrawnAt, { year: true }),
                    })}
                  </AppText>
                ) : null}
              </View>
            </Card>
            {recipients.length > 0 ? (
              <>
                <AppText variant="heading">{t('staffNotice.readers')}</AppText>
                <ChoiceChips
                  choices={chips}
                  value={filter}
                  onChange={setFilter}
                  label={t('staffNotice.readers')}
                  layout="fill"
                  testID="notice-filter"
                />
                {shown.length === 0 ? (
                  <AppText color="textSecondary" testID="notice-readers-none">
                    {filter === 'READ'
                      ? t('staffNotice.nobodyRead')
                      : t('staffNotice.everyoneRead')}
                  </AppText>
                ) : (
                  <ListCard testID="notice-readers">
                    {shown.map((r, i) => (
                      <ListRow
                        key={r.employeeId}
                        label={r.name ?? r.code ?? t('common.unnamed')}
                        line={dotJoin(r.name ? r.code : null, r.designation) || undefined}
                        trailing={
                          <Chip
                            label={r.read ? t('staffNotice.read') : t('staffNotice.notYet')}
                            tone={r.read ? 'success' : 'neutral'}
                          />
                        }
                        last={i === shown.length - 1}
                        testID={`notice-reader-${r.employeeId}`}
                      />
                    ))}
                  </ListCard>
                )}
              </>
            ) : null}
          </View>
        );
      }}
    </StaffScreen>
  );
}
