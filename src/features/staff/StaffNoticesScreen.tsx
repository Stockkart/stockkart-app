/**
 * Notices (the web's Notices page): what was sent to the team's Stockkart Team app, newest first,
 * with "3 of 5 read" from the server. "New notice" opens its own screen: title (80), text (1000),
 * Important, and who gets it (everyone with the Team app, or chosen people). Send is one request
 * per tap: the server has no key for it, and a second request would send the notice twice.
 * Withdrawing a notice and its per-person read list stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import type { NoticeAudience } from '../../api/contracts';
import { isNotReachable } from '../../api/transport';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  EmptyState,
  FormField,
  Icon,
  MIN_TOUCH,
  Notice,
  PickerField,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { ActionFailed, ComputerRows, LoadFailed, StaffScreen } from './staffKit';

export const TITLE_MAX = 80;
export const BODY_MAX = 1000;

export function StaffNoticesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.notices(), [client, shop.shopId]);
  useFocusReload(reload);
  const notices = state.data?.items ?? [];

  return (
    <StaffScreen
      title={t('staffNotices.title')}
      area="notices"
      testID="notices"
      refreshing={refreshing}
      onRefresh={reload}
      footer={() => (
        <PrimaryButton
          label={t('staffNotices.new')}
          onPress={() => navigation.navigate('StaffNewNotice')}
          testID="notices-new"
        />
      )}
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="notices-error" />
          ) : !state.data ? (
            <SkeletonList rows={4} testID="notices-loading" />
          ) : notices.length === 0 ? (
            <EmptyState sentence={t('staffNotices.none')} testID="notices-none" />
          ) : (
            notices.map((n) => (
              <Card key={n.id} testID={`notice-${n.id}`}>
                <AppText variant="heading">
                  {n.important ? t('staffNotices.importantTitle', { title: n.title }) : n.title}
                </AppText>
                <AppText color="textSecondary">
                  {n.body.length > 90 ? `${n.body.slice(0, 90)}…` : n.body}
                </AppText>
                <AppText variant="secondary" color="textSecondary">
                  {[
                    n.audience === 'EVERYONE'
                      ? t('staffNotices.everyone', { count: n.recipientCount })
                      : t('staffNotices.chosen', { count: n.recipientCount }),
                    t('staffNotices.read', { read: n.readCount, of: n.recipientCount }),
                    shortDate(n.createdAt),
                    n.status === 'WITHDRAWN' ? t('staffNotices.withdrawn') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </Card>
            ))
          )}
          <ComputerRows
            rows={[{ label: 'staffNotices.computerRest', path: '/dashboard/hr/notices' }]}
            testID="notices-computer"
          />
        </View>
      )}
    </StaffScreen>
  );
}

export function StaffNewNoticeScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.noticeRecipients(), [client, shop.shopId]);
  const people = useMemo(() => state.data ?? [], [state.data]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [important, setImportant] = useState<'NO' | 'YES'>('NO');
  const [audience, setAudience] = useState<NoticeAudience>('EVERYONE');
  const [chosen, setChosen] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [unsure, setUnsure] = useState(false);
  const shownPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? people.filter((p) => `${p.name ?? ''} ${p.code ?? ''}`.toLowerCase().includes(q))
      : people;
  }, [people, query]);
  const ready =
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    (audience === 'EVERYONE' || chosen.length > 0);

  async function send() {
    if (sending || !ready) return;
    setSending(true);
    setFailure(null);
    setUnsure(false);
    try {
      await client.sendNotice({
        title: title.trim(),
        body: body.trim(),
        important: important === 'YES',
        audience,
        ...(audience === 'CHOSEN' ? { employeeIds: chosen } : {}),
      });
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      // No answer: it may have gone. Look at the list before sending again.
      setUnsure(isNotReachable(error));
      setSending(false);
    }
  }

  const audiences: readonly Choice<NoticeAudience>[] = [
    { value: 'EVERYONE', label: t('staffNotices.toEveryone') },
    { value: 'CHOSEN', label: t('staffNotices.toChosen') },
  ];
  const importance: readonly Choice<'NO' | 'YES'>[] = [
    { value: 'NO', label: t('staffNotices.normal') },
    { value: 'YES', label: t('staffNotices.important') },
  ];

  return (
    <StaffScreen
      title={t('staffNotices.new')}
      area="notices"
      testID="new-notice"
      footer={() => (
        <PrimaryButton
          label={t('staffNotices.send')}
          onPress={() => void send()}
          loading={sending}
          disabled={!ready || sending || unsure}
          testID="new-notice-send"
        />
      )}
    >
      {() =>
        state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="new-notice-error" />
        ) : !state.data ? (
          <SkeletonList rows={4} testID="new-notice-loading" />
        ) : people.length === 0 ? (
          <Notice tone="info" title={t('staffNotices.nobodyHasApp')} testID="new-notice-nobody" />
        ) : (
          <View style={{ gap: tokens.space.xs }}>
            {unsure ? (
              <Notice
                tone="warning"
                title={t('staff.unsure')}
                action={{ label: t('staff.checkList'), onPress: () => navigation.goBack() }}
                testID="new-notice-unsure"
              />
            ) : (
              <ActionFailed error={failure} testID="new-notice-send-error" />
            )}
            <FormField
              label={t('staffNotices.titleField')}
              value={title}
              onChangeText={setTitle}
              maxLength={TITLE_MAX}
              helper={t('staff.charsLeft', { left: TITLE_MAX - title.length })}
              testID="new-notice-title"
            />
            <FormField
              label={t('staffNotices.body')}
              value={body}
              onChangeText={setBody}
              maxLength={BODY_MAX}
              multiline
              helper={t('staff.charsLeft', { left: BODY_MAX - body.length })}
              testID="new-notice-body"
            />
            <ChoiceChips
              choices={importance}
              value={important}
              onChange={setImportant}
              label={t('staffNotices.important')}
              testID="new-notice-important"
            />
            <AppText variant="secondary" color="textSecondary">
              {t('staffNotices.who')}
            </AppText>
            <ChoiceChips
              choices={audiences}
              value={audience}
              onChange={setAudience}
              label={t('staffNotices.who')}
              testID="new-notice-audience"
            />
            {audience === 'CHOSEN' ? (
              <PickerField
                label={t('staffNotices.people')}
                value={
                  chosen.length > 0 ? t('staffNotices.chosenCount', { count: chosen.length }) : ''
                }
                placeholder={t('staffNotices.choosePeople')}
                onPress={() => setChoosing(true)}
                testID="new-notice-people"
              />
            ) : (
              <AppText color="textSecondary">
                {t('staffNotices.everyoneLine', { count: people.length })}
              </AppText>
            )}
            <BottomSheet
              visible={choosing}
              closeLabel={t('common.done')}
              onClose={() => setChoosing(false)}
              testID="new-notice-choose"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading" accessibilityRole="header">
                  {t('staffNotices.choosePeople')}
                </AppText>
                <SearchField
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t('common.search')}
                  label={t('common.search')}
                  clearLabel={t('common.clear')}
                  testID="new-notice-choose-search"
                />
                <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
                  {shownPeople.map((p) => {
                    const on = chosen.includes(p.employeeId);
                    return (
                      <Pressable
                        key={p.employeeId}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={p.name ?? p.code ?? ''}
                        onPress={() =>
                          setChosen((c) =>
                            on ? c.filter((x) => x !== p.employeeId) : [...c, p.employeeId],
                          )
                        }
                        style={{
                          minHeight: MIN_TOUCH,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: tokens.space.sm,
                          borderBottomWidth: 1,
                          borderBottomColor: tokens.color.borderDefault,
                        }}
                        testID={`new-notice-person-${p.employeeId}`}
                      >
                        <View style={{ flex: 1 }}>
                          <AppText>{p.name ?? p.code ?? t('common.unnamed')}</AppText>
                          {p.designation ? (
                            <AppText variant="secondary" color="textSecondary">
                              {p.designation}
                            </AppText>
                          ) : null}
                        </View>
                        {on ? <Icon name="check" size={20} color="brand" /> : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <SecondaryButton
                  label={t('common.done')}
                  onPress={() => setChoosing(false)}
                  testID="new-notice-choose-done"
                />
              </View>
            </BottomSheet>
          </View>
        )
      }
    </StaffScreen>
  );
}
