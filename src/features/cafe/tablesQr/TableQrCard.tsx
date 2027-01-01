/**
 * A table's QR card: its name, whether it takes phone orders, the QR code and the order link the
 * code carries (`orderUrl`, built by the server).
 *
 * THE QR SEAM. The server has no endpoint that draws a table's QR (no image, no PDF: the web draws
 * it in the browser with `qrcode.react`), and this area may not add a QR dependency. So the code
 * itself is a slot: `renderQr(orderUrl, size)` draws it when the screen passes one, and nothing is
 * drawn (no empty box either) while none is passed. To switch it on, pass
 * `renderQr={(value, size) => <QrCode value={value} size={size} />}` from `CafeTableScreen` (one
 * line there, marked `QR SEAM`), with the kit's QR component once the app has one.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { CafeTable } from '../../../api/cafeContracts';
import { AppText, Card, Chip } from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';

/** The side of the QR on a phone, in dp: large enough to scan from another phone at arm's length. */
export const TABLE_QR_SIZE = 200;

export interface TableQrCardProps {
  table: CafeTable;
  /** Draws the QR of the order link. Absent: the card shows the link only. */
  renderQr?: (orderUrl: string, size: number) => ReactNode;
  testID?: string;
}

export function TableQrCard({ table, renderQr, testID = 'table-qr' }: TableQrCardProps) {
  const { tokens } = useTheme();
  const url = table.orderUrl ?? '';
  const qr = url && renderQr ? renderQr(url, TABLE_QR_SIZE) : null;
  return (
    <Card testID={testID}>
      <View style={{ gap: tokens.space.md }}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: tokens.space.sm,
          }}
        >
          <AppText variant="heading" style={{ flexShrink: 1 }} testID={`${testID}-name`}>
            {table.name}
          </AppText>
          <Chip
            label={table.active ? t('cafe.takingOrders') : t('cafe.notTaking')}
            tone={table.active ? 'success' : 'neutral'}
            icon={table.active ? 'check' : 'close'}
            testID={`${testID}-state`}
          />
        </View>
        {qr ? (
          <View style={{ alignItems: 'center' }} testID={`${testID}-code`}>
            {qr}
          </View>
        ) : null}
        <AppText color="textSecondary">{t('cafeTbl.qrIntro')}</AppText>
        {url ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary">
              {t('cafeTbl.link')}
            </AppText>
            <AppText selectable testID={`${testID}-link`}>
              {url}
            </AppText>
          </View>
        ) : (
          <AppText color="textSecondary" testID={`${testID}-no-link`}>
            {t('cafeTbl.noLink')}
          </AppText>
        )}
      </View>
    </Card>
  );
}
