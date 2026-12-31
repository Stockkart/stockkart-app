/**
 * Tables (the web's Tables & QR, cut to what a phone needs): every table with "Taking orders" on or
 * off (one tap, `PATCH /cafe/tables/{id}`), rename, and "Add table". Any staff member may do these.
 * QR codes and their printing, guest-ordering settings, new QR codes and deleting a table are the
 * owner's rare jobs and stay on the computer. Needs Dine In in the plan (same rule as the web).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import type { CafeTable } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import {
  BottomSheet,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { webLink } from '../featureMap';
import { DINE_IN_FEATURE, featureOn } from './tablesView';

/** Server limit (`CafeTableService`): 40 letters. */
export const TABLE_NAME_MAX = 40;

type Editing = { kind: 'add' } | { kind: 'rename'; table: CafeTable };

/** Extra touch room around the taking-orders switch, so the pill is a full-size target. */
const SWITCH_SLOP = 10;

export function CafeTablesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(async () => {
    const entitlements = await client.planEntitlements().catch(() => null);
    if (!featureOn(entitlements, DINE_IN_FEATURE)) return null;
    return client.cafeTables();
  }, [client]);
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const tables = state.data;

  async function act(id: string, work: () => Promise<unknown>) {
    if (saving) return;
    setSaving(id);
    setFailure(null);
    try {
      await work();
      reload();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(null);
    }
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
            label={t('cafe.addTable')}
            onPress={() => setEditing({ kind: 'add' })}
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
        {state.status === 'failed' && state.data === null ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            line={errorText(state.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="cafe-tables-load-error"
          />
        ) : state.status === 'loading' ? (
          <SkeletonList rows={4} testID="cafe-tables-loading" />
        ) : tables == null ? (
          <Notice
            tone="info"
            title={t('cafe.dineInNotInPlan')}
            line={t('common.planInMyPlan')}
            testID="cafe-tables-plan"
          />
        ) : tables.length === 0 ? (
          <EmptyState sentence={t('cafe.noTables')} testID="cafe-tables-empty" />
        ) : (
          <ListCard>
            {tables.map((table, i) => (
              <ListRow
                key={table.id}
                icon="table"
                label={table.name}
                line={t('cafe.tapToRename')}
                onPress={() => setEditing({ kind: 'rename', table })}
                last={i === tables.length - 1}
                trailing={
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: table.active, busy: saving === table.id }}
                    accessibilityLabel={t('cafe.switchTable', {
                      name: table.name,
                      state: table.active ? t('cafe.takingOrders') : t('cafe.notTaking'),
                    })}
                    disabled={saving != null}
                    onPress={() =>
                      void act(table.id, () =>
                        client.updateCafeTable(table.id, { active: !table.active }),
                      )
                    }
                    hitSlop={SWITCH_SLOP}
                    style={({ pressed }) => ({
                      opacity: saving === table.id ? 0.5 : pressed ? 0.85 : 1,
                    })}
                    testID={`cafe-table-${table.id}-switch`}
                  >
                    <Chip
                      label={table.active ? t('cafe.takingOrders') : t('cafe.notTaking')}
                      tone={table.active ? 'success' : 'neutral'}
                      icon={table.active ? 'check' : 'close'}
                    />
                  </Pressable>
                }
                trailingBelow
                testID={`cafe-table-${table.id}`}
              />
            ))}
          </ListCard>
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
      </ScrollView>
      {editing ? (
        <TableNameSheet
          editing={editing}
          onSave={(name) => {
            const target = editing;
            setEditing(null);
            void act(target.kind === 'add' ? 'add' : target.table.id, () =>
              target.kind === 'add'
                ? client.createCafeTable({ name })
                : client.updateCafeTable(target.table.id, { name }),
            );
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  );
}

function TableNameSheet({
  editing,
  onSave,
  onClose,
}: {
  editing: Editing;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const [name, setName] = useState(editing.kind === 'rename' ? editing.table.name : '');
  const [problem, setProblem] = useState<string | undefined>();
  const clean = name.trim().replace(/\s+/g, ' ');
  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID="table-name"
      title={editing.kind === 'add' ? t('cafe.addTable') : t('cafe.renameTable')}
    >
      <View style={{ gap: tokens.space.md }}>
        <FormField
          label={t('cafe.tableName')}
          value={name}
          onChangeText={(v) => {
            setProblem(undefined);
            setName(v);
          }}
          maxLength={TABLE_NAME_MAX}
          autoFocus
          helper={t('cafe.tableNameHelper')}
          error={problem}
          testID="table-name-input"
        />
        <PrimaryButton
          label={t('cafe.save')}
          onPress={() => (clean === '' ? setProblem(t('cafe.tableNameNeeded')) : onSave(clean))}
          testID="table-name-save"
        />
      </View>
    </BottomSheet>
  );
}
