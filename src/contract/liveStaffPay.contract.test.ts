/**
 * Parity (staff, pay): live contract test for the calls this part adds. Builds every request
 * with the app's own code (`staffPayCalls` through `shopClient`, `adjustments`, `monthRules`,
 * `registerEmail`, `advanceView`) and sends it to a real inventory-api, so a field name, path or
 * shape the server does not take fails here rather than on a phone. Skipped unless
 * `SHOP_CONTRACT_URL` is set (same variables as `liveStaff`); run it alone:
 *
 *   /home/imfali/shop-test/par-staff/contract.sh src/contract/liveStaffPay.contract.test.ts
 *
 * Needs the people and the finalised November month of `shop-test/seed_wave5.py`, and the linked
 * person and notices of `shop-test/seed_par_staff_pay.py`. Everything it writes it puts back: the
 * draft line's bonuses and advance cut, the reopened month (finalised again), the advance it
 * gives (cancelled), the notice it sends (withdrawn). Throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import type { PayrollRun } from '../api/contracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import { adjustmentsBody, hasAdvance, itemsOf } from '../features/staff/pay/adjustments';
import { canCancelAdvance } from '../features/staff/pay/advanceView';
import { lineDetail } from '../features/staff/pay/lineView';
import {
  finaliseBlocker,
  monthMore,
  reopenBlocker,
  unmarkedDates,
} from '../features/staff/pay/monthRules';
import { readerCounts } from '../features/staff/pay/noticeView';
import {
  emailChunks,
  emailRows,
  firstSelection,
  registerFileName,
} from '../features/staff/pay/registerEmail';
import { staffGate, type StaffGate } from '../features/staff/staffAccess';
import { todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

async function refusal(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
  } catch (error) {
    if (isServerRefusal(error)) return { status: error.status, message: error.message };
    throw error;
  }
  throw new Error('expected a refusal');
}

live('inventory-api takes the pay requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

  async function signIn(): Promise<StaffGate> {
    if (!token) {
      const login = await client.login({
        email: process.env.SHOP_CONTRACT_EMAIL ?? '',
        password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
      });
      token = login.accessToken;
    }
    return staffGate(await client.shopAccess());
  }

  async function runOf(status: PayrollRun['status']): Promise<PayrollRun | null> {
    const runs = await client.payrollRuns();
    const found = runs.find((r) => r.status === status);
    return found ? client.payrollRun(found.id) : null;
  }

  it('draft line: a bonus, a change, a removal and the advance cut, each answered with the line worked out again', async () => {
    const gate = await signIn();
    const draft = await runOf('DRAFT');
    if (!draft) throw new Error('no draft salary month: run seed_wave5.py and liveStaff first');
    expect(monthMore(draft, gate).recalculate).toBe(true);
    // Someone with pay, so a bonus changes the net.
    const line = draft.lines?.find((l) => l.net > 0);
    if (!line) throw new Error('no paid line in the draft month');
    const before = lineDetail(line);
    const stored = {
      manualItems: itemsOf(before),
      advanceOverride: before.advanceOverride ?? null,
    };

    try {
      // Add: the whole list goes up, the server answers the recalculated line.
      const added = await client.savePayAdjustments(
        draft.id,
        line.id,
        adjustmentsBody(before, {
          kind: 'add',
          item: { kind: 'BONUS', amount: 250.5, note: ' Contract bonus ' },
        }),
      );
      expect(added.id).toBe(line.id);
      const mine = itemsOf(added).findIndex((m) => m.note === 'Contract bonus');
      expect(mine).toBe(stored.manualItems.length);
      expect(itemsOf(added)[mine]).toEqual({
        kind: 'BONUS',
        note: 'Contract bonus',
        amount: 250.5,
      });
      // The server's figures, not ours: the bonus is in its earnings and its gross moved.
      expect(added.gross).toBeGreaterThan(line.gross);
      expect((added.earnings ?? []).some((e) => e.kind === 'BONUS')).toBe(true);
      expect(typeof added.net).toBe('number');

      // Change it into a deduction with no note.
      const changed = await client.savePayAdjustments(
        draft.id,
        line.id,
        adjustmentsBody(added, {
          kind: 'change',
          index: mine,
          item: { kind: 'OTHER_DEDUCTION', amount: 10, note: '' },
        }),
      );
      expect(itemsOf(changed)[mine]).toEqual({ kind: 'OTHER_DEDUCTION', note: null, amount: 10 });
      expect((changed.deductions ?? []).some((d) => d.kind === 'OTHER')).toBe(true);

      // Refusals, word for word: a zero amount, three decimals, more than the pay.
      const zero = await refusal(
        client.savePayAdjustments(draft.id, line.id, {
          manualItems: [{ kind: 'BONUS', note: null, amount: 0 }],
          advanceOverride: null,
        }),
      );
      expect(zero).toEqual({ status: 400, message: 'amount must be more than zero' });
      const paise = await refusal(
        client.savePayAdjustments(draft.id, line.id, {
          manualItems: [{ kind: 'BONUS', note: null, amount: 1.234 }],
          advanceOverride: null,
        }),
      );
      expect(paise.message).toBe('amount may have at most 2 decimals (paise)');
      const tooMuch = await refusal(
        client.savePayAdjustments(draft.id, line.id, {
          manualItems: [{ kind: 'OTHER_DEDUCTION', note: null, amount: 9_000_000 }],
          advanceOverride: null,
        }),
      );
      expect(tooMuch).toEqual({
        status: 400,
        message: "The deductions are more than this employee's pay for the month",
      });

      // Remove it again.
      const removed = await client.savePayAdjustments(
        draft.id,
        line.id,
        adjustmentsBody(changed, { kind: 'remove', index: mine }),
      );
      expect(itemsOf(removed)).toEqual(stored.manualItems);

      // The advance cut: 0 takes nothing this month, null goes back to automatic.
      const none = await client.savePayAdjustments(
        draft.id,
        line.id,
        adjustmentsBody(removed, { kind: 'advance', amount: 0 }),
      );
      expect(none.advanceOverride).toBe(0);
      expect(hasAdvance(none)).toBe(true);
      expect((none.deductions ?? []).some((d) => d.kind === 'ADVANCE')).toBe(false);
      const auto = await client.savePayAdjustments(
        draft.id,
        line.id,
        adjustmentsBody(none, { kind: 'advance', amount: null }),
      );
      expect(auto.advanceOverride ?? null).toBeNull();
    } finally {
      // Whatever happened, the line goes back to what the shop had.
      const back = await client.savePayAdjustments(draft.id, line.id, stored);
      expect(itemsOf(back)).toEqual(stored.manualItems);
      expect(back.advanceOverride ?? null).toBe(stored.advanceOverride);
    }

    // The month's own totals were worked out again by the server along the way.
    const after = await client.payrollRun(draft.id);
    expect(after.lines?.find((l) => l.id === line.id)?.net).toBe(line.net);
    expect(after.totals?.net).toBe(draft.totals?.net);
  });

  it('a finalised line takes no adjustments, in the server words', async () => {
    await signIn();
    const final = await runOf('FINALISED');
    if (!final?.lines?.[0]) throw new Error('run seed_wave5.py first');
    const refused = await refusal(
      client.savePayAdjustments(final.id, final.lines[0].id, {
        manualItems: [],
        advanceOverride: null,
      }),
    );
    expect(refused.status).toBe(409);
    expect(refused.message.length).toBeGreaterThan(0);
  });

  it('days not marked: who and which days, never after today; the finalised month has none', async () => {
    await signIn();
    const draft = await runOf('DRAFT');
    if (!draft) throw new Error('no draft salary month');
    const unmarked = await client.payrollUnmarked(draft.id);
    expect(unmarked.period).toBe(draft.period);
    expect(Array.isArray(unmarked.employees)).toBe(true);
    const today = todayIst();
    for (const person of unmarked.employees) {
      expect(typeof person.employeeId).toBe('string');
      expect(person.dates.length).toBeGreaterThan(0);
      expect(person.dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today)).toBe(true);
    }
    // What "Mark all as Present" would send: every day once, in order.
    const dates = unmarkedDates(unmarked);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);

    const final = await runOf('FINALISED');
    if (!final) throw new Error('run seed_wave5.py first');
    expect((await client.payrollUnmarked(final.id)).employees).toEqual([]);
  });

  it('salary register: the Excel and the PDF of a month, and a format the server refuses', async () => {
    const gate = await signIn();
    const final = await runOf('FINALISED');
    if (!final) throw new Error('run seed_wave5.py first');
    expect(monthMore(final, gate).register).toBe(true);
    const excel = client.salaryRegisterFile(final.id, 'xlsx');
    const xlsx = await fetch(excel.url, { headers: excel.headers });
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get('content-type')).toContain('spreadsheetml');
    // The phone names the file as the server does.
    expect(xlsx.headers.get('content-disposition') ?? '').toContain(
      registerFileName(final.period, 'xlsx'),
    );
    const sheet = new Uint8Array(await xlsx.arrayBuffer());
    expect(sheet.length).toBeGreaterThan(1000);
    // An .xlsx is a zip: "PK".
    expect([sheet[0], sheet[1]]).toEqual([0x50, 0x4b]);

    const file = client.salaryRegisterFile(final.id, 'pdf');
    const pdf = await fetch(file.url, { headers: file.headers });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toContain('application/pdf');
    expect(pdf.headers.get('content-disposition') ?? '').toContain(
      registerFileName(final.period, 'pdf'),
    );

    // A draft month has a register too (the file marks it as a draft).
    const draft = await runOf('DRAFT');
    if (draft) {
      const draftFile = client.salaryRegisterFile(draft.id, 'pdf');
      expect((await fetch(draftFile.url, { headers: draftFile.headers })).status).toBe(200);
    }
  });

  it('payslips by email: the server queues who has an address and names who has none', async () => {
    const gate = await signIn();
    const final = await runOf('FINALISED');
    if (!final) throw new Error('run seed_wave5.py first');
    expect(monthMore(final, gate).email).toBe(true);
    const people = (await client.employees({ size: 100 })).items;
    const rows = emailRows(final.lines ?? [], people);
    const withoutEmail = rows.filter((r) => r.hasEmail === false);
    // Ticked at first: not the people known to have no address.
    expect(firstSelection(rows)).toEqual(
      rows.filter((r) => r.hasEmail !== false).map((r) => r.lineId),
    );

    // Everyone ticked by hand: the server sends to those with an address and lists the rest.
    const [all] = emailChunks(rows, new Set(rows.map((r) => r.lineId)));
    const answer = await client.emailPayslips(final.id, all);
    expect(answer.queued + answer.skippedNoEmail.length).toBe(rows.length);
    expect(answer.skippedNoEmail.map((s) => s.lineId).sort()).toEqual(
      withoutEmail.map((r) => r.lineId).sort(),
    );
    for (const skipped of answer.skippedNoEmail) {
      expect(typeof skipped.lineId).toBe('string');
      expect(skipped).toHaveProperty('employeeId');
      expect(skipped).toHaveProperty('name');
      expect(skipped).toHaveProperty('code');
    }

    const nobody = await refusal(client.emailPayslips(final.id, []));
    expect(nobody).toEqual({ status: 400, message: 'Choose whose payslips to email' });
    const draft = await runOf('DRAFT');
    if (draft?.lines?.[0]) {
      const early = await refusal(client.emailPayslips(draft.id, [draft.lines[0].id]));
      expect(early).toEqual({
        status: 409,
        message: 'Payslips can be emailed once the payroll is finalised',
      });
    }
  });

  it('reopen: a reason is required; the newest finalised month goes back to draft and is finalised again', async () => {
    const gate = await signIn();
    const runs = await client.payrollRuns();
    const final = await runOf('FINALISED');
    if (!final) throw new Error('run seed_wave5.py first');
    expect(monthMore(final, gate).reopen).toBe(true);

    const noReason = await refusal(client.reopenPayrollRun(final.id, '  '));
    expect(noReason).toEqual({ status: 400, message: 'A reason is required' });
    const draft = runs.find((r) => r.status === 'DRAFT');
    if (draft) {
      const notFinal = await refusal(client.reopenPayrollRun(draft.id, 'contract test'));
      expect(notFinal).toEqual({
        status: 409,
        message: 'Only a finalised payroll run can be reopened',
      });
    }

    const why = reopenBlocker(final, runs);
    if (why) {
      // The phone would not offer Reopen (a later month is past draft, or a salary is paid): the
      // server agrees, in its own words.
      const refused = await refusal(client.reopenPayrollRun(final.id, 'contract test'));
      expect(refused.status).toBe(409);
      return;
    }
    // Reopening is only safe to undo when the month can be finalised again straight away.
    expect((await client.payrollUnmarked(final.id)).employees).toEqual([]);

    const reopened = await client.reopenPayrollRun(final.id, 'contract test');
    try {
      expect(reopened.status).toBe('DRAFT');
      expect(reopened.revision).toBe(final.revision + 1);
      expect(reopened.finalisedAt ?? null).toBeNull();
      expect(reopened.reopenHistory?.at(-1)?.reason).toBe('contract test');
      expect(reopened.lines?.length).toBe(final.lines?.length);
      // Back in draft it is the oldest month again, so nothing stands in the way of finalising.
      expect(finaliseBlocker(reopened, await client.payrollRuns())).toBeNull();
    } finally {
      const again = await client.finalisePayrollRun(final.id);
      expect(again.status).toBe('FINALISED');
    }
    const after = await client.payrollRun(final.id);
    expect(after.status).toBe('FINALISED');
    // Finalising works the month out again from today's records (an advance given since the
    // first finalise is now taken back from it), so the totals are the server's new ones.
    expect(typeof after.totals?.net).toBe('number');
    expect(after.revision).toBe(final.revision + 1);
  });

  it('advances: one person’s list and statement; cancel needs a reason and is refused once recovered', async () => {
    await signIn();
    const people = await client.employees({ status: 'ACTIVE', size: 100 });
    const asha = people.items.find((e) => e.name.startsWith('Asha'));
    if (!asha) throw new Error('run seed_wave5.py first');
    const given = await client.giveAdvance({
      employeeId: asha.id,
      date: todayIst(),
      amount: 120,
      monthlyDeduction: 60,
      paidBy: 'CASH',
      note: 'pay contract test',
    });
    try {
      const mine = await client.advancesOf(asha.id);
      expect(mine.every((a) => a.employeeId === asha.id)).toBe(true);
      const fresh = mine.find((a) => a.id === given.id);
      expect(fresh?.outstanding).toBe(120);
      expect(fresh && canCancelAdvance(fresh)).toBe(true);

      const statement = await client.advanceStatement(asha.id);
      expect(statement.employeeId).toBe(asha.id);
      expect(statement.employeeName).toBe(asha.name);
      const row = statement.rows.find((r) => r.advanceId === given.id);
      expect(row).toMatchObject({ kind: 'GIVEN', amount: 120, cancelled: false, period: null });
      expect(typeof row?.balance).toBe('number');
      // The balance after the last row is what the server says is owed now.
      expect(statement.rows.at(-1)?.balance).toBe(statement.outstanding);

      const noReason = await refusal(client.cancelAdvance(given.id, ''));
      expect(noReason).toEqual({ status: 400, message: 'A reason is required' });
    } finally {
      const cancelled = await client.cancelAdvance(given.id, 'contract test');
      expect(cancelled.status).toBe('CANCELLED');
    }
    const after = await client.advanceStatement(asha.id);
    expect(after.rows.find((r) => r.advanceId === given.id)?.cancelled).toBe(true);
    const listed = (await client.advancesOf(asha.id)).find((a) => a.id === given.id);
    expect(listed && canCancelAdvance(listed)).toBe(false);
    // Cancelling again answers the advance as it stands.
    expect((await client.cancelAdvance(given.id, 'contract test')).status).toBe('CANCELLED');

    // An advance already recovered from a finalised month cannot be cancelled.
    const recovered = (await client.advances()).find(
      (a) => a.status === 'ACTIVE' && a.recovered > 0,
    );
    if (recovered) {
      expect(canCancelAdvance(recovered)).toBe(false);
      const refused = await refusal(client.cancelAdvance(recovered.id, 'contract test'));
      expect(refused.status).toBe(409);
      expect(refused.message.length).toBeGreaterThan(0);
    }
  });

  it('notices: a later page, one notice with who read it, withdraw (twice answers the same)', async () => {
    await signIn();
    const first = await client.notices();
    const later = await client.noticesPage(1);
    expect(later.page).toBe(1);
    expect(later.size).toBe(50);
    expect(later.totalItems).toBe(first.totalItems);
    expect(Array.isArray(later.items)).toBe(true);

    const missing = await refusal(client.notice('000000000000000000000000'));
    expect(missing.status).toBe(404);

    const recipients = await client.noticeRecipients();
    if (recipients.length === 0) return; // nobody on the Team app: seed_par_staff_pay.py links one
    const sent = await client.sendNotice({
      title: 'Contract notice',
      body: 'Sent and withdrawn by the pay contract test.',
      important: false,
      audience: 'CHOSEN',
      employeeIds: [recipients[0].employeeId],
    });
    try {
      const detail = await client.notice(sent.id);
      expect(detail.title).toBe('Contract notice');
      expect(detail.status).toBe('ACTIVE');
      expect(detail.recipientCount).toBe(1);
      expect(detail.recipients).toEqual([
        expect.objectContaining({ employeeId: recipients[0].employeeId, read: false }),
      ]);
      expect(readerCounts(detail.recipients ?? [])).toEqual({ ALL: 1, READ: 0, NOT_YET: 1 });
      expect((await client.notices()).items.some((n) => n.id === sent.id)).toBe(true);
    } finally {
      const withdrawn = await client.withdrawNotice(sent.id);
      expect(withdrawn.status).toBe('WITHDRAWN');
      expect(typeof withdrawn.withdrawnAt).toBe('string');
    }
    const again = await client.withdrawNotice(sent.id);
    expect(again.status).toBe('WITHDRAWN');
    expect((await client.notice(sent.id)).status).toBe('WITHDRAWN');
  });
});
