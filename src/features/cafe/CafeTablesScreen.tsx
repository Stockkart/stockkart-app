/**
 * Tables & QR (the web's `CafeTablesPage.tsx`, laid out for a phone): QR ordering as one row that
 * opens its settings, then every table with "Taking phone orders" on or off (one tap,
 * `PATCH /cafe/tables/{id}`) and its colour; a table opens its own screen (QR link, edit, new QR
 * code, delete). "Add tables" makes one table or many in one go ("T13 to T20").
 *
 * Any staff member may list, add, rename and switch a table (the server's rule); the owner's jobs
 * are on the table's screen and in the settings. Printing the QR codes stays on the computer: the
 * server draws no QR image or PDF. Needs Dine In in the plan (same rule as the web).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView } from 'react-native';

import type { CafeTable } from '../../api/cafeContracts';
import type { CafeQrSettings } from '../../api/cafeTableContracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Chip,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { webLink } from '../featureMap';
import { AddTablesSheet, type AddProgress } from './tablesQr/AddTablesSheet';
import { qrSummary } from './tablesQr/qrSettings';
import { colorName } from './tablesQr/tableColors';
import { DINE_IN_FEATURE, featureOn } from './tablesView';

/** Extra touch room around the taking-orders switch, so the pill is a full-size target. */
const SWITCH_SLOP = 10;

interface Loaded {
  tables: CafeTable[];
  /** Null when the settings could not be read: the row still opens them. */
  settings: CafeQrSettings | null;
}

export function CafeTablesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad<Loaded | null>(async () => {
    const entitlements = await client.planEntitlements().catch(() => null);
    if (!featureOn(entitlements, DINE_IN_FEATURE)) return null;
    const [tables, settings] = await Promise.all([
      client.cafeTables(),
      client.cafeQrSettings().catch(() => null),
    ]);
    return { tables, settings };
  }, [client]);
  // A table renamed or deleted on its own screen, settings saved: fresh on coming back.
  useFocusReload(reload);
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const tables = state.data?.tables;
  const settings = state.data?.settings ?? null;

  async function switchTable(table: CafeTable) {
    if (saving) return;
    setSaving(table.id);
    setFailure(null);
    setSaid(null);
    try {
      await client.updateCafeTable(table.id, { active: !table.active });
      reload();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(null);
    }
  }

  /** One after another, in order, so the numbers stay in order; stops at the first refusal. */
  async function addTables(
    names: string[],
    progress: (p: AddProgress) => void,
  ): Promise<string | null> {
    setFailure(null);
    setSaid(null);
    let made = 0;
    for (const name of names) {
      try {
        await client.createCafeTable({ name });
        made += 1;
        progress({ done: made, count: names.length });
      } catch (error) {
        void actionRefused();
        if (made > 0) reload();
        const reason = t('cafeTbl.refusedAt', { name, reason: errorText(error).title });
        return made > 0 ? `${t('cafeTbl.addedSome', { count: made })} ${reason}` : reason;
      }
    }
    setSaid(
      made === 1
        ? t('cafeTbl.addedOne', { name: names[0] ?? '' })
        : t('cafeTbl.addedMany', { count: made }),
    );
    reload();
    return null;
  }

  return (
    <Screen
      title={t('cafe.tablesTitle')}
      onBack={() => navigation.goBack()}
      backTestID="cafe-tables-back"
      testID="cafe-tables"
      footer={
        tables ? (
          <PrimaryButton
            label={t('cafeTbl.addTables')}
            onPress={() => setAdding(true)}
            testID="cafe-tables-add"
          />
        ) : undefined
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
      >
        {failure ? (
          <Notice tone="danger" title={errorText(failure).title} testID="cafe-tables-error" />
        ) : null}
        {said ? <Notice tone="success" title={said} testID="cafe-tables-said" /> : null}
        {state.status === 'failed' && state.data === null ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="cafe-tables-load-error"
          />
        ) : state.status === 'loading' && state.data === null ? (
          <SkeletonList rows={4} testID="cafe-tables-loading" />
        ) : tables == null ? (
          <Notice
            tone="info"
            title={t('cafe.dineInNotInPlan')}
            line={t('common.planInMyPlan')}
            testID="cafe-tables-plan"
          />
        ) : (
          <>
            <ListCard>
              <ListRow
                icon="settings"
                label={t('cafeQr.title')}
                line={settings ? qrSummary(settings) : undefined}
                onPress={() => navigation.navigate('CafeQrSettings')}
                last
                testID="cafe-tables-settings"
              />
            </ListCard>
            {tables.length === 0 ? (
              <EmptyState sentence={t('cafe.noTables')} testID="cafe-tables-empty" />
            ) : (
              <>
                <AppText variant="heading" testID="cafe-tables-count">
                  {t('cafeTbl.count', { count: tables.length })}
                </AppText>
                <ListCard>
                  {tables.map((table, i) => {
                    const color = colorName(table.color);
                    return (
                      <ListRow
                        key={table.id}
                        icon="table"
                        label={table.name}
                        line={color ? t('cafeTbl.color', { color }) : undefined}
                        onPress={() => navigation.navigate('CafeTable', { tableId: table.id })}
                        last={i === tables.length - 1}
                        trailing={
                          <Pressable
                            accessibilityRole="switch"
                            accessibilityState={{
                              checked: table.active,
                              busy: saving === table.id,
                            }}
                            accessibilityLabel={t('cafe.switchTable', {
                              name: table.name,
                              state: table.active ? t('cafe.takingOrders') : t('cafe.notTaking'),
                            })}
                            disabled={saving != null}
                            onPress={() => void switchTable(table)}
                            hitSlop={SWITCH_SLOP}
                            style={({ pressed }) => ({
                              opacity: saving === table.id ? 0.5 : pressed ? 0.85 : 1,
                            })}
                            testID={`cafe-table-${table.id}-switch`}
                          >
                            <Chip
                              label={table.active ? t('cafe.takingOrders') : t('cafe.notTaking')}
                              tone={table.active ? 'success' : 'neutral'}
                            />
                          </Pressable>
                        }
                        trailingBelow
                        testID={`cafe-table-${table.id}`}
                      />
                    );
                  })}
                </ListCard>
              </>
            )}
            <ListCard>
              <ListRow
                icon="computer"
                label={t('cafe.qrOnComputer')}
                line={t('cafe.qrOnComputerLine')}
                onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/cafe-tables' }))}
                last
                testID="cafe-tables-computer"
              />
            </ListCard>
          </>
        )}
      </ScrollView>
      {adding && tables ? (
        <AddTablesSheet
          existing={tables.map((table) => table.name)}
          onAdd={addTables}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Screen>
  );
}
