/**
 * Attendance app of one person (the web's pairing card): whether a phone is paired (which phone,
 * since when, its last punch). Main action "Pair a phone" shows a QR code and the 8 characters
 * for 15 minutes with the time left; while it shows, the pairing is read again every 10 seconds
 * so the screen turns to "Paired" by itself. With a phone already paired the button asks first
 * ("Replace the old phone?"); the old phone stays paired until the new one finishes. "Unpair
 * phone" asks first too. Also here: "Don't watch location while checked in" for field or delivery
 * staff (the web keeps it on the employee form), saved the moment it is changed.
 */
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { PairingCode } from '../../../api/staffPeopleCalls';
import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  ConfirmSheet,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  QrCode,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed } from '../staffKit';
import {
  countdown,
  groupedCode,
  newlyPaired,
  PAIRED_POLL_MS,
  pairedLine,
  pendingUntil,
  secondsLeft,
} from './pairing';
import { PersonTopic, usePerson } from './personKit';

type Watch = 'WATCH' | 'EXEMPT';

/** The current time, ticking once a second while `active`. */
function useClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function StaffPersonPhoneScreen() {
  const { client } = useServices();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonPhone'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const pairing = useLoad(() => client.pairingState(id), [client, id]);
  const [code, setCode] = useState<PairingCode | null>(null);
  const pairedAtBefore = useRef<string | null>(null);
  const [asking, setAsking] = useState<'replace' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const inFlight = useRef(false);
  const now = useClock(code != null);
  const state = pairing.state.data ?? null;
  const paired = state?.state === 'PAIRED';
  const left = code ? secondsLeft(code.expiresAt, now) : 0;
  const expired = code != null && left === 0;
  const reloadPairing = pairing.reload;

  // While a code is valid, look again so the screen says Paired as soon as the phone has paired.
  useEffect(() => {
    if (!code || expired) return undefined;
    const timer = setInterval(reloadPairing, PAIRED_POLL_MS);
    return () => clearInterval(timer);
  }, [code, expired, reloadPairing]);
  useEffect(() => {
    if (code && newlyPaired(state, pairedAtBefore.current)) {
      setCode(null);
      setDone(t('staffPersonPhone.pairedNow'));
    }
  }, [code, state]);

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setAsking(null);
    setBusy(true);
    setFailure(null);
    setDone(null);
    try {
      await work();
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const makeCode = () =>
    run(async () => {
      pairedAtBefore.current = state?.pairedAt ?? null;
      setCode(await client.createPairingCode(id));
    });
  const unpair = () =>
    run(async () => {
      await client.unpairPhone(id);
      setCode(null);
      setDone(t('staffPersonPhone.unpaired'));
      reloadPairing();
    });

  const watch: readonly Choice<Watch>[] = [
    { value: 'WATCH', label: t('staffPersonPhone.watch') },
    { value: 'EXEMPT', label: t('staffPersonPhone.exempt') },
  ];

  return (
    <PersonTopic
      title={t('staffPersonPhone.title')}
      testID="person-phone"
      person={person}
      allowed={(gate) => gate.can('ADD_EDIT_EMPLOYEES')}
      footer={(e) =>
        e.status === 'ACTIVE' && state ? (
          <PrimaryButton
            label={code && !expired ? t('staffPersonPhone.newCode') : t('staffPersonPhone.pair')}
            onPress={() => (paired && !code ? setAsking('replace') : void makeCode())}
            loading={busy}
            disabled={busy}
            testID="person-phone-pair"
          />
        ) : null
      }
    >
      {(e) => {
        const pending = code ? null : pendingUntil(state, now);
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="person-phone-error" />
            {done ? <Notice tone="success" title={done} testID="person-phone-done" /> : null}
            {pairing.state.status === 'failed' && !state ? (
              <LoadFailed
                error={pairing.state.error}
                onRetry={reloadPairing}
                testID="person-phone-load-error"
              />
            ) : null}
            {state ? (
              <Card testID="person-phone-state">
                <AppText variant="heading">
                  {paired ? t('staffPersonPhone.paired') : t('staffPersonPhone.notPaired')}
                </AppText>
                <AppText color="textSecondary">
                  {paired ? pairedLine(state, now) : t('staffPersonPhone.about')}
                </AppText>
              </Card>
            ) : null}
            {e.status === 'EXITED' ? (
              <Notice
                tone="info"
                title={t('staffPersonPhone.leftNoPair')}
                testID="person-phone-left"
              />
            ) : null}
            {pending ? (
              <AppText color="textSecondary" testID="person-phone-pending">
                {t('staffPersonPhone.pending', { time: pending })}
              </AppText>
            ) : null}
            {code && !expired ? (
              <Card testID="person-phone-code-card">
                <View style={{ alignItems: 'center', gap: tokens.space.sm }}>
                  <AppText style={{ textAlign: 'center' }}>{t('staffPersonPhone.scan')}</AppText>
                  <QrCode
                    value={code.qrPayload}
                    accessibilityLabel={t('staffPersonPhone.qrLabel')}
                    testID="person-phone-qr"
                  />
                  <AppText color="textSecondary">{t('staffPersonPhone.orType')}</AppText>
                  <AppText variant="title" selectable testID="person-phone-code">
                    {groupedCode(code.code)}
                  </AppText>
                  <AppText color="textSecondary" testID="person-phone-left-time">
                    {t('staffPersonPhone.expiresIn', { time: countdown(left) })}
                  </AppText>
                  {paired ? (
                    <AppText color="textSecondary" style={{ textAlign: 'center' }}>
                      {t('staffPersonPhone.oldStays')}
                    </AppText>
                  ) : null}
                </View>
              </Card>
            ) : null}
            {expired ? (
              <Notice
                tone="warning"
                title={t('staffPersonPhone.expired')}
                testID="person-phone-expired"
              />
            ) : null}
            {paired && e.status === 'ACTIVE' ? (
              <ListCard>
                <ListRow
                  icon="unlink"
                  tone="danger"
                  label={t('staffPersonPhone.unpair')}
                  onPress={() => void unpair()}
                  confirm={{
                    question: t('staffPersonPhone.unpairQuestion'),
                    explanation: t('staffPersonPhone.unpairNote', {
                      phone: state?.phoneModel || t('staffPersonPhone.thePhone'),
                    }),
                    confirmLabel: t('staffPersonPhone.unpairConfirm'),
                    cancelLabel: t('staffPersonPhone.keepPaired'),
                  }}
                  disabled={busy}
                  last
                  testID="person-phone-unpair"
                />
              </ListCard>
            ) : null}
            {e.status === 'ACTIVE' ? (
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="heading">{t('staffPersonPhone.location')}</AppText>
                <ChoiceChips
                  choices={watch}
                  value={e.awayAlertsExempt ? 'EXEMPT' : 'WATCH'}
                  onChange={(v) => {
                    if (person.saving || (v === 'EXEMPT') === e.awayAlertsExempt) return;
                    void person.save({ awayAlertsExempt: v === 'EXEMPT' }).then((saved) => {
                      if (saved) person.reload();
                    });
                  }}
                  layout="fill"
                  label={t('staffPersonPhone.location')}
                  testID="person-phone-watch"
                />
                <AppText color="textSecondary">{t('staffPersonPhone.locationNote')}</AppText>
              </View>
            ) : null}
            <ConfirmSheet
              visible={asking === 'replace'}
              question={t('staffPersonPhone.replaceQuestion')}
              explanation={t('staffPersonPhone.replaceNote', {
                phone: state?.phoneModel || t('staffPersonPhone.aPhone'),
              })}
              confirmLabel={t('staffPersonPhone.replace')}
              cancelLabel={t('staffPersonPhone.keepOld')}
              onConfirm={() => void makeCode()}
              onCancel={() => setAsking(null)}
              testID="person-phone-replace"
            />
          </View>
        );
      }}
    </PersonTopic>
  );
}
