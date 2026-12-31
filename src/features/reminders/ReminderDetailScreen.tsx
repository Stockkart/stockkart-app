/**
 * One reminder (`GET /reminders/{id}/details`, drawn at once from the list row): the product it is
 * about, when it is due, the end, the note, with "Mark done" and "Remind me again" (1, 3 or 7 days,
 * or a day on the calendar, at the reminder's own time). Remind me again sends the new time with
 * status PENDING: the server's snooze marks a reminder SNOOZED, and only PENDING ones ring. Edit and
 * Delete are in the More sheet.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { ReminderRow } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  type Choice,
  ChoiceChips,
  ConfirmSheet,
  DateSheet,
  MORE_ACTIONS_ICON,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
} from '../../components';
import { InfoRows } from '../contacts/InfoRows';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  isOpen,
  noteIsTitle,
  localDay,
  remindAgainAt,
  reminderDue,
  reminderTitle,
  remindOnDay,
  statusLabel,
  whenText,
} from './reminderView';

type Again = '1' | '3' | '7' | 'pick';

const AGAIN: readonly Choice<Again>[] = [
  { value: '1', label: t('reminders.againTomorrow') },
  { value: '3', label: t('reminders.againDays', { days: 3 }) },
  { value: '7', label: t('reminders.againDays', { days: 7 }) },
  { value: 'pick', label: t('reminders.againPick'), icon: 'calendar' },
];

export function ReminderDetailScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'ReminderDetail'>>();
  const { tokens } = useTheme();
  const first = route.params.reminder;
  const loaded = useLoad(() => client.reminder(first.id), [client, first.id]);
  const [written, setWritten] = useState<ReminderRow | null>(null);
  // Back from Edit: the server's copy again.
  useFocusReload(() => {
    setWritten(null);
    loaded.reload();
  });
  const row: ReminderRow = written ?? loaded.state.data ?? first;
  const [busy, setBusy] = useState<'done' | 'again' | 'delete' | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [told, setTold] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const open = isOpen(row.status);
  const due = reminderDue(row.reminderAt);
  const failureText = failure ? errorText(failure) : null;
  const today = localDay(new Date());

  async function write(
    kind: 'done' | 'again',
    reminderAt: string,
    status: 'PENDING' | 'COMPLETED',
  ) {
    if (busy) return;
    setBusy(kind);
    setFailure(null);
    setTold(null);
    try {
      const answer = await client.updateReminder(row.id, { reminderAt, status });
      if (kind === 'done') {
        navigation.goBack();
        return;
      }
      setWritten({ ...row, reminderAt: answer?.reminderAt ?? reminderAt, status });
      setTold(t('reminders.againSet', { when: whenText(answer?.reminderAt ?? reminderAt) }));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    setConfirmDelete(false);
    setBusy('delete');
    setFailure(null);
    try {
      await client.deleteReminder(row.id);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setBusy(null);
    }
  }

  function again(choice: Again) {
    if (choice === 'pick') {
      setPickOpen(true);
      return;
    }
    void write('again', remindAgainAt(row.reminderAt, Number(choice)), 'PENDING');
  }

  const product = row.inventory;

  return (
    <Screen
      title={t('reminders.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="reminder-back"
      action={{
        icon: MORE_ACTIONS_ICON,
        label: t('reminders.moreActions'),
        onPress: () => setMoreOpen(true),
        testID: 'reminder-more',
      }}
      scroll
      testID="reminder"
      footer={
        open ? (
          <PrimaryButton
            label={t('reminders.markDone')}
            icon="check"
            onPress={() => void write('done', row.reminderAt, 'COMPLETED')}
            loading={busy === 'done'}
            testID="reminder-done"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="reminder-error"
          />
        ) : null}
        {told ? <Notice tone="success" title={told} testID="reminder-told" /> : null}
        <Card testID="reminder-card">
          <AppText variant="heading">{reminderTitle(row)}</AppText>
          <AppText
            color={open && due.tone === 'danger' ? 'danger' : 'textSecondary'}
            testID="reminder-due"
          >
            {open ? due.text : statusLabel(row.status)}
          </AppText>
        </Card>
        <InfoRows
          rows={[
            { label: t('reminders.when'), value: whenText(row.reminderAt) },
            { label: t('reminders.ends'), value: row.endDate ? whenText(row.endDate) : null },
            { label: t('reminders.status'), value: statusLabel(row.status) },
            { label: t('reminders.notes'), value: noteIsTitle(row) ? null : row.notes },
            { label: t('product.company'), value: product?.companyName },
            { label: t('product.batch'), value: product?.batchNo },
            { label: t('product.location'), value: product?.location },
          ]}
          testID="reminder-info"
        />
        <AppText variant="heading" accessibilityRole="header">
          {t('reminders.again')}
        </AppText>
        <ChoiceChips
          choices={AGAIN}
          value={null}
          onChange={again}
          label={t('reminders.again')}
          testID="reminder-again"
        />
        <AppText variant="secondary" color="textSecondary">
          {t('reminders.ringsOnComputer')}
        </AppText>
      </View>
      <OptionSheet
        visible={moreOpen}
        title={t('reminders.moreActions')}
        options={[
          { value: 'edit', label: t('reminders.edit') },
          { value: 'delete', label: t('reminders.delete') },
        ]}
        value={null}
        onPick={(value) => {
          setMoreOpen(false);
          if (value === 'edit') navigation.navigate('ReminderForm', { reminder: row });
          else setConfirmDelete(true);
        }}
        onCancel={() => setMoreOpen(false)}
        testID="reminder-more-sheet"
      />
      <ConfirmSheet
        visible={confirmDelete}
        question={t('reminders.deleteQuestion')}
        confirmLabel={t('reminders.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
        testID="reminder-delete"
      />
      <DateSheet
        visible={pickOpen}
        title={t('reminders.againPickTitle')}
        value=""
        min={today}
        today={today}
        onDone={(day) => {
          setPickOpen(false);
          void write('again', remindOnDay(row.reminderAt, day), 'PENDING');
        }}
        onCancel={() => setPickOpen(false)}
        testID="reminder-pick"
      />
    </Screen>
  );
}
