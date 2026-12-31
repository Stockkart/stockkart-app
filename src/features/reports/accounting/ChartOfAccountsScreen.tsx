/**
 * Chart of accounts (the web's `ChartOfAccountsPage`): every account by type, with a search. A
 * user who may write to the books can add an account, and rename or switch off an account the
 * shop added itself. Built-in accounts can do neither (the server refuses), so the phone does not
 * offer it. The web has no rename; the server allows it for the shop's own accounts.
 *
 * One request per press; the server's refusal ("Account code already exists: 6100") is shown
 * word for word.
 */
import { useNavigation } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { AccountType } from '../../../api/contracts';
import type { AccountFull } from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  ConfirmSheet,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SecondaryButton,
  TextButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { dotJoin } from '../../../lib/text';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ReportProblem, ReportScroll, ReportSkeleton } from '../ReportParts';
import { accountSections, newAccountProblems, TYPE_LABEL, TYPE_ORDER } from './journalDraft';
import { useBooksWrite } from './useBooksWrite';

export function accountLine(account: AccountFull): string {
  return dotJoin(
    account.code,
    account.system ? t('accounts.builtIn') : t('accounts.yourOwn'),
    account.active ? null : t('accounts.off'),
  );
}

export function ChartOfAccountsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const canWrite = useBooksWrite();
  const { state, refreshing, reload } = useLoad(() => client.accounts(), [client, shop.shopId]);
  const accounts = state.data ?? [];
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [type, setType] = useState<AccountType>('EXPENSE');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const inFlight = useRef(false);
  const form = useFormErrors<'code' | 'name' | 'rename'>();
  const opened = accounts.find((a) => a.id === openId) ?? null;
  const sections = accountSections(accounts, search);
  const types: readonly Choice<AccountType>[] = TYPE_ORDER.map((value) => ({
    value,
    label: t(TYPE_LABEL[value]),
  }));

  /** One write at a time; a refusal stays in the open sheet in the server's words. */
  async function write(run: () => Promise<unknown>, done: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await run();
      done();
      reload();
    } catch (error) {
      setProblem(errorText(error).title);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function openAccount(account: AccountFull) {
    setProblem(null);
    form.clearAll();
    setRename(account.name);
    setOpenId(account.id);
  }
  function openAdd() {
    setProblem(null);
    form.clearAll();
    setType('EXPENSE');
    setCode('');
    setName('');
    setAdding(true);
  }
  function saveNew() {
    const problems = newAccountProblems(accounts, code, name);
    if (
      !form.show({
        code:
          problems.code === 'code'
            ? t('accounts.codeMissing')
            : problems.code === 'codeTaken'
            ? t('accounts.codeTaken')
            : undefined,
        name: problems.name ? t('accounts.nameMissing') : undefined,
      })
    ) {
      return;
    }
    void write(
      () => client.createAccount({ code, name, type }),
      () => setAdding(false),
    );
  }
  function saveRename() {
    if (!opened) return;
    if (!form.show({ rename: rename.trim() ? undefined : t('accounts.nameMissing') })) return;
    if (rename.trim() === opened.name) {
      setOpenId(null);
      return;
    }
    void write(
      () => client.updateAccount(opened.id, { name: rename }),
      () => setOpenId(null),
    );
  }
  function setActive(active: boolean) {
    if (!opened) return;
    setConfirmOff(false);
    void write(
      () => client.updateAccount(opened.id, { active }),
      () => setOpenId(null),
    );
  }
  const editable = canWrite && opened != null && !opened.system;

  return (
    <Screen
      title={t('accounts.title')}
      onBack={() => navigation.goBack()}
      backTestID="accounts-back"
      testID="accounts"
      footer={
        canWrite ? (
          <PrimaryButton
            label={t('accounts.add')}
            icon="plus"
            onPress={openAdd}
            testID="accounts-add"
          />
        ) : undefined
      }
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={t('accounts.search')}
          label={t('common.search')}
          clearLabel={t('common.clear')}
          testID="accounts-search"
        />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="accounts-error" />
        ) : state.status === 'loading' && !state.data ? (
          <ReportSkeleton testID="accounts-loading" />
        ) : sections.length === 0 ? (
          <EmptyState sentence={t('accounts.none')} testID="accounts-none" />
        ) : (
          sections.map((section) => (
            <View key={section.type} style={{ gap: tokens.space.sm }}>
              <AppText variant="secondary" color="textSecondary">
                {t(TYPE_LABEL[section.type])}
              </AppText>
              <ListCard testID={`accounts-${section.type}`}>
                {section.accounts.map((account, i) => (
                  <ListRow
                    key={account.id}
                    label={account.name}
                    line={accountLine(account)}
                    onPress={() => openAccount(account)}
                    last={i === section.accounts.length - 1}
                    testID={`accounts-row-${account.code}`}
                  />
                ))}
              </ListCard>
            </View>
          ))
        )}
      </ReportScroll>

      <BottomSheet
        visible={opened !== null && !confirmOff}
        title={opened?.name}
        closeLabel={t('common.done')}
        onClose={() => setOpenId(null)}
        testID="accounts-sheet"
      >
        {opened ? (
          <View style={{ gap: tokens.space.md }}>
            <AppText variant="secondary" color="textSecondary">
              {dotJoin(t(TYPE_LABEL[opened.type]), accountLine(opened))}
            </AppText>
            {problem ? <Notice tone="warning" title={problem} testID="accounts-problem" /> : null}
            {editable ? (
              <>
                <FormField
                  {...form.field('rename')}
                  label={t('accounts.name')}
                  value={rename}
                  onChangeText={form.changing('rename', setRename)}
                  maxLength={120}
                  testID="accounts-rename"
                />
                <PrimaryButton
                  label={t('accounts.saveName')}
                  onPress={saveRename}
                  loading={busy}
                  testID="accounts-rename-save"
                />
                {opened.active ? (
                  <TextButton
                    label={t('accounts.switchOff')}
                    onPress={() => setConfirmOff(true)}
                    testID="accounts-switch-off"
                  />
                ) : (
                  <SecondaryButton
                    label={t('accounts.switchOn')}
                    onPress={() => setActive(true)}
                    loading={busy}
                    testID="accounts-switch-on"
                  />
                )}
              </>
            ) : (
              <AppText color="textSecondary" testID="accounts-fixed">
                {opened.system ? t('accounts.builtInLine') : t('accounts.noAccess')}
              </AppText>
            )}
            <SecondaryButton
              label={t('accounts.seeLedger')}
              onPress={() => {
                setOpenId(null);
                navigation.navigate('AccountLedger', {
                  accountId: opened.id,
                  name: opened.name,
                  code: opened.code,
                });
              }}
              testID="accounts-ledger"
            />
          </View>
        ) : null}
      </BottomSheet>
      <ConfirmSheet
        visible={confirmOff && opened !== null}
        question={t('accounts.offQuestion', { name: opened?.name ?? '' })}
        explanation={t('accounts.offLine')}
        confirmLabel={t('accounts.switchOff')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => setActive(false)}
        onCancel={() => setConfirmOff(false)}
        testID="accounts-off-confirm"
      />

      <BottomSheet
        visible={adding}
        title={t('accounts.add')}
        closeLabel={t('common.cancel')}
        onClose={() => setAdding(false)}
        testID="accounts-add-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('accounts.kind')}
            </AppText>
            <ChoiceChips
              choices={types}
              value={type}
              onChange={setType}
              label={t('accounts.kind')}
              testID="accounts-new-type"
            />
          </View>
          <FormField
            {...form.field('code')}
            label={t('accounts.code')}
            helper={t('accounts.codeLine')}
            value={code}
            onChangeText={form.changing('code', setCode)}
            autoCapitalize="characters"
            maxLength={20}
            testID="accounts-new-code"
          />
          <FormField
            {...form.field('name')}
            label={t('accounts.name')}
            value={name}
            onChangeText={form.changing('name', setName)}
            maxLength={120}
            testID="accounts-new-name"
          />
          {problem ? <Notice tone="warning" title={problem} testID="accounts-new-problem" /> : null}
          <PrimaryButton
            label={t('accounts.save')}
            onPress={saveNew}
            loading={busy}
            testID="accounts-new-save"
          />
        </View>
      </BottomSheet>
    </Screen>
  );
}
