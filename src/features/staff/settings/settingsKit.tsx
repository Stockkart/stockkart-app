/**
 * Pieces the HR settings screens share: the settings document with its save (the revision last
 * read goes back with every save; when someone else saved first the document is read again and
 * the screen says so), the frame of a small settings form (read-only notice, the server's refusal
 * word for word, one Save button pinned at the bottom) and a switch row.
 */
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Pressable, View, type ScrollView } from 'react-native';

import { isServerRefusal } from '../../../api/transport';
import type { HrSettingsDoc } from '../../../api/staffSettingsCalls';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  Card,
  Icon,
  MIN_TOUCH,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';
import type { SettingsPatch } from './settingsRules';

export interface SettingsDoc {
  /** The document as last read or saved; null while the first read runs. */
  doc: HrSettingsDoc | null;
  loadError: unknown;
  reload(): void;
  refreshing: boolean;
  /** This login may change HR settings (MANAGE_SETTINGS). */
  canEdit: boolean;
  saving: boolean;
  /** The last save's refusal, for the screen to show word for word. */
  failure: unknown;
  /** Someone else saved first: the document was read again. */
  stale: boolean;
  /** Saves `patch` with the revision last read. Resolves to the saved document, or null. */
  save(patch: SettingsPatch): Promise<HrSettingsDoc | null>;
}

export function useSettingsDoc(): SettingsDoc {
  const { client } = useServices();
  const shop = useShop();
  const access = useStaffGate();
  const canEdit = access.status === 'ready' && access.gate.can('MANAGE_SETTINGS');
  const load = useLoad(() => client.hrSettingsDoc(), [client, shop.shopId]);
  const [doc, setDoc] = useState<HrSettingsDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [stale, setStale] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (load.state.status === 'ready') setDoc(load.state.data);
  }, [load.state]);

  const save = useCallback(
    async (patch: SettingsPatch) => {
      if (!doc || busy.current) return null;
      busy.current = true;
      setSaving(true);
      setFailure(null);
      setStale(false);
      try {
        const saved = await client.saveHrSettings({ ...patch, revision: doc.revision });
        setDoc(saved);
        return saved;
      } catch (error) {
        setFailure(error);
        if (isServerRefusal(error) && error.status === 409) {
          // A stale revision, a shift in use and a locked salary month all answer 409: read
          // again, and only a changed revision means someone else saved first.
          try {
            const fresh = await client.hrSettingsDoc();
            if (fresh.revision !== doc.revision) {
              setDoc(fresh);
              setStale(true);
            }
          } catch {
            // The refusal is on screen; the next save will be refused the same way.
          }
        }
        return null;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [client, doc],
  );

  return {
    doc,
    loadError: load.state.status === 'failed' ? load.state.error : null,
    reload: load.reload,
    refreshing: load.refreshing,
    canEdit,
    saving,
    failure,
    stale,
    save,
  };
}

/** Saves and, when the server took it, goes back to the screen before. */
export function useSaveAndBack(settings: SettingsDoc): (patch: SettingsPatch) => void {
  const navigation = useNavigation<RootNavigation>();
  return (patch) => {
    void settings.save(patch).then((saved) => {
      if (saved) navigation.goBack();
    });
  };
}

/**
 * One settings topic as a small form: skeleton while the document loads, a line for a login that
 * may only look, the refusal of the last save, and Save pinned at the bottom (never dead: the
 * screen's `onSave` shows what is missing under each field).
 */
export function SettingsForm({
  title,
  testID,
  settings,
  saveLabel,
  onSave,
  scrollRef,
  onBack,
  ready = true,
  children,
}: {
  title: string;
  testID: string;
  settings: SettingsDoc;
  saveLabel: string;
  onSave: () => void;
  /** The screen's own copy of the values is filled: the Save button is drawn only then. */
  ready?: boolean;
  scrollRef?: Ref<ScrollView>;
  onBack?: () => void;
  children: (doc: HrSettingsDoc, canEdit: boolean) => ReactNode;
}) {
  const { tokens } = useTheme();
  const { doc, canEdit } = settings;
  return (
    <StaffScreen
      title={title}
      area="settings"
      testID={testID}
      scrollRef={scrollRef}
      onBack={onBack}
      footer={() =>
        canEdit && doc && ready ? (
          <PrimaryButton
            label={saveLabel}
            onPress={onSave}
            loading={settings.saving}
            disabled={settings.saving}
            testID={`${testID}-save`}
          />
        ) : null
      }
    >
      {() =>
        settings.loadError && !doc ? (
          <LoadFailed
            error={settings.loadError}
            onRetry={settings.reload}
            testID={`${testID}-load-error`}
          />
        ) : !doc ? (
          <SkeletonList rows={4} testID={`${testID}-loading`} />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            {!canEdit ? (
              <Notice
                tone="info"
                title={t('staffSettings.readOnly')}
                testID={`${testID}-read-only`}
              />
            ) : null}
            <ActionFailed error={settings.failure} testID={`${testID}-error`} />
            {settings.stale ? (
              <Notice tone="info" title={t('staffSettings.stale')} testID={`${testID}-stale`} />
            ) : null}
            {children(doc, canEdit)}
          </View>
        )
      }
    </StaffScreen>
  );
}

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 28;
const KNOB = 22;
const LOCK_ICON = 16;

/**
 * A switch with its label and a helper sentence: the whole row is the control. `last` drops the
 * hairline under the row (rows sit together in a {@link SwitchCard}).
 */
export function SwitchRow({
  label,
  line,
  value,
  onChange,
  disabled = false,
  locked = false,
  last = false,
  testID,
}: {
  label: string;
  line?: string | null;
  value: boolean;
  onChange: (value: boolean) => void;
  /** Cannot be changed now: the row dims. */
  disabled?: boolean;
  /** Held where it is by something else (the line says by what): not dimmed, so "on" reads as on. */
  locked?: boolean;
  last?: boolean;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: disabled || locked }}
      accessibilityLabel={label}
      disabled={disabled || locked}
      onPress={() => onChange(!value)}
      style={{
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.md,
        paddingVertical: tokens.space.sm,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
        opacity: disabled && !locked ? 0.55 : 1,
      }}
      testID={testID}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs }}>
          {locked ? <Icon name="lock" size={LOCK_ICON} color="textSecondary" /> : null}
          <AppText style={{ flexShrink: 1 }}>{label}</AppText>
        </View>
        {line ? (
          <AppText variant="secondary" color="textSecondary">
            {line}
          </AppText>
        ) : null}
      </View>
      <View
        style={{
          width: TRACK_WIDTH,
          height: TRACK_HEIGHT,
          borderRadius: tokens.radius.pill,
          padding: (TRACK_HEIGHT - KNOB) / 2,
          alignItems: value ? 'flex-end' : 'flex-start',
          backgroundColor: value ? tokens.color.brand : tokens.color.borderStrong,
        }}
        testID={testID ? `${testID}-track` : undefined}
      >
        <View
          style={{
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            backgroundColor: tokens.color.bgElevated,
          }}
        />
      </View>
    </Pressable>
  );
}

/** Switch rows in one card. */
export function SwitchCard({ children, testID }: { children: ReactNode; testID?: string }) {
  const { tokens } = useTheme();
  return (
    <Card style={{ paddingVertical: tokens.space.xs }} testID={testID}>
      {children}
    </Card>
  );
}

/** A helper sentence under a heading or a control (the desktop's hint texts). */
export function Hint({ children }: { children: string }) {
  return (
    <AppText variant="secondary" color="textSecondary">
      {children}
    </AppText>
  );
}

/** Chips of which any number may be on (the days of a week), in a wrapping row. */
export function ToggleChips<T extends string>({
  choices,
  values,
  onToggle,
  label,
  disabled = false,
  testID,
}: {
  choices: ReadonlyArray<{ value: T; label: string; accessibilityLabel?: string }>;
  values: readonly T[];
  onToggle: (value: T) => void;
  /** TalkBack name of the group. */
  label: string;
  disabled?: boolean;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <View
      accessibilityLabel={label}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
      testID={testID}
    >
      {choices.map((choice) => {
        const on = values.includes(choice.value);
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={choice.accessibilityLabel ?? choice.label}
            disabled={disabled}
            onPress={() => onToggle(choice.value)}
            style={({ pressed }) => ({
              minHeight: MIN_TOUCH,
              minWidth: MIN_TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: tokens.space.md,
              borderRadius: tokens.radius.pill,
              borderWidth: 1,
              borderColor: on ? tokens.color.brand : tokens.color.borderStrong,
              backgroundColor: on ? tokens.color.brand : tokens.color.bgElevated,
              opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
            })}
            testID={`${testID}-${choice.value}`}
          >
            <AppText color={on ? 'textInverse' : 'textPrimary'}>{choice.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A problem that belongs to a group rather than to one box (the form scrolls to `anchorRef`). */
export function ProblemText({
  message,
  anchorRef,
  testID,
}: {
  message: string | undefined;
  anchorRef?: Ref<View>;
  testID?: string;
}) {
  return (
    <View ref={anchorRef}>
      {message ? (
        <AppText variant="secondary" color="danger" testID={testID}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}
