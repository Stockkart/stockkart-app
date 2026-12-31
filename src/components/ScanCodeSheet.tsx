/**
 * The camera in a sheet that reads one barcode and hands it back (a product's barcode while adding
 * stock, a code to look up). Closes itself on the first read.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { PrimaryButton } from './PrimaryButton';
import { TextButton } from './TextButton';

export interface ScanCodeSheetProps {
  visible: boolean;
  title: string;
  onCode: (code: string) => void;
  onCancel: () => void;
  testID?: string;
}

export function ScanCodeSheet({ visible, title, onCode, onCancel, testID }: ScanCodeSheetProps) {
  const { tokens } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);
  useEffect(() => {
    if (visible) done.current = false;
  }, [visible]);

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
    >
      <AppText
        variant="heading"
        accessibilityRole="header"
        style={{ marginBottom: tokens.space.sm }}
      >
        {title}
      </AppText>
      {permission?.granted ? (
        <View
          style={{
            height: 280,
            borderRadius: tokens.radius.card,
            overflow: 'hidden',
            backgroundColor: tokens.color.bgMuted,
          }}
        >
          {visible ? (
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'],
              }}
              onBarcodeScanned={({ data }) => {
                if (done.current || !data) return;
                done.current = true;
                onCode(data);
              }}
            />
          ) : null}
        </View>
      ) : (
        <View style={{ gap: tokens.space.sm }}>
          <AppText color="textSecondary">{t('scan.permission')}</AppText>
          <PrimaryButton
            label={t('scan.allowCamera')}
            onPress={() => void requestPermission()}
            testID={testID ? `${testID}-allow` : undefined}
          />
        </View>
      )}
      <TextButton
        label={t('common.cancel')}
        onPress={onCancel}
        style={{ marginTop: tokens.space.sm }}
        testID={testID ? `${testID}-cancel` : undefined}
      />
    </BottomSheet>
  );
}
