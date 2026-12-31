/**
 * Live contract test for the parity work on stock entry, contacts, team and shop set-up: every
 * request is built with the app's own client and view modules and sent to a real inventory-api.
 * Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveStock.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run --no-file-parallelism src/contract/liveSetup.contract.test.ts
 *
 * It writes to that shop (a vendor, an estimate and its bill, credit entries that cancel out, a
 * member's role and switches changed and put back, the bill footer changed and put back, one new
 * staff account per run for the password change): point it at a throwaway stack only.
 */
import { isRegistrationField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import { GIVABLE_ROLES } from '../api/setupCalls';
import type { GivableRole } from '../api/setupContracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import { pricingStyleOf } from '../app/shopData';
import { gstinLine } from '../features/contacts/gstinView';
import { chargeRequest, paymentExtras, writeOffRequest } from '../features/credit/creditAdjust';
import { dashboardView } from '../features/home/dashboardView';
import { addOnRows, paymentRows } from '../features/plan/paymentsView';
import { fieldGroups, printFormOf, printUpdate } from '../features/profile/settingsView';
import { asBillDraft, billCheck } from '../features/stock/estimateBill';
import { labelListText } from '../features/stock/labelShare';
import { emptyExtras } from '../features/stock/lineExtras';
import {
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  emptyDraft,
  emptyLine,
  estimateToDraft,
  type DraftContext,
  type StockDraft,
} from '../features/stock/stockDraft';
import { lockedReason, modulesOf, roleChoices } from '../features/team/memberView';
import { addDays, todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;
const SHOP = process.env.SHOP_CONTRACT_SHOP ?? '';
const transport = createTransport((input, init) => fetch(input, init));

function clientFor(shopId: string | null) {
  const session = { token: null as string | null, ended: 0 };
  const client: ShopClient = createShopClient({
    transport,
    baseUrl: URL_ ?? '',
    token: () => session.token,
    shopId: () => shopId,
    onSessionEnded: () => {
      session.ended += 1;
    },
  });
  return {
    client,
    session,
    async signIn(email: string, password: string) {
      session.token = (await client.login({ email, password })).accessToken;
    },
  };
}

live('inventory-api takes the parity set-up requests the app builds', () => {
  let ownerSession: ReturnType<typeof clientFor> | null = null;
  async function owner() {
    if (!ownerSession) {
      ownerSession = clientFor(SHOP);
      await ownerSession.signIn(
        process.env.SHOP_CONTRACT_EMAIL ?? '',
        process.env.SHOP_CONTRACT_PASSWORD ?? '',
      );
    }
    return ownerSession;
  }

  async function context(client: ShopClient): Promise<DraftContext> {
    const [capabilities, schema, units] = await Promise.all([
      client.shopCapabilities(),
      client.shopSchemaFull(),
      client.packagingUnits(),
    ]);
    return {
      pricing: pricingStyleOf(capabilities),
      fields: (schema.entities?.inventory?.fields ?? []).filter(isRegistrationField),
      units,
      businessType: schema.verticalId.toUpperCase(),
      today: todayIst(),
    };
  }

  it('an OPEN estimate without GST becomes a vendor bill in one go, with no lock', async () => {
    const { client } = await owner();
    const ctx = await context(client);
    const stamp = Date.now().toString(36);
    const typed: StockDraft = {
      ...emptyDraft('estimate', ctx.today),
      withGst: false,
      lines: [
        {
          ...emptyLine(ctx.fields),
          name: `Parity Est ${stamp}`,
          companyName: 'Contract Co',
          count: '12',
          cost: '20',
          selling: '25',
          ptr: '23',
          mrp: '30',
        },
      ],
    };
    const created = await client.saveEntryEstimate(null, draftToEstimate(typed, ctx, null));
    expect(created.state).toBe('OPEN');

    // The check screen: load it as a bill, see what is missing, fill it in place.
    const loaded = await client.entryEstimate(created.id);
    let bill = asBillDraft(estimateToDraft(loaded, null, 'bill', ctx), {
      id: loaded.id,
      estimateNo: loaded.estimateNo,
    });
    const first = billCheck(bill, ctx, null);
    expect(first.vendorMissing).toBe(true);
    expect(first.lines[0]).toMatchObject({ others: [] });
    expect(first.lines[0].hsn).not.toBeNull();
    expect(first.lines[0].gst).not.toBeNull();

    const vendor = await client.createVendor({
      name: `Parity Vendor ${stamp}`,
      contactPhone: '9812345678',
      postalAddress: { stateCode: '29', city: 'Bengaluru' },
    });
    bill = {
      ...bill,
      vendor,
      payment: 'CREDIT',
      lines: bill.lines.map((l) => ({
        ...l,
        hsn: '1902',
        gstRate: '5',
        // A vendor offer and a reminder ride along on the same save.
        extras: {
          ...emptyExtras(),
          buy: { kind: 'free', payFor: '10', free: '2', percent: '', extraDiscount: '' },
          reminders: [{ day: addDays(ctx.today, 30), note: 'Parity reminder' }],
        },
      })),
    };
    const preview = await client.previewPurchase(draftToPreview(bill, ctx) ?? { items: [] });
    expect(preview.invoiceTotal).toBeGreaterThan(0);
    expect(billCheck(bill, ctx, preview)).toMatchObject({ missing: 0, ready: true });

    const saved = await client.addStock(draftToBulk(bill, ctx, preview));
    expect(saved.items).toHaveLength(1);
    expect(saved.vendorPurchaseInvoiceId).toBeTruthy();
    const marked = await client.markEntryEstimateConverted(
      created.id,
      saved.vendorPurchaseInvoiceId ?? '',
    );
    expect(marked.state).toBe('CONVERTED');
    const stillOpen = await client.entryEstimates('OPEN');
    expect(stillOpen.estimates.map((e) => e.id)).not.toContain(created.id);

    // The barcode list of what was saved (the server has label data, no label file).
    const codes = saved.items.map((i) => i.barcode ?? '').filter(Boolean);
    if (codes.length > 0) {
      const labels = await client.barcodeLabels(codes);
      expect(labelListText('Shop', codes, labels)).toContain(codes[0]);
    }
  });

  it('barcode labels: the server knows a seeded code by name and price', async () => {
    const { client } = await owner();
    const found = await client.search('Tata Salt', 'product-search');
    const code = found.data.find((i) => i.barcode)?.barcode ?? '';
    expect(code).not.toBe('');
    const [label] = await client.barcodeLabels([code]);
    expect(label.code).toBe(code);
    expect(label.name).toBeTruthy();
  });

  it('GSTIN lookup: answers for a well-formed and a mistyped GSTIN', async () => {
    const { client } = await owner();
    const good = await client.gstinLookup('27aapfu0939f1zv');
    expect(good).toMatchObject({ gstin: '27AAPFU0939F1ZV', valid: true, stateCode: '27' });
    expect(gstinLine(good, 'vendor')).not.toBeNull();
    const bad = await client.gstinLookup('29AAACK1234A1Z5');
    expect(bad.valid).toBe(false);
    expect(gstinLine(bad, 'vendor')).toMatchObject({ tone: 'danger', text: bad.problem });
  });

  it('credit: a charge, a dated payment with a reference and a write-off; a repeat key posts once', async () => {
    const { client } = await owner();
    const today = todayIst();
    const before = (await client.creditAccounts()).find((a) => a.partyType === 'CUSTOMER');
    expect(before).toBeTruthy();
    if (!before) return;
    const stamp = Date.now().toString(36);

    const charge = chargeRequest(
      before,
      { amount: '10', day: addDays(today, -1), note: 'Parity charge' },
      today,
      `parity-charge-${stamp}`,
    );
    expect(charge.txnDate).toBe(addDays(today, -1));
    const entry = await client.recordCharge(charge);
    const again = await client.recordCharge(charge);
    expect(again.id).toBe(entry.id);

    await client.recordDetailedSettlement({
      partyType: before.partyType,
      partyId: before.partyId,
      partyDisplayName: before.partyDisplayName,
      amount: 6,
      paymentMethod: 'UPI',
      sourceKey: `parity-pay-${stamp}`,
      ...paymentExtras('UPI', addDays(today, -1), 'UTR-PARITY', today),
    });
    await client.recordDetailedSettlement(
      writeOffRequest(
        before,
        { amount: '4', day: today, note: 'Parity write-off' },
        today,
        `parity-off-${stamp}`,
      ),
    );
    const after = (await client.creditAccounts()).find((a) => a.id === before.id);
    // +10 −6 −4: the balance is where it was, and the repeat did not add another 10.
    expect(Math.abs((after?.currentBalance ?? 0) - before.currentBalance)).toBeLessThan(0.01);
    const entries = await client.creditEntries(before.id, 0, 10);
    const texts = JSON.stringify(entries.entries);
    expect(texts).toContain('UTR-PARITY');
    expect(texts).toContain('ADJUSTMENT');
  });

  it('team: the owner reads every member, changes a role and a switch, and puts them back', async () => {
    const { client } = await owner();
    const me = await client.myAccount();
    const admin = await client.accessAdmin();
    expect(admin.members.find((m) => m.userId === me.userId)?.relationship).toBe('OWNER');
    const target = admin.members.find((m) => lockedReason(m, me.userId) === null);
    expect(target).toBeTruthy();
    if (!target) return;
    const was = String(target.role) as GivableRole;
    expect(GIVABLE_ROLES).toContain(was);

    // OWNER never leaves the phone.
    await expect(client.changeMemberRole(target.userId, 'OWNER' as GivableRole)).rejects.toThrow(
      'role not allowed',
    );
    const next = roleChoices(target)[0];
    await client.changeMemberRole(target.userId, next);
    const changed = (await client.accessAdmin()).members.find((m) => m.userId === target.userId);
    expect(changed?.role).toBe(next);
    await client.changeMemberRole(target.userId, was);

    const modules = modulesOf(target);
    const flipped = await client.saveMemberModules(target.userId, {
      ...modules,
      analytics: !modules.analytics,
    });
    expect(flipped.permissions?.modules?.analytics).toBe(!modules.analytics);
    await client.saveMemberModules(target.userId, modules);
    const restored = (await client.accessAdmin()).members.find((m) => m.userId === target.userId);
    expect(restored?.role).toBe(was);
    expect(restored ? modulesOf(restored).analytics : null).toBe(modules.analytics);
  });

  it('printed bills: read, change the footer note, put it back; numbering is read-only', async () => {
    const { client } = await owner();
    const settings = await client.invoicePrintSettings();
    expect(fieldGroups(settings.regularFields).length).toBeGreaterThan(0);
    const form = printFormOf(settings);
    const update = printUpdate(settings, { ...form, footerNote: 'Parity footer' });
    expect(update).toEqual({ footerNote: 'Parity footer' });
    const saved = await client.saveInvoicePrintSettings(update ?? {});
    expect(saved.footerNote).toBe('Parity footer');
    // A field list goes whole: the switches the phone does not show keep their value.
    const flags = { ...form.regular, showAmountInWords: form.regular.showAmountInWords !== true };
    const flagged = await client.saveInvoicePrintSettings({ regularFields: flags });
    expect(flagged.regularFields).toMatchObject(flags);
    const back = await client.saveInvoicePrintSettings({
      footerNote: settings.footerNote ?? '',
      regularFields: settings.regularFields ?? {},
    });
    expect(back.footerNote ?? '').toBe(settings.footerNote ?? '');
    expect(back.regularFields).toMatchObject(settings.regularFields ?? {});
    const series = await client.invoiceSeries();
    expect(typeof series.nextPreview).toBe('string');
  });

  it('my account: name and phone save; a wrong current password is refused in words', async () => {
    const { client } = await owner();
    const me = await client.myAccount();
    expect(me.email).toBe(process.env.SHOP_CONTRACT_EMAIL);
    const saved = await client.saveMyAccount(me.name ?? 'Owner', me.phone || '9876543210');
    expect(saved.userId).toBe(me.userId);
    const refused = await client
      .changePassword('not-the-password', 'Another#2026')
      .catch((e: unknown) => e);
    expect(isServerRefusal(refused)).toBe(true);
    console.log('[contract] wrong password refusal:', (refused as Error).message);
  });

  it('password change on a fresh account: the phone stays signed in and the new one works', async () => {
    const email = `parity.pw.${Date.now().toString(36)}@stockkart.test`;
    const answer = await transport.send<{ accessToken: string }>(
      'POST',
      `${URL_}/auth/signup`,
      {},
      {
        name: 'Parity Password',
        email,
        password: 'Staff#Demo2026',
        phone: '9811122244',
        role: 'CASHIER',
      },
    );
    const fresh = clientFor(null);
    fresh.session.token = answer.accessToken;
    await fresh.client.changePassword('Staff#Demo2026', 'Staff#Next2026');
    // The same token still works (this phone stays signed in).
    expect((await fresh.client.myAccount()).email).toBe(email);
    const again = clientFor(null);
    await again.signIn(email, 'Staff#Next2026');
    expect(again.session.token).toBeTruthy();
  });

  it('plan history, add-ons and Home numbers are read as the views expect', async () => {
    const { client } = await owner();
    expect(Array.isArray(paymentRows(await client.planPayments()))).toBe(true);
    expect(Array.isArray(addOnRows(await client.shopAddOns()))).toBe(true);
    const view = dashboardView(await client.dashboard());
    expect(view.periods.map((p) => p.key)).toEqual(['yesterday', 'week', 'month']);
    expect(view.shopNumbers.map((r) => r.key)).toContain('products');
  });

  it('a manager: Access control is refused with 403 (not a sign-out), the GSTIN lookup follows the Taxes switch', async () => {
    const manager = clientFor(SHOP);
    await manager.signIn('ravi.staff@stockkart.test', 'Staff#Demo2026');
    const access = await manager.client.shopAccess();
    expect(access.owner).toBe(false);
    const refused = await manager.client.accessAdmin().catch((e: unknown) => e);
    expect(isServerRefusal(refused) && refused.status).toBe(403);
    expect(manager.session.ended).toBe(0);
    if (access.modules?.taxes) {
      expect((await manager.client.gstinLookup('27AAPFU0939F1ZV')).valid).toBe(true);
    }
  });
});
