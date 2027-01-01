/**
 * Attendance app settings (the desktop's Attendance card): check-in with the Stockkart Team app on
 * or off, the location check with its radius and what happens outside it, and away alerts. The
 * shop's own location is taken on the computer ("Use my current location", standing in the shop):
 * this app has no location permission, and the desktop offers no typed coordinates either, so the
 * location check can be switched on here only once the location is set. A second screen shows the
 * words every worker agrees to when a phone is paired, read from the server.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  Notice,
  SkeletonList,
  useFormErrors,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { webLink } from '../../featureMap';
import { ComputerRows, LoadFailed, StaffScreen } from '../staffKit';
import {
  awayBlocked,
  captureDraftOf,
  capturePatch,
  captureProblems,
  hasShopLocation,
  locationOn,
  MAX_AWAY_MINUTES,
  MIN_AWAY_MINUTES,
  MIN_RADIUS_METRES,
  type CaptureDraft,
} from './settingsRules';
import {
  Hint,
  SettingsForm,
  SwitchCard,
  SwitchRow,
  useSaveAndBack,
  useSettingsDoc,
} from './settingsKit';

export function StaffCaptureScreen() {
  const navigation = useNavigation<RootNavigation>();
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<'radius' | 'awayMinutes'>();
  const { tokens } = useTheme();
  const [draft, setDraft] = useState<CaptureDraft | null>(null);
  const { doc } = settings;

  useEffect(() => {
    if (doc) setDraft(captureDraftOf(doc));
  }, [doc]);

  const set =
    <K extends keyof CaptureDraft>(key: K) =>
    (value: CaptureDraft[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));

  function save() {
    if (!doc || !draft) return;
    if (!form.show(captureProblems(draft, hasShopLocation(doc.attendanceCapture)))) return;
    saveAndBack(capturePatch(draft, doc));
  }

  // A first save would also store the starting working rules, so those are saved first.
  const needsRules = doc !== null && !doc.saved;

  return (
    <SettingsForm
      title={t('staffCapture.title')}
      testID="capture"
      settings={needsRules ? { ...settings, canEdit: false } : settings}
      saveLabel={t('staffCapture.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(stored, canEdit) => {
        if (!draft) return null;
        const hasShop = hasShopLocation(stored.attendanceCapture);
        const inside = locationOn(draft);
        const blocked = awayBlocked(draft, hasShop);
        const awayOn = draft.away && blocked === null;
        const paired = stored.pairedEmployeeCount ?? 0;
        return (
          <>
            {needsRules && settings.canEdit ? (
              <Notice
                tone="info"
                title={t('staffCapture.rulesFirst')}
                action={{
                  label: t('staffHours.title'),
                  onPress: () => navigation.navigate('StaffShopHours'),
                }}
                testID="capture-rules-first"
              />
            ) : null}
            <Hint>{t('staffCapture.lead')}</Hint>
            <SwitchCard>
              <SwitchRow
                label={t('staffCapture.app')}
                line={t('staffCapture.appHint')}
                value={draft.app}
                onChange={(app) =>
                  // Turning the app off also clears the location check.
                  setDraft((d) => (d ? { ...d, app, locationCheck: app && d.locationCheck } : d))
                }
                disabled={!canEdit}
                last
                testID="capture-app"
              />
            </SwitchCard>
            {draft.app && !inside ? (
              <Notice tone="warning" title={t('staffCapture.anywhere')} testID="capture-anywhere" />
            ) : null}
            <ListCard>
              <ListRow
                icon="smartphone"
                label={
                  paired > 0 ? tn('staffCapture.paired', paired) : t('staffCapture.nonePaired')
                }
                line={t('staffCapture.pairHint')}
                testID="capture-paired"
              />
              <ListRow
                icon="shield"
                label={t('staffPrivacy.title')}
                line={t('staffPrivacy.rowLine')}
                onPress={() => navigation.navigate('StaffAppPrivacy')}
                last
                testID="capture-privacy"
              />
            </ListCard>

            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffCapture.location')}</AppText>
              <SwitchCard>
                <SwitchRow
                  label={t('staffCapture.locationCheck')}
                  line={
                    !hasShop
                      ? t('staffCapture.shopNotSet')
                      : !draft.app
                      ? t('staffCapture.locationNeedsApp')
                      : t('staffCapture.shopSet')
                  }
                  value={inside}
                  onChange={set('locationCheck')}
                  disabled={!canEdit || !draft.app || (!hasShop && !inside)}
                  last
                  testID="capture-location"
                />
              </SwitchCard>
              {inside ? (
                <>
                  <FormField
                    label={t('staffCapture.radius')}
                    value={draft.radius}
                    onChangeText={form.changing('radius', set('radius'))}
                    numeric="whole"
                    suffix={t('staffCapture.metres')}
                    helper={t('staffCapture.radiusHint', { min: MIN_RADIUS_METRES })}
                    maxLength={4}
                    editable={canEdit}
                    {...form.field('radius')}
                    testID="capture-radius"
                  />
                  <AppText>{t('staffCapture.outside')}</AppText>
                  {canEdit ? (
                    <ChoiceChips
                      choices={[
                        { value: 'BLOCK', label: t('staffCapture.block') },
                        { value: 'FLAG', label: t('staffCapture.flag') },
                      ]}
                      value={draft.outside}
                      onChange={set('outside')}
                      label={t('staffCapture.outside')}
                      layout="fill"
                      testID="capture-outside"
                    />
                  ) : (
                    <AppText color="textSecondary">
                      {draft.outside === 'FLAG' ? t('staffCapture.flag') : t('staffCapture.block')}
                    </AppText>
                  )}
                  <Hint>{t('staffCapture.fakeHint')}</Hint>
                </>
              ) : null}
              {settings.canEdit ? (
                <ComputerRows
                  rows={[
                    { label: 'staffCapture.computerLocation', path: '/dashboard/hr/settings' },
                  ]}
                  testID="capture-computer"
                />
              ) : null}
            </View>

            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffCapture.away')}</AppText>
              <SwitchCard>
                <SwitchRow
                  label={t('staffCapture.awayAlerts')}
                  line={blocked ?? t('staffCapture.awayHint')}
                  value={awayOn}
                  onChange={set('away')}
                  disabled={!canEdit || blocked !== null}
                  last={!awayOn}
                  testID="capture-away"
                />
                {awayOn ? (
                  <>
                    <SwitchRow
                      label={t('staffCapture.notifyApprovers')}
                      value={draft.notifyApprovers}
                      onChange={set('notifyApprovers')}
                      disabled={!canEdit}
                      testID="capture-away-approvers"
                    />
                    <SwitchRow
                      label={t('staffCapture.notifyWorker')}
                      value={draft.notifyWorker}
                      onChange={set('notifyWorker')}
                      disabled={!canEdit}
                      testID="capture-away-worker"
                    />
                    <SwitchRow
                      label={t('staffCapture.workHoursOnly')}
                      value={draft.workHoursOnly}
                      onChange={set('workHoursOnly')}
                      disabled={!canEdit}
                      last
                      testID="capture-away-hours"
                    />
                  </>
                ) : null}
              </SwitchCard>
              {awayOn ? (
                <>
                  <FormField
                    label={t('staffCapture.awayAfter')}
                    value={draft.awayMinutes}
                    onChangeText={form.changing('awayMinutes', set('awayMinutes'))}
                    numeric="whole"
                    suffix={t('staffHours.min')}
                    helper={t('staffCapture.awayAfterHint', {
                      min: MIN_AWAY_MINUTES,
                      max: MAX_AWAY_MINUTES,
                    })}
                    maxLength={3}
                    editable={canEdit}
                    {...form.field('awayMinutes')}
                    testID="capture-away-minutes"
                  />
                  <Hint>{t('staffCapture.awayFoot')}</Hint>
                </>
              ) : null}
            </View>
          </>
        );
      }}
    </SettingsForm>
  );
}

function PlainList({ title, items, testID }: { title: string; items: string[]; testID: string }) {
  const { tokens } = useTheme();
  if (items.length === 0) return null;
  return (
    <Card testID={testID}>
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading">{title}</AppText>
        {items.map((item) => (
          <View key={item} style={{ flexDirection: 'row', gap: tokens.space.sm }}>
            <AppText color="textSecondary">{t('staffPrivacy.bullet')}</AppText>
            <AppText style={{ flex: 1 }}>{item}</AppText>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function StaffAppPrivacyScreen() {
  const { client, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const consent = useLoad(() => client.attendanceAppConsent(), [client]);
  const data = consent.state.data;
  return (
    <StaffScreen
      title={t('staffPrivacy.title')}
      area="settings"
      testID="app-privacy"
      refreshing={consent.refreshing}
      onRefresh={consent.reload}
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          <Hint>{t('staffPrivacy.lead')}</Hint>
          {consent.state.status === 'failed' ? (
            <LoadFailed
              error={consent.state.error}
              onRetry={consent.reload}
              testID="app-privacy-error"
            />
          ) : !data ? (
            <SkeletonList rows={4} testID="app-privacy-loading" />
          ) : (
            <>
              <PlainList
                title={t('staffPrivacy.recorded')}
                items={data.recorded}
                testID="app-privacy-recorded"
              />
              <PlainList
                title={t('staffPrivacy.never')}
                items={data.neverRecorded}
                testID="app-privacy-never"
              />
              <PlainList
                title={t('staffPrivacy.visibility')}
                items={data.visibility}
                testID="app-privacy-visibility"
              />
              <Hint>{t('staffPrivacy.version', { version: data.version })}</Hint>
            </>
          )}
          <ListCard>
            <ListRow
              icon="external"
              label={t('staffPrivacy.policy')}
              line={t('staffPrivacy.policyLine')}
              onPress={() => openUrl(webLink(webUrl, { path: '/privacy/team-app' }))}
              last
              testID="app-privacy-policy"
            />
          </ListCard>
          <ComputerRows
            rows={[
              { label: 'staffPrivacy.fullNote', path: '/dashboard/hr/attendance-app-privacy' },
            ]}
            testID="app-privacy-computer"
          />
        </View>
      )}
    </StaffScreen>
  );
}
