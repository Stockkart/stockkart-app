/**
 * A manual journal entry and opening balances on the phone (the web's `journal/new` and
 * `opening-balances`).
 *
 * Manual entry is guided: first "What happened?" (the web's quick templates in plain words), then
 * one form. The usual entries have two sides and one amount, so there is one Amount box and the
 * sides cannot differ. "Something else" (and opening balances) take several lines; the bar at the
 * bottom then says whether the two sides are the same (`journalDraft.ts`). Saving asks first,
 * sends one request, and opens the saved entry.
 *
 * The server has no idempotency key for a manual entry. If the answer is lost (no network, a
 * timeout) the phone cannot know whether it was saved, so it says so and points to Entries
 * instead of offering a blind retry.
 *
 * Opening balances can be saved once: the server answers the first entry to any later post, even
 * after that entry was reversed. So when one exists the screen shows it instead of the form.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { JournalEntry } from '../../../api/contracts';
import type { AccountFull, PartyType } from '../../../api/reportsContracts';
import { isNotReachable } from '../../../api/transport';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PickerField,
  PrimaryButton,
  Screen,
  SearchField,
  SecondaryButton,
  SummaryBar,
  TextButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { rupees } from '../../../lib/money';
import { todayIst } from '../../../lib/today';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { FindSheet, type Found } from '../analytics/AnalyticsParts';
import { journalItem } from '../booksView';
import { ItemList, ReportProblem, ReportSkeleton } from '../ReportParts';
import {
  accountName,
  accountSections,
  amountOf,
  draftProblems,
  hasProblems,
  linesOf,
  newLine,
  partyTypeFor,
  requestOf,
  sideTotals,
  templateOf,
  TEMPLATES,
  twoSided,
  TYPE_LABEL,
  withAmount,
  type DraftLine,
  type LineProblem,
  type Side,
  type Template,
} from './journalDraft';
import { useBooksWrite } from './useBooksWrite';

/** Pick an account: the active ones by type, with a search. */
function AccountSheet({
  visible,
  accounts,
  onPick,
  onClose,
}: {
  visible: boolean;
  accounts: readonly AccountFull[];
  onPick: (account: AccountFull) => void;
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const [search, setSearch] = useState('');
  const sections = accountSections(accounts, search, { activeOnly: true });
  return (
    <BottomSheet
      visible={visible}
      title={t('journal.pickAccount')}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID="journal-account-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={t('accounts.search')}
          label={t('common.search')}
          clearLabel={t('common.clear')}
          testID="journal-account-search"
        />
        <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: tokens.space.md }}>
            {sections.length === 0 ? (
              <AppText color="textSecondary">{t('accounts.none')}</AppText>
            ) : (
              sections.map((section) => (
                <View key={section.type} style={{ gap: tokens.space.sm }}>
                  <AppText variant="secondary" color="textSecondary">
                    {t(TYPE_LABEL[section.type])}
                  </AppText>
                  <ListCard>
                    {section.accounts.map((account, i) => (
                      <ListRow
                        key={account.id}
                        label={account.name}
                        line={account.code}
                        onPress={() => {
                          setSearch('');
                          onPick(account);
                        }}
                        last={i === section.accounts.length - 1}
                        testID={`journal-account-${account.code}`}
                      />
                    ))}
                  </ListCard>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </View>
    </BottomSheet>
  );
}

const PROBLEM_TEXT = {
  account: 'journal.needAccount',
  amount: 'journal.needAmount',
  party: 'journal.needParty',
} as const;

type FieldKey = `${string}:account` | `${string}:amount` | `${string}:party` | 'amount';

function EntryForm({
  opening,
  template,
  accounts,
  onSaved,
}: {
  opening: boolean;
  template: Template;
  accounts: readonly AccountFull[];
  onSaved: (entry: JournalEntry) => void;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const today = todayIst();
  const [lines, setLines] = useState<DraftLine[]>(() => linesOf(template));
  const [several, setSeveral] = useState(opening || template.id === 'BLANK');
  const [day, setDay] = useState(today);
  const [note, setNote] = useState(
    opening ? t('journal.openingNote') : template.narration ? t(template.narration) : '',
  );
  const [pickingDay, setPickingDay] = useState(false);
  const [accountFor, setAccountFor] = useState<string | null>(null);
  const [partyFor, setPartyFor] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ text: string; unknown: boolean } | null>(null);
  const [sidesWrong, setSidesWrong] = useState(false);
  const inFlight = useRef(false);
  const form = useFormErrors<FieldKey>();
  const totals = sideTotals(lines);
  const simple = !several ? twoSided(lines) : null;
  const partyLine = lines.find((l) => l.key === partyFor) ?? null;
  const partyType: PartyType | null = partyLine ? partyTypeFor(partyLine.accountCode) : null;

  const patch = (key: string, change: Partial<DraftLine>) =>
    setLines((was) => was.map((l) => (l.key === key ? { ...l, ...change } : l)));

  function pickAccount(account: AccountFull) {
    if (accountFor) {
      const keepsParty =
        partyTypeFor(account.code) !== null &&
        partyTypeFor(account.code) === lines.find((l) => l.key === accountFor)?.party?.type;
      patch(accountFor, { accountCode: account.code, ...(keepsParty ? {} : { party: null }) });
      form.clear(`${accountFor}:account`);
    }
    setAccountFor(null);
  }

  function pickParty(found: Found) {
    if (partyFor && partyType) {
      patch(partyFor, { party: { type: partyType, id: found.id, name: found.name } });
      form.clear(`${partyFor}:party`);
    }
    setPartyFor(null);
  }

  function check(): boolean {
    const problems = draftProblems(lines);
    const messages: Partial<Record<FieldKey, string>> = {};
    for (const [key, what] of Object.entries(problems.lines) as Array<[string, LineProblem]>) {
      // The simple form has one Amount box for both lines.
      const field: FieldKey = what === 'amount' && simple ? 'amount' : `${key}:${what}`;
      messages[field] = t(PROBLEM_TEXT[what]);
    }
    if (simple && problems.tooFew && !messages.amount) messages.amount = t('journal.needAmount');
    const shown = form.show(messages);
    setSidesWrong(!simple && (problems.tooFew || problems.unequal));
    return shown && !hasProblems(problems);
  }

  async function save() {
    setConfirming(false);
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setProblem(null);
    try {
      const body = requestOf(day, note, lines);
      const entry = opening
        ? await client.postOpeningBalance(body)
        : await client.postJournal(body);
      onSaved(entry);
    } catch (error) {
      setProblem(
        isNotReachable(error) && error.status !== 503
          ? { text: t('journal.unknownOutcome'), unknown: true }
          : { text: errorText(error).title, unknown: false },
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const sideChoices: readonly Choice<Side>[] = [
    { value: 'debit', label: t('journal.sideDebit') },
    { value: 'credit', label: t('journal.sideCredit') },
  ];

  const partyField = (line: DraftLine) => {
    const type = partyTypeFor(line.accountCode);
    if (!type) return null;
    return (
      <PickerField
        {...form.field(`${line.key}:party`)}
        label={t(type === 'CUSTOMER' ? 'journal.whichCustomer' : 'journal.whichVendor')}
        value={line.party?.name ?? ''}
        placeholder={t(type === 'CUSTOMER' ? 'journal.pickCustomer' : 'journal.pickVendor')}
        onPress={() => setPartyFor(line.key)}
        testID={`journal-party-${line.side}-${lines.indexOf(line)}`}
      />
    );
  };

  const accountField = (line: DraftLine, label: string, testID: string) => (
    <PickerField
      {...form.field(`${line.key}:account`)}
      label={label}
      value={line.accountCode ? accountName(accounts, line.accountCode) : ''}
      placeholder={t('journal.pickAccount')}
      onPress={() => setAccountFor(line.key)}
      testID={testID}
    />
  );

  const confirmText = simple
    ? t('journal.confirmSimple', {
        amount: rupees(amountOf(totals.debit)),
        into: accountName(accounts, simple.into.accountCode),
        outOf: accountName(accounts, simple.outOf.accountCode),
        day: dayLabel(day),
      })
    : t('journal.confirmSeveral', {
        amount: rupees(amountOf(totals.debit)),
        day: dayLabel(day),
      });

  return (
    <Screen
      title={t(opening ? 'books.openingBalances' : template.label)}
      onBack={() => navigation.goBack()}
      backTestID="journal-new-back"
      scroll
      scrollRef={form.scrollRef}
      testID="journal-new"
      footer={
        <SummaryBar
          text={
            simple
              ? t('journal.amountBoth')
              : t('journal.sides', {
                  debit: rupees(amountOf(totals.debit)),
                  credit: rupees(amountOf(totals.credit)),
                })
          }
          amount={simple && totals.debit > 0 ? rupees(amountOf(totals.debit)) : undefined}
          message={
            simple
              ? undefined
              : totals.equal
              ? t('journal.sidesMatch')
              : sidesWrong
              ? t('journal.sidesDiffer')
              : t('journal.sidesHint')
          }
          messageTone={!simple && sidesWrong && !totals.equal ? 'danger' : 'secondary'}
          testID="journal-new-summary"
        >
          <PrimaryButton
            label={t(opening ? 'journal.saveOpening' : 'journal.save')}
            onPress={() => {
              if (check()) setConfirming(true);
            }}
            loading={saving}
            testID="journal-new-save"
          />
        </SummaryBar>
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {problem ? (
          <Notice
            tone={problem.unknown ? 'warning' : 'danger'}
            title={problem.text}
            action={
              problem.unknown
                ? {
                    label: t('journal.openEntries'),
                    onPress: () => navigation.navigate('Journal'),
                  }
                : undefined
            }
            testID="journal-new-problem"
          />
        ) : null}
        {simple ? (
          <>
            {accountField(simple.into, t('journal.goesInto'), 'journal-into')}
            {partyField(simple.into)}
            {accountField(simple.outOf, t('journal.comesOutOf'), 'journal-out-of')}
            {partyField(simple.outOf)}
            <FormField
              {...form.field('amount')}
              label={t('journal.amount')}
              value={simple.into.amount}
              onChangeText={form.changing('amount', (text: string) =>
                setLines((was) => withAmount(was, text)),
              )}
              numeric="decimal"
              prefix="₹"
              testID="journal-amount"
            />
          </>
        ) : (
          <>
            <AppText variant="secondary" color="textSecondary">
              {t(opening ? 'journal.openingLine' : 'journal.severalLine')}
            </AppText>
            {lines.map((line, i) => (
              <Card key={line.key} testID={`journal-line-${i}`}>
                <View style={{ gap: tokens.space.md }}>
                  {accountField(
                    line,
                    t('journal.lineAccount', { number: i + 1 }),
                    `journal-line-${i}-account`,
                  )}
                  <ChoiceChips
                    choices={sideChoices}
                    value={line.side}
                    onChange={(side) => {
                      patch(line.key, { side });
                      setSidesWrong(false);
                    }}
                    label={t('journal.side')}
                    layout="fill"
                    testID={`journal-line-${i}-side`}
                  />
                  <FormField
                    {...form.field(`${line.key}:amount`)}
                    label={t('journal.amount')}
                    value={line.amount}
                    onChangeText={form.changing(`${line.key}:amount`, (text: string) => {
                      patch(line.key, { amount: text });
                      setSidesWrong(false);
                    })}
                    numeric="decimal"
                    prefix="₹"
                    testID={`journal-line-${i}-amount`}
                  />
                  {partyField(line)}
                  <FormField
                    label={t('journal.memo')}
                    value={line.memo}
                    onChangeText={(text: string) => patch(line.key, { memo: text })}
                    maxLength={280}
                    testID={`journal-line-${i}-memo`}
                  />
                  {lines.length > 2 ? (
                    <TextButton
                      label={t('journal.removeLine')}
                      onPress={() => setLines((was) => was.filter((l) => l.key !== line.key))}
                      testID={`journal-line-${i}-remove`}
                    />
                  ) : null}
                </View>
              </Card>
            ))}
            <SecondaryButton
              label={t('journal.addLine')}
              icon="plus"
              onPress={() =>
                setLines((was) => [
                  ...was,
                  newLine(totals.debit > totals.credit ? 'credit' : 'debit'),
                ])
              }
              testID="journal-add-line"
            />
          </>
        )}
        <PickerField
          label={t('journal.date')}
          value={dayLabel(day)}
          placeholder={t('journal.date')}
          onPress={() => setPickingDay(true)}
          icon="calendar"
          testID="journal-date"
        />
        <FormField
          label={t('journal.note')}
          value={note}
          onChangeText={setNote}
          maxLength={500}
          testID="journal-note"
        />
        {simple ? (
          <TextButton
            label={t('journal.moreLines')}
            onPress={() => setSeveral(true)}
            testID="journal-more-lines"
          />
        ) : null}
      </View>
      <DateSheet
        visible={pickingDay}
        title={t('journal.date')}
        value={day}
        max={today}
        today={today}
        onDone={(picked) => {
          setPickingDay(false);
          setDay(picked);
        }}
        onCancel={() => setPickingDay(false)}
        testID="journal-date-sheet"
      />
      <AccountSheet
        visible={accountFor !== null}
        accounts={accounts}
        onPick={pickAccount}
        onClose={() => setAccountFor(null)}
      />
      <FindSheet
        visible={partyFor !== null && partyType !== null}
        title={t(partyType === 'VENDOR' ? 'journal.pickVendor' : 'journal.pickCustomer')}
        placeholder={t(
          partyType === 'VENDOR' ? 'journal.findVendorHint' : 'analytics.findCustomerHint',
        )}
        search={async (text) =>
          partyType === 'VENDOR'
            ? (await client.searchVendors(text)).map((v) => ({
                id: v.vendorId,
                name: v.name,
                line: v.companyName?.trim() || undefined,
              }))
            : ((await client.customers(text)).data ?? []).map((c) => ({
                id: c.customerId,
                name: c.name?.trim() || c.phone?.trim() || t('common.unnamed'),
                line: c.name?.trim() && c.phone?.trim() ? c.phone.trim() : undefined,
              }))
        }
        onPick={pickParty}
        onClose={() => setPartyFor(null)}
        testID="journal-party-sheet"
      />
      <BottomSheet
        visible={confirming}
        title={t(opening ? 'journal.confirmOpening' : 'journal.confirmSave')}
        closeLabel={t('common.cancel')}
        onClose={() => setConfirming(false)}
        testID="journal-new-confirm"
      >
        <View style={{ gap: tokens.space.md }}>
          <AppText color="textSecondary">
            {[confirmText, opening ? t('journal.openingOnce') : t('journal.confirmLine')].join(' ')}
          </AppText>
          <PrimaryButton
            label={t(opening ? 'journal.saveOpening' : 'journal.save')}
            onPress={() => void save()}
            testID="journal-new-confirm-confirm"
          />
          <TextButton
            label={t('common.cancel')}
            onPress={() => setConfirming(false)}
            testID="journal-new-confirm-cancel"
          />
        </View>
      </BottomSheet>
    </Screen>
  );
}

/** Shown to a user who cannot write to the books (they should not get here from the menu). */
function NoAccess({ title, testID }: { title: string; testID: string }) {
  const navigation = useNavigation<RootNavigation>();
  return (
    <Screen title={title} onBack={() => navigation.goBack()} testID={testID}>
      <EmptyState sentence={t('journal.noAccess')} testID={`${testID}-no-access`} />
    </Screen>
  );
}

export function JournalNewScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'JournalNew'>>();
  const { client } = useServices();
  const shop = useShop();
  const canWrite = useBooksWrite();
  const [template, setTemplate] = useState<Template | null>(() =>
    templateOf(route.params?.template),
  );
  const { state, reload } = useLoad(() => client.accounts(), [client, shop.shopId]);

  if (!canWrite) return <NoAccess title={t('books.manualEntry')} testID="journal-new" />;

  if (template && state.status === 'ready') {
    return (
      <EntryForm
        key={template.id}
        opening={false}
        template={template}
        accounts={state.data}
        onSaved={(entry) => navigation.replace('JournalEntry', { id: entry.id })}
      />
    );
  }

  return (
    <Screen
      title={t('books.manualEntry')}
      onBack={() => navigation.goBack()}
      backTestID="journal-new-back"
      scroll
      testID="journal-new"
    >
      {state.status === 'failed' ? (
        <ReportProblem error={state.error} onRetry={reload} testID="journal-new-error" />
      ) : template ? (
        <ReportSkeleton testID="journal-new-loading" />
      ) : (
        <View style={{ gap: 12 }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('journal.whatHappened')}
          </AppText>
          <ListCard testID="journal-templates">
            {TEMPLATES.map((tpl, i) => (
              <ListRow
                key={tpl.id}
                label={t(tpl.label)}
                line={t(tpl.line)}
                onPress={() => setTemplate(tpl)}
                last={i === TEMPLATES.length - 1}
                testID={`journal-template-${tpl.id}`}
              />
            ))}
          </ListCard>
        </View>
      )}
    </Screen>
  );
}

export function OpeningBalancesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const canWrite = useBooksWrite();
  const { state, reload } = useLoad(async () => {
    const existing = await client.openingBalance();
    const accounts = existing ? [] : await client.accounts();
    return { existing, accounts };
  }, [client, shop.shopId]);

  if (!canWrite) return <NoAccess title={t('books.openingBalances')} testID="opening" />;

  if (state.status === 'ready' && !state.data.existing) {
    return (
      <EntryForm
        opening
        template={templateOf('BLANK') as Template}
        accounts={state.data.accounts}
        onSaved={(entry) => navigation.replace('JournalEntry', { id: entry.id })}
      />
    );
  }

  const existing = state.data?.existing ?? null;
  return (
    <Screen
      title={t('books.openingBalances')}
      onBack={() => navigation.goBack()}
      backTestID="opening-back"
      scroll
      testID="opening"
    >
      {state.status === 'failed' ? (
        <ReportProblem error={state.error} onRetry={reload} testID="opening-error" />
      ) : !existing ? (
        <ReportSkeleton testID="opening-loading" />
      ) : (
        <View style={{ gap: 16 }}>
          <Notice
            tone="info"
            title={t('journal.openingDone', { day: dayLabel(existing.txnDate) })}
            line={
              existing.status === 'REVERSED'
                ? t('journal.openingReversed')
                : t('journal.openingDoneLine')
            }
            testID="opening-done"
          />
          <ItemList
            entries={[
              {
                item: journalItem(existing),
                onPress: () => navigation.navigate('JournalEntry', { id: existing.id }),
                testID: 'opening-entry',
              },
            ]}
            testID="opening-entries"
          />
          {existing.status === 'REVERSED' ? (
            <SecondaryButton
              label={t('journal.openingAsManual')}
              onPress={() => navigation.replace('JournalNew', { template: 'BLANK' })}
              testID="opening-manual"
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
