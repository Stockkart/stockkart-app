/**
 * One table (the web's tile and its ⋯ menu on Tables & QR): the QR card with the order link
 * ("Share link" sends it through the phone's share sheet, "Open link" shows what a guest sees),
 * "Take phone orders" on or off, "Edit name and colour", and the owner's two jobs: "New QR code"
 * (the printed code stops working) and "Delete table". Both ask first, and neither is shown to
 * anyone but the owner (the server answers 403 to others). The server refuses to delete a table
 * that guests hold; its words are shown as they are.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { RefreshControl, ScrollView, Share } from 'react-native';

import type { CafeTable, CafeTableInput } from '../../../api/cafeContracts';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  ConfirmSheet,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  QrCode,
  Screen,
  SecondaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { webLink } from '../../featureMap';
import { EditTableSheet } from './EditTableSheet';
import { SwitchRow } from './SwitchRow';
import { TableQrCard } from './TableQrCard';
import { useOwner } from './useOwner';

type Job = 'switch' | 'edit' | 'qr' | 'delete';

export function CafeTableScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { tableId } = useRoute<RouteProp<RootParams, 'CafeTable'>>().params;
  const { client, openUrl, webUrl } = useServices();
  const shop = useShop();
  const owner = useOwner();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(
    async () => (await client.cafeTables()).find((table) => table.id === tableId) ?? null,
    [client, tableId],
  );
  // The server's answer to the last write is the table as it is now.
  const [fresh, setFresh] = useState<CafeTable | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [editFailure, setEditFailure] = useState<unknown>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [askQr, setAskQr] = useState(false);
  const table = fresh ?? state.data;

  async function run(kind: Job, work: () => Promise<CafeTable | null>, done: string | null) {
    if (job) return false;
    setJob(kind);
    setFailure(null);
    setEditFailure(null);
    setSaid(null);
    try {
      const answer = await work();
      if (answer) setFresh(answer);
      setSaid(done);
      return true;
    } catch (error) {
      void actionRefused();
      if (kind === 'edit') setEditFailure(error);
      else setFailure(error);
      return false;
    } finally {
      setJob(null);
    }
  }

  async function saveEdit(current: CafeTable, input: CafeTableInput) {
    const ok = await run(
      'edit',
      () => client.updateCafeTable(current.id, input),
      t('cafeTbl.saved'),
    );
    if (ok) setEditing(false);
  }

  async function remove(current: CafeTable) {
    const ok = await run(
      'delete',
      async () => {
        await client.deleteCafeTable(current.id);
        return null;
      },
      null,
    );
    if (ok) navigation.goBack();
  }

  const url = table?.orderUrl ?? '';
  return (
    <Screen
      title={t('cafeTbl.tableTitle')}
      onBack={() => navigation.goBack()}
      backTestID="cafe-table-back"
      testID="cafe-table"
      footer={
        table && url ? (
          <PrimaryButton
            label={t('cafeTbl.shareLink')}
            icon="share"
            onPress={() =>
              void Share.share({
                message: t('cafeTbl.shareText', {
                  shop: shop.shopName,
                  table: table.name,
                  url,
                }),
              })
            }
            testID="cafe-table-share"
          />
        ) : undefined
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setFresh(null);
              reload();
            }}
          />
        }
      >
        {failure ? (
          <Notice tone="danger" title={errorText(failure).title} testID="cafe-table-error" />
        ) : null}
        {said ? <Notice tone="success" title={said} testID="cafe-table-said" /> : null}
        {state.status === 'failed' && !table ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="cafe-table-load-error"
          />
        ) : state.status === 'loading' && !table ? (
          <SkeletonList rows={4} testID="cafe-table-loading" />
        ) : !table ? (
          <Notice tone="info" title={t('cafeTbl.gone')} testID="cafe-table-gone" />
        ) : (
          <>
            <TableQrCard
              table={table}
              renderQr={(value, size) => (
                <QrCode
                  value={value}
                  size={size}
                  accessibilityLabel={t('cafeTbl.qrLabel', { table: table.name })}
                  testID="cafe-table-qr"
                />
              )}
            />
            {url ? (
              <SecondaryButton
                label={t('cafeTbl.openLink')}
                icon="external"
                onPress={() => openUrl(url)}
                testID="cafe-table-open"
              />
            ) : null}
            <ListCard>
              <SwitchRow
                label={t('cafeTbl.phoneOrders')}
                value={table.active}
                busy={job === 'switch'}
                onChange={(active) =>
                  void run(
                    'switch',
                    () => client.updateCafeTable(table.id, { active }),
                    active
                      ? t('cafeTbl.taking', { name: table.name })
                      : t('cafeTbl.stopped', { name: table.name }),
                  )
                }
                testID="cafe-table-active"
              />
              <ListRow
                icon="edit"
                label={t('cafeTbl.edit')}
                onPress={() => {
                  setEditFailure(null);
                  setEditing(true);
                }}
                last={owner !== true}
                testID="cafe-table-edit"
              />
              {owner === true ? (
                <>
                  <ListRow
                    icon="refresh"
                    label={t('cafeTbl.newQr')}
                    onPress={() => setAskQr(true)}
                    loading={job === 'qr'}
                    testID="cafe-table-new-qr"
                  />
                  <ListRow
                    tone="danger"
                    icon="trash"
                    label={t('cafeTbl.delete')}
                    onPress={() => void remove(table)}
                    confirm={{
                      question: t('cafeTbl.deleteQuestion'),
                      explanation: t('cafeTbl.deleteExplain', { name: table.name }),
                      confirmLabel: t('cafeTbl.deleteConfirm'),
                      cancelLabel: t('common.cancel'),
                    }}
                    loading={job === 'delete'}
                    last
                    testID="cafe-table-delete"
                  />
                </>
              ) : null}
            </ListCard>
            {owner === false ? (
              <AppText variant="secondary" color="textSecondary" testID="cafe-table-owner-only">
                {t('cafeTbl.ownerOnly')}
              </AppText>
            ) : null}
            <ListCard>
              <ListRow
                icon="computer"
                label={t('cafe.qrOnComputer')}
                line={t('cafe.qrOnComputerLine')}
                onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/cafe-tables' }))}
                last
                testID="cafe-table-computer"
              />
            </ListCard>
            <ConfirmSheet
              visible={askQr}
              question={t('cafeTbl.newQrQuestion')}
              explanation={t('cafeTbl.newQrExplain', { name: table.name })}
              confirmLabel={t('cafeTbl.newQrConfirm')}
              cancelLabel={t('common.cancel')}
              onCancel={() => setAskQr(false)}
              onConfirm={() => {
                setAskQr(false);
                void run(
                  'qr',
                  () => client.regenerateCafeTableQr(table.id),
                  t('cafeTbl.newQrDone'),
                );
              }}
              testID="cafe-table-new-qr-sheet"
            />
            {editing ? (
              <EditTableSheet
                table={table}
                saving={job === 'edit'}
                refusal={editFailure ? errorText(editFailure).title : null}
                onSave={(input) => void saveEdit(table, input)}
                onClose={() => setEditing(false)}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
