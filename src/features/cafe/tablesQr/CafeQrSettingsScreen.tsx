/**
 * QR ordering settings (the web's `QrSettingsPanel.tsx`): guests can order from their phone or
 * not, when they pay (after eating / before cooking), whether more than one guest can order at a
 * table, and the shop's UPI on the guest's phone (a UPI id and a scanner picture).
 *
 * Saving is the owner's on the server (403 for anyone else), so only the owner gets the form; other
 * staff read the same choices and are told why they cannot change them. The web saves each change
 * as it is made; on a phone the form has one Save (one request for the whole document, which is
 * what the PUT replaces) and asks before leaving with changes not saved. The two checks the server
 * makes that a phone can make first are in `qrSettings.ts`; a refusal is shown word for word.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';

import type { CafeQrSettings } from '../../../api/cafeTableContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  ConfirmSheet,
  FormField,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
  TextButton,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { pickScannerPicture } from './expoScannerPicture';
import {
  draftOf,
  guestsLine,
  hasScanner,
  inputOf,
  sameSettings,
  settingsProblems,
  timingLine,
  type QrDraft,
} from './qrSettings';
import { SwitchRow } from './SwitchRow';
import { useOwner } from './useOwner';
import type { CafePaymentTiming } from '../../../api/cafeTableContracts';

const SCANNER_SIDE = 120;

/** What `beforeRemove` hands over, enough to let the leave go through later. */
interface LeaveEvent {
  preventDefault(): void;
  data: { action: Parameters<RootNavigation['dispatch']>[0] };
}

export function CafeQrSettingsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const owner = useOwner();
  const { tokens } = useTheme();
  const { state, reload } = useLoad<CafeQrSettings>(() => client.cafeQrSettings(), [client]);
  const [saved, setSaved] = useState<QrDraft | null>(null);
  const [draft, setDraft] = useState<QrDraft | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [said, setSaid] = useState(false);
  const [leave, setLeave] = useState<{ action: LeaveEvent['data']['action'] | null } | null>(null);

  useEffect(() => {
    if (state.data && !draft) {
      const first = draftOf(state.data);
      setSaved(first);
      setDraft(first);
    }
  }, [state.data, draft]);

  const dirty = owner === true && saved != null && draft != null && !sameSettings(saved, draft);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const leaving = useRef(false);
  // The phone's own back button and gesture ask too.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event: LeaveEvent) => {
        if (!dirtyRef.current || leaving.current) return;
        event.preventDefault();
        setLeave({ action: event.data.action });
      }),
    [navigation],
  );

  function change(patch: Partial<QrDraft>) {
    setSaid(false);
    setFailure(null);
    setDraft((d) => (d ? { ...d, ...patch } : d));
  }

  const problems = draft && tried ? settingsProblems(draft) : {};

  async function save() {
    if (!draft || saving || uploading) return;
    setTried(true);
    const found = settingsProblems(draft);
    if (found.upiId || found.upi) return;
    setSaving(true);
    setFailure(null);
    setSaid(false);
    try {
      const next = draftOf(await client.saveCafeQrSettings(inputOf(draft)));
      setSaved(next);
      setDraft(next);
      setTried(false);
      setSaid(true);
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  async function pickScanner() {
    if (uploading || saving) return;
    setFailure(null);
    setSaid(false);
    try {
      const picked = await pickScannerPicture();
      if (picked.kind !== 'picked') return;
      setUploading(true);
      const { photoKey } = await client.uploadScannerPicture(picked.file);
      change({ upiQrPhotoKey: photoKey, upiQrImageUrl: null });
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setUploading(false);
    }
  }

  function back() {
    if (dirty) setLeave({ action: null });
    else navigation.goBack();
  }

  function leaveNow() {
    const action = leave?.action;
    leaving.current = true;
    setLeave(null);
    if (action) navigation.dispatch(action);
    else navigation.goBack();
  }

  const scanner = draft?.upiQrPhotoKey ? client.scannerPicture(draft.upiQrPhotoKey) : null;
  const scannerView = draft ? (
    <View style={{ gap: tokens.space.sm }}>
      <AppText variant="secondary" color="textSecondary">
        {t('cafeQr.scanner')}
      </AppText>
      {scanner ? (
        <Image
          source={{ uri: scanner.url, headers: scanner.headers }}
          accessibilityLabel={t('cafeQr.scannerAlt')}
          resizeMode="contain"
          style={{
            width: SCANNER_SIDE,
            height: SCANNER_SIDE,
            borderRadius: tokens.radius.md,
            borderWidth: 1,
            borderColor: tokens.color.borderDefault,
            backgroundColor: tokens.color.bgSurface,
          }}
          testID="qr-settings-scanner-image"
        />
      ) : (
        <AppText testID="qr-settings-scanner-none">
          {draft.upiQrImageUrl ? t('cafeQr.scannerLink') : t('cafeQr.scannerNone')}
        </AppText>
      )}
      {saved && draft.upiQrPhotoKey && draft.upiQrPhotoKey !== saved.upiQrPhotoKey ? (
        <AppText variant="secondary" color="textSecondary" testID="qr-settings-scanner-new">
          {t('cafeQr.scannerNew')}
        </AppText>
      ) : null}
    </View>
  ) : null;

  return (
    <Screen
      title={t('cafeQr.title')}
      scroll
      onBack={back}
      backTestID="qr-settings-back"
      testID="qr-settings"
      footer={
        owner === true && draft ? (
          <PrimaryButton
            label={t('cafeQr.save')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
            testID="qr-settings-save"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? (
          <Notice
            tone="danger"
            title={errorText(failure).title}
            line={errorText(failure).line}
            testID="qr-settings-error"
          />
        ) : null}
        {said ? (
          <Notice tone="success" title={t('cafeQr.saved')} testID="qr-settings-said" />
        ) : null}
        {state.status === 'failed' && !draft ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="qr-settings-load-error"
          />
        ) : !draft || owner == null ? (
          <SkeletonList rows={4} testID="qr-settings-loading" />
        ) : owner ? (
          <>
            <Card flush>
              <SwitchRow
                label={t('cafeQr.enabled')}
                value={draft.enabled}
                onChange={(enabled) => change({ enabled })}
                last
                testID="qr-settings-enabled"
              />
            </Card>
            <Card>
              <View style={{ gap: tokens.space.sm }}>
                <AppText>{t('cafeQr.when')}</AppText>
                <ChoiceChips<CafePaymentTiming>
                  label={t('cafeQr.when')}
                  layout="fill"
                  value={draft.paymentTiming}
                  onChange={(paymentTiming) => change({ paymentTiming })}
                  choices={[
                    { value: 'PAY_LAST', label: t('cafeQr.afterEating') },
                    { value: 'PAY_FIRST', label: t('cafeQr.beforeCooking') },
                  ]}
                  testID="qr-settings-timing"
                />
                <AppText variant="secondary" color="textSecondary" testID="qr-settings-timing-line">
                  {timingLine(draft.paymentTiming)}
                </AppText>
              </View>
            </Card>
            <Card flush>
              <SwitchRow
                label={t('cafeQr.multiple')}
                line={guestsLine(draft.multipleCustomersPerTable)}
                value={draft.multipleCustomersPerTable}
                onChange={(multipleCustomersPerTable) => change({ multipleCustomersPerTable })}
                last
                testID="qr-settings-multiple"
              />
            </Card>
            <Card flush>
              <SwitchRow
                label={t('cafeQr.showUpi')}
                value={draft.showUpi}
                onChange={(showUpi) => change({ showUpi })}
                last={!draft.showUpi}
                testID="qr-settings-show-upi"
              />
              {draft.showUpi ? (
                <View style={{ padding: tokens.space.md, gap: tokens.space.sm }}>
                  <FormField
                    label={t('cafeQr.upiId')}
                    value={draft.upiId}
                    onChangeText={(upiId) => change({ upiId })}
                    placeholder={t('cafeQr.upiIdPlaceholder')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    maxLength={130}
                    error={problems.upiId}
                    testID="qr-settings-upi-id"
                  />
                  {scannerView}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
                    <SecondaryButton
                      label={hasScanner(draft) ? t('cafeQr.change') : t('cafeQr.upload')}
                      icon="photos"
                      onPress={() => void pickScanner()}
                      loading={uploading}
                      disabled={uploading}
                      testID="qr-settings-scanner-pick"
                    />
                    {hasScanner(draft) ? (
                      <TextButton
                        label={t('cafeQr.remove')}
                        onPress={() => change({ upiQrPhotoKey: null, upiQrImageUrl: null })}
                        disabled={uploading}
                        testID="qr-settings-scanner-remove"
                      />
                    ) : null}
                  </View>
                  {problems.upi ? (
                    <AppText
                      variant="secondary"
                      color="danger"
                      accessibilityLiveRegion="polite"
                      testID="qr-settings-upi-problem"
                    >
                      {problems.upi}
                    </AppText>
                  ) : null}
                </View>
              ) : null}
            </Card>
            <AppText variant="secondary" color="textSecondary">
              {t('cafeQr.footNote')}
            </AppText>
          </>
        ) : (
          <>
            <Notice tone="info" title={t('cafeQr.ownerOnly')} testID="qr-settings-read-only" />
            <Card flush>
              <SwitchRow
                label={t('cafeQr.enabled')}
                value={draft.enabled}
                testID="qr-settings-enabled"
              />
              <ListRow
                label={t('cafeQr.when')}
                line={`${
                  draft.paymentTiming === 'PAY_FIRST'
                    ? t('cafeQr.beforeCooking')
                    : t('cafeQr.afterEating')
                }. ${timingLine(draft.paymentTiming)}`}
                testID="qr-settings-timing"
              />
              <SwitchRow
                label={t('cafeQr.multiple')}
                line={guestsLine(draft.multipleCustomersPerTable)}
                value={draft.multipleCustomersPerTable}
                testID="qr-settings-multiple"
              />
              <SwitchRow
                label={t('cafeQr.showUpi')}
                line={draft.showUpi && draft.upiId ? draft.upiId : undefined}
                value={draft.showUpi}
                last={!(draft.showUpi && hasScanner(draft))}
                testID="qr-settings-show-upi"
              />
              {draft.showUpi && hasScanner(draft) ? (
                <View style={{ padding: tokens.space.md }}>{scannerView}</View>
              ) : null}
            </Card>
            <AppText variant="secondary" color="textSecondary">
              {t('cafeQr.footNote')}
            </AppText>
          </>
        )}
      </View>
      <ConfirmSheet
        visible={leave != null}
        question={t('cafeQr.leaveQuestion')}
        explanation={t('cafeQr.leaveExplain')}
        confirmLabel={t('cafeQr.leave')}
        cancelLabel={t('cafeQr.stay')}
        onConfirm={leaveNow}
        onCancel={() => setLeave(null)}
        testID="qr-settings-leave"
      />
    </Screen>
  );
}
