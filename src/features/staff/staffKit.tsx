/**
 * Pieces every Staff screen shares: the login's HR gate (from the shop's `/shops/me/access`,
 * loaded once by `ShopDataProvider`), a pull-to-refresh body, the failure notice, the
 * "note + confirm" sheet a decision or refusal goes through (it keeps the server's refusal on
 * screen word for word), and the "Open on computer" rows for what stays on the web.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  type TopBarAction,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import { staffGate, type StaffArea, type StaffGate } from './staffAccess';

export type GateState =
  | { status: 'loading' }
  | { status: 'failed'; error: unknown; retry: () => void }
  | { status: 'ready'; gate: StaffGate };

export function useStaffGate(): GateState {
  const shopData = useShopData();
  if (shopData.state.status === 'loading') return { status: 'loading' };
  if (shopData.state.status === 'failed')
    return { status: 'failed', error: shopData.state.error, retry: shopData.reload };
  return { status: 'ready', gate: staffGate(shopData.state.data.access) };
}

/** A failed load: the server's sentence (a 402 adds the plan line) and Retry when it can help. */
export function LoadFailed({
  error,
  onRetry,
  testID,
}: {
  error: unknown;
  onRetry?: () => void;
  testID?: string;
}) {
  const text = errorText(error);
  return (
    <Notice
      tone={text.line ? 'warning' : 'danger'}
      title={text.title}
      line={text.line}
      action={
        onRetry && text.retry
          ? { label: t('common.retry'), icon: 'refresh', onPress: onRetry }
          : undefined
      }
      testID={testID}
    />
  );
}

/** A refusal after an action: the server's words, nothing added except the plan line on a 402. */
export function ActionFailed({ error, testID }: { error: unknown; testID?: string }) {
  if (!error) return null;
  const text = errorText(error);
  return <Notice tone="danger" title={text.title} line={text.line} testID={testID} />;
}

/**
 * A Staff screen: the top bar with back, the area's gate (skeleton while access loads; a plain
 * sentence when this login may not open it), then a pull-to-refresh body.
 */
export function StaffScreen({
  title,
  area,
  testID,
  refreshing = false,
  onRefresh,
  footer,
  action,
  scrollRef,
  onBack,
  children,
}: {
  title: string;
  area: StaffArea | null;
  testID: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** The main button, pinned at the bottom (given the gate: it often depends on a permission). */
  footer?: (gate: StaffGate) => ReactNode;
  action?: TopBarAction;
  /** The body's scroll view: a form passes `useFormErrors().scrollRef`. */
  scrollRef?: Ref<ScrollView>;
  /** The back arrow, when it is not "leave the screen" (a guided form goes one step back). */
  onBack?: () => void;
  children: (gate: StaffGate) => ReactNode;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const access = useStaffGate();
  const allowed = access.status === 'ready' && (area === null || access.gate.sees(area));
  return (
    <Screen
      title={title}
      onBack={onBack ?? (() => navigation.goBack())}
      backTestID={`${testID}-back`}
      footer={allowed && footer ? footer(access.gate) : undefined}
      action={allowed ? action : undefined}
      testID={testID}
    >
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.lg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh && allowed ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[tokens.color.brand]}
            />
          ) : undefined
        }
        testID={`${testID}-scroll`}
      >
        {access.status === 'loading' ? (
          <SkeletonList rows={4} testID={`${testID}-access-loading`} />
        ) : access.status === 'failed' ? (
          <LoadFailed
            error={access.error}
            onRetry={access.retry}
            testID={`${testID}-access-error`}
          />
        ) : !allowed ? (
          <Notice
            tone="info"
            title={access.gate.hrOff ? t('staff.hrOff') : t('staff.notAllowed')}
            testID={`${testID}-not-allowed`}
          />
        ) : (
          children(access.gate)
        )}
      </ScrollView>
    </Screen>
  );
}

export interface NoteSheetProps {
  visible: boolean;
  title: string;
  explanation?: string;
  confirmLabel: string;
  /** Show the note field (with this label). */
  noteLabel?: string;
  noteRequired?: boolean;
  maxLength?: number;
  busy: boolean;
  /** The last refusal, shown in the sheet word for word. */
  error: unknown;
  onConfirm: (note: string) => void;
  onCancel: () => void;
  children?: ReactNode;
  testID: string;
}

/** A confirm sheet with an optional note; the refusal stays in the sheet so the user can read it. */
export function NoteSheet({
  visible,
  title,
  explanation,
  confirmLabel,
  noteLabel,
  noteRequired = false,
  maxLength = 200,
  busy,
  error,
  onConfirm,
  onCancel,
  children,
  testID,
}: NoteSheetProps) {
  const { tokens } = useTheme();
  const [note, setNote] = useState('');
  useEffect(() => {
    if (visible) setNote('');
  }, [visible]);
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
      title={title}
    >
      <View style={{ gap: tokens.space.sm }}>
        {explanation ? <AppText color="textSecondary">{explanation}</AppText> : null}
        {children}
        {noteLabel ? (
          <FormField
            label={noteLabel}
            value={note}
            onChangeText={setNote}
            maxLength={maxLength}
            helper={t('staff.charsLeft', { left: maxLength - note.length })}
            testID={`${testID}-note`}
          />
        ) : null}
        <ActionFailed error={error} testID={`${testID}-error`} />
        <PrimaryButton
          label={confirmLabel}
          onPress={() => onConfirm(note.trim())}
          loading={busy}
          disabled={busy || (noteRequired && !note.trim())}
          testID={`${testID}-confirm`}
        />
      </View>
    </BottomSheet>
  );
}

/** "Open on computer" rows: the web page for work the phone leaves to the computer. */
export function ComputerRows({
  rows,
  testID,
}: {
  rows: ReadonlyArray<{ label: StringId; path: string }>;
  testID: string;
}) {
  const { openUrl, webUrl } = useServices();
  return (
    <ListCard testID={testID}>
      {rows.map((row, i) => (
        <ListRow
          key={row.label}
          icon="computer"
          label={t(row.label)}
          line={t('common.openOnComputer')}
          onPress={() => openUrl(webLink(webUrl, row))}
          accessibilityLabel={t('more.openPage', { page: t(row.label) })}
          last={i === rows.length - 1}
          testID={`${testID}-${i}`}
        />
      ))}
    </ListCard>
  );
}
