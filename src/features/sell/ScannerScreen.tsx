/**
 * The camera as a barcode scanner for the open bill. It stays open so a cashier can scan item after
 * item: each read is searched (`surface: scan-sell`), one exact match goes into the bill with a
 * light buzz and an "Added …" line; several matches offer "Choose" (back to Sell with the barcode
 * in the search box); none says so. The same barcode is ignored for a moment after a read, so one
 * item held in front of the camera is not added twice.
 */
import { useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { useBill, useServices } from '../../app/services';
import { AppText, Notice, PrimaryButton, Screen, SecondaryButton } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { pickDirectAddMatch } from './directAdd';

/** The barcode kinds a shop's products carry (retail EAN/UPC and the codes shops print). */
export const BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
];

/** The same barcode read again within this time is the same item still in view. */
export const SAME_CODE_PAUSE_MS = 2500;

export type ScanOutcome =
  | { kind: 'added'; name: string }
  | { kind: 'several'; code: string; count: number }
  | { kind: 'none'; code: string }
  | { kind: 'failed'; title: string };

/**
 * Whether a read should be handled: not while one is in flight, and not the same code again within
 * {@link SAME_CODE_PAUSE_MS}. Pure, for tests.
 */
export function shouldHandleScan(
  code: string,
  now: number,
  last: { code: string; at: number } | null,
  busy: boolean,
): boolean {
  if (busy || code.trim() === '') return false;
  return !(last && last.code === code && now - last.at < SAME_CODE_PAUSE_MS);
}

export function ScannerScreen() {
  const navigation = useNavigation<RootNavigation>();
  const [permission, requestPermission] = useCameraPermissions();
  const { tokens } = useTheme();
  const [torch, setTorch] = useState(false);

  const back = () => navigation.goBack();

  if (!permission) {
    return <Screen title={t('scan.title')} onBack={back} testID="scanner" />;
  }

  if (!permission.granted) {
    return (
      <Screen title={t('scan.title')} onBack={back} backTestID="scanner-back" testID="scanner">
        <View style={{ gap: tokens.space.md }}>
          <Notice
            tone="info"
            icon="camera"
            title={t('scan.permission')}
            testID="scanner-permission"
          />
          {permission.canAskAgain ? (
            <PrimaryButton
              label={t('scan.allowCamera')}
              onPress={() => void requestPermission()}
              testID="scanner-allow"
            />
          ) : (
            <SecondaryButton
              label={t('scan.openSettings')}
              icon="external"
              onPress={() => void Linking.openSettings()}
              testID="scanner-settings"
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      title={t('scan.title')}
      onBack={back}
      backTestID="scanner-back"
      action={{
        icon: 'flashlight',
        label: torch ? t('scan.torchOff') : t('scan.torchOn'),
        onPress: () => setTorch((on) => !on),
        testID: 'scanner-torch',
      }}
      testID="scanner"
      footer={<PrimaryButton label={t('scan.done')} onPress={back} testID="scanner-done" />}
    >
      <ScannerBody torch={torch} />
    </Screen>
  );
}

function ScannerBody({ torch }: { torch: boolean }) {
  const { client } = useServices();
  const { bill } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const busy = useRef(false);
  const last = useRef<{ code: string; at: number } | null>(null);

  async function handle(code: string) {
    const now = Date.now();
    if (!shouldHandleScan(code, now, last.current, busy.current)) return;
    busy.current = true;
    last.current = { code, at: now };
    try {
      const answer = await client.search(code, 'scan-sell');
      const items = answer.data ?? [];
      const match = pickDirectAddMatch(code, items, answer.page?.totalItems);
      if (match) {
        await bill.add(match);
        void itemAdded();
        setOutcome({ kind: 'added', name: match.name ?? t('common.unnamed') });
      } else if (items.length > 0) {
        void actionRefused();
        setOutcome({ kind: 'several', code, count: answer.page?.totalItems ?? items.length });
      } else {
        void actionRefused();
        setOutcome({ kind: 'none', code });
      }
    } catch (error) {
      void actionRefused();
      setOutcome({ kind: 'failed', title: errorText(error).title });
    } finally {
      busy.current = false;
    }
  }

  return (
    <View style={{ flex: 1, gap: tokens.space.md }}>
      <View
        style={{
          flex: 1,
          borderRadius: tokens.radius.card,
          overflow: 'hidden',
          backgroundColor: tokens.color.bgMuted,
        }}
      >
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
          onBarcodeScanned={({ data }) => void handle(data)}
          testID="scanner-camera"
        />
      </View>
      <AppText color="textSecondary" align="center">
        {t('scan.hint')}
      </AppText>
      {outcome ? (
        <OutcomeNotice
          outcome={outcome}
          onChoose={(code) =>
            navigation.navigate('Main', {
              screen: 'Sell',
              params: { query: code, nonce: Date.now() },
            })
          }
        />
      ) : null}
    </View>
  );
}

function OutcomeNotice({
  outcome,
  onChoose,
}: {
  outcome: ScanOutcome;
  onChoose: (code: string) => void;
}) {
  switch (outcome.kind) {
    case 'added':
      return (
        <Notice
          tone="success"
          title={t('scan.added', { name: outcome.name })}
          testID="scanner-added"
        />
      );
    case 'several':
      return (
        <Notice
          tone="warning"
          title={t('scan.several', { count: outcome.count })}
          action={{ label: t('scan.choose'), onPress: () => onChoose(outcome.code) }}
          testID="scanner-several"
        />
      );
    case 'none':
      return (
        <Notice
          tone="warning"
          title={t('scan.none', { code: outcome.code })}
          testID="scanner-none"
        />
      );
    case 'failed':
      return <Notice tone="danger" title={outcome.title} testID="scanner-failed" />;
  }
}
