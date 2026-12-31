/**
 * Live contract test for the parity pass on selling, sell estimates, returns and pricing: every
 * request is built with the app's own code (`billController`, `estimateBill`, `returnsView`,
 * `pricingView`, `amendView`, `salesCalls`) and sent to a real inventory-api. Skipped unless
 * `SHOP_CONTRACT_URL` is set (same variables as `liveSales.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract/liveParitySales.contract.test.ts \
 *     --no-file-parallelism
 *
 * One file at a time (a new sign-in ends the same user's other tokens). It writes to that shop
 * (a vendor bill, sales, an estimate, a return, a rate, a bill correction): a throwaway stack
 * only. The estimate-only case needs the stock `~/shop-test/seed_par_sales.py` adds (a product
 * taken in both without and with a vendor's GST bill).
 */
import { isRegistrationField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../api/contracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import { pricingStyleOf } from '../app/shopData';
import { amendFormOf, amendRequestFrom, changedFigures } from '../features/sales/amendView';
import { defaultChoices, loadBillCheck, makeBill } from '../features/sales/estimateBill';
import { removeRatePatch, taxChanges, withRate } from '../features/sales/pricingView';
import {
  aboutCustomerReturn,
  customerReturnRequest,
  refundTender,
  returnableLines,
} from '../features/sales/returnsView';
import { shownSales } from '../features/sales/salesView';
import { createBillController, lineFree } from '../features/sell/billController';
import { payPlan } from '../features/sell/payView';
import { chargesFrom, heldBills, lineEditFrom, lineFormOf } from '../features/sell/sellView';
import {
  draftToBulk,
  draftToPreview,
  emptyDraft,
  emptyLine,
  type DraftContext,
  type StockDraft,
} from '../features/stock/stockDraft';
import { todayIst } from '../lib/today';
import { createSessionStore, memoryStorage } from '../state/sessionStore';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

/** The product `seed_par_sales.py` took in twice: without a GST bill, and with one. */
const JAGGERY_BARCODE = '2900000000024';

function only<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing value');
  return value;
}

live('inventory-api takes the parity sales requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? '';
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  let vertical = 'grocery';

  async function context(): Promise<DraftContext> {
    if (!token) {
      const login = await client.login({
        email: process.env.SHOP_CONTRACT_EMAIL ?? '',
        password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
      });
      token = login.accessToken;
    }
    const [capabilities, schema, units] = await Promise.all([
      client.shopCapabilities(),
      client.shopSchemaFull(),
      client.packagingUnits(),
    ]);
    vertical = schema.verticalId;
    return {
      pricing: pricingStyleOf(capabilities),
      fields: (schema.entities?.inventory?.fields ?? []).filter(isRegistrationField),
      units,
      businessType: schema.verticalId.toUpperCase(),
      today: todayIst(),
    };
  }

  async function refusal(work: Promise<unknown>): Promise<string> {
    try {
      await work;
    } catch (error) {
      if (isServerRefusal(error)) return error.message;
      throw error;
    }
    throw new Error('the server took it');
  }

  /** A fresh batch on a fresh vendor bill with GST; answers the bill id and the batch. */
  async function stockIn(ctx: DraftContext, name: string, count: string) {
    const stamp = Date.now().toString(36);
    const vendor = await client.createVendor({
      name: `Parity Supplier ${stamp}`,
      contactPhone: '9812345679',
      postalAddress: { stateCode: '29', city: 'Bengaluru' },
    });
    const draft: StockDraft = {
      ...emptyDraft('bill', ctx.today),
      vendor,
      invoiceNo: `PAR-${stamp}`,
      payment: 'CASH',
      lines: [
        {
          ...emptyLine(ctx.fields),
          name,
          companyName: 'Parity Co',
          count,
          baseUnit: 'PCS',
          cost: '20',
          selling: '25',
          ptr: '23',
          mrp: '30',
          hsn: '1902',
          gstRate: '5',
        },
      ],
    };
    const preview = await client.previewPurchase(draftToPreview(draft, ctx) ?? { items: [] });
    const saved = await client.addStock(draftToBulk(draft, ctx, preview));
    const found = await client.search(name, 'product-search');
    return { billId: saved.vendorPurchaseInvoiceId ?? '', lot: only(found.data[0]) };
  }

  function controller() {
    return createBillController({
      client,
      store: createSessionStore(memoryStorage()),
      shopId,
      businessType: vertical,
    });
  }

  it('a bill line takes a price, a discount and free items; charges; held bills; a split payment', async () => {
    const ctx = await context();
    const { lot } = await stockIn(ctx, `Parity Rusk ${Date.now().toString(36)}`, '40');
    const bill = controller();
    await bill.add(lot);
    for (let i = 0; i < 5; i += 1) await bill.change(only(bill.state().bill?.items[0]), 1);
    const line = () => only(bill.state().bill?.items[0]);
    expect(line().quantity).toBe(6);

    // Price and discount in one request, as the line sheet sends them.
    const priced = lineEditFrom(line(), { ...lineFormOf(line()), price: '24', discount: '10' });
    await bill.editLine(line(), only(priced.edit));
    expect(line().priceToRetail).toBe(24);
    expect(line().saleAdditionalDiscount).toBe(10);
    const discounted = Number(bill.state().bill?.grandTotal);

    // "For every 5, give 1 free", then off again.
    const withFree = lineEditFrom(line(), { ...lineFormOf(line()), payFor: '5', free: '1' });
    await bill.editLine(line(), only(withFree.edit));
    expect(lineFree(line())).toEqual({ payFor: 5, free: 1 });
    expect(Number(bill.state().bill?.grandTotal)).toBeLessThan(discounted);
    const cleared = lineEditFrom(line(), {
      ...lineFormOf(line()),
      discount: '',
      payFor: '',
      free: '',
    });
    await bill.editLine(line(), only(cleared.edit));
    expect(lineFree(line())).toBeNull();
    expect(Number(line().saleAdditionalDiscount) || 0).toBe(0);

    // Delivery charge on, then the server's total carries it.
    const before = Number(bill.state().bill?.grandTotal);
    const charges = chargesFrom(only(bill.state().bill), { delivery: '40', other: '' });
    await bill.setCharges(only(charges.charges));
    expect(bill.state().bill?.deliveryCharge).toBe(40);
    expect(Number(bill.state().bill?.grandTotal)).toBeGreaterThan(before);

    // Held: the bill stays open on the server and is taken up again.
    const id = only(bill.state().bill).purchaseId;
    await bill.hold();
    expect(bill.state().bill).toBeNull();
    const held = heldBills(await client.openBills(), null);
    expect(held.some((b) => b.purchaseId === id)).toBe(true);
    await bill.open(id);
    expect(bill.state().bill?.purchaseId).toBe(id);

    // Cash + UPI: one amount typed, the rest fills in; the change is the server's.
    const total = Number(bill.state().bill?.grandTotal);
    const plan = payPlan({
      first: 'CASH',
      second: 'ONLINE',
      total,
      firstText: '50',
      receivedText: '100',
    });
    expect(plan.problems).toEqual({});
    expect(plan.method).toBe('CASH_ONLINE');
    expect(await client.cashChange(50, 100)).toBe(50);
    const paid = await bill.pay(plan.method, {
      amounts: plan.amounts,
      ...(plan.cashReceived !== undefined ? { cashReceived: plan.cashReceived } : {}),
    });
    expect(paid.status).toBe('COMPLETED');
    expect(paid.invoiceNo).toBeTruthy();
    expect(paid.paymentMethod).toBe('CASH_ONLINE');
    expect(paid.changeReturned).toBe(50);
    expect((await client.openBills()).some((b) => b.purchaseId === id)).toBe(false);
  });

  it('an estimate with nothing in the way becomes a GST bill in one step, without a lock', async () => {
    const ctx = await context();
    const { lot } = await stockIn(ctx, `Parity Khari ${Date.now().toString(36)}`, '5');
    const estimate = await client.createSellEstimate({
      businessType: vertical,
      customerName: 'Parity Quote',
    });
    await client.changeBill({
      businessType: vertical,
      purchaseId: estimate.purchaseId,
      items: [{ id: lot.id, quantity: 5 }],
    });
    // An estimate holds its stock: the server refuses another bill the same units, so a shortage
    // at conversion needs the stock to have gone some other way (a correction, a vendor return).
    const other = await client.createBill({ businessType: vertical });
    expect(
      await refusal(
        client.changeBill({
          businessType: vertical,
          purchaseId: other.purchaseId,
          items: [{ id: lot.id, quantity: 1 }],
        }),
      ),
    ).toMatch(/Insufficient stock/);
    await client.discardBill(other.purchaseId);

    const { estimate: fresh, check } = await loadBillCheck(client, estimate.purchaseId);
    expect(check.clear).toBe(true);
    // Open, never locked: the server converts it as it is.
    expect(fresh.estimateState).toBe('OPEN');
    const saleId = await makeBill(client, fresh, check, defaultChoices(check), vertical);
    expect((await client.sellEstimate(estimate.purchaseId)).estimateState).toBe('CONVERTED');
    const bill = controller();
    await bill.open(saleId);
    expect(bill.state().bill?.items.map((l) => l.quantity)).toEqual([5]);
    expect(bill.state().bill?.sourceEstimateId).toBe(estimate.purchaseId);
    const paid = await bill.pay('ONLINE');
    expect(paid.status).toBe('COMPLETED');
    expect(paid.invoiceNo).toBeTruthy();
  });

  it('estimate-only stock: the server refuses the conversion, and billed stock makes the bill', async () => {
    await context();
    const found = (await client.search(JAGGERY_BARCODE, 'scan-sell')).data;
    const basic = only(found.find((i: InventoryItem) => i.sellRestriction === 'ESTIMATE_ONLY'));
    const estimate = await client.createSellEstimate({
      businessType: vertical,
      customerName: 'Parity Kirana',
    });
    await client.changeBill({
      businessType: vertical,
      purchaseId: estimate.purchaseId,
      items: [{ id: basic.id, quantity: 2 }],
    });
    expect(await refusal(client.convertSellEstimate(estimate.purchaseId))).toMatch(
      /cannot convert to invoice/i,
    );
    const { estimate: fresh, check } = await loadBillCheck(client, estimate.purchaseId);
    expect(check.needsNewBill).toBe(true);
    const row = only(check.lines[0]);
    expect(row.problem).toBe('estimateOnly');
    expect(only(row.billed).id).not.toBe(basic.id);
    const saleId = await makeBill(client, fresh, check, defaultChoices(check), vertical);
    const bill = controller();
    await bill.open(saleId);
    const line = only(bill.state().bill?.items[0]);
    expect(line.inventoryId).toBe(only(row.billed).id);
    expect(line.quantity).toBe(2);
    expect(bill.state().bill?.billingMode).toBe('REGULAR');
    expect(bill.state().bill?.customerName).toBe('Parity Kirana');
    const paid = await bill.pay('CASH');
    expect(paid.invoiceNo).toBeTruthy();
    // The estimate is untouched; it is thrown away here so runs do not pile up.
    expect((await client.sellEstimate(estimate.purchaseId)).estimateState).toBe('OPEN');
    await client.discardSellEstimate(estimate.purchaseId);
  });

  it('a refund goes back two ways and the server keeps the shares', async () => {
    const ctx = await context();
    const { lot } = await stockIn(ctx, `Parity Mathri ${Date.now().toString(36)}`, '10');
    const customer = only(((await client.customers('Meena')).data ?? []).find((c) => !c.isGeneral));
    const bill = controller();
    await bill.add(lot);
    await bill.change(only(bill.state().bill?.items[0]), 1);
    await bill.setCustomer({ customerId: customer.customerId, name: customer.name ?? '' });
    const paid = await bill.pay('CASH');
    const sale = only(
      shownSales((await client.sales({ invoiceNo: only(paid.invoiceNo) })).purchases).find(
        (s) => s.purchaseId === paid.purchaseId,
      ),
    );
    const lines = returnableLines(sale, []);
    const quantities = { [only(lines[0]).key]: 2 };
    const about = aboutCustomerReturn(lines, quantities);
    expect(about).toBeGreaterThan(0);
    const tender = only(refundTender('CASH', { second: 'CREDIT', firstText: '10' }, about));
    expect(tender.paymentMethod).toBe('CREDIT_CASH');
    const request = only(
      customerReturnRequest(sale, lines, quantities, 'CASH', 'Parity test', tender),
    );
    const done = await client.returnToCustomer(request);
    expect(done.refundAmount).toBeGreaterThan(0);
    expect(done.creditNoteNo).toBeTruthy();
  });

  it('pricing: a rate is added, made the default and removed; the sale discount is set and cleared', async () => {
    const ctx = await context();
    const { lot } = await stockIn(ctx, `Parity Sev ${Date.now().toString(36)}`, '5');
    const pricingId = only(lot.pricingId);
    const start = await client.pricing(pricingId);
    expect(start.defaultRateOptions).toContain('priceToRetail');

    const added = withRate(start.rates ?? [], null, 'Wholesale', '21.5');
    const withIt = await client.updatePricing(pricingId, { rates: only(added.rates) });
    expect(withIt.rates?.map((r) => [r.name, r.price])).toEqual([['Wholesale', 21.5]]);
    expect(withIt.defaultRateOptions).toContain('Wholesale');
    const asDefault = await client.updatePricing(pricingId, { defaultRate: 'Wholesale' });
    expect(asDefault.sellingPrice).toBe(21.5);
    // A rate that bills use cannot simply vanish: back to the selling price first.
    await client.updatePricing(pricingId, { defaultRate: 'priceToRetail' });
    const without = await client.updatePricing(
      pricingId,
      removeRatePatch({ rates: withIt.rates, defaultRate: 'priceToRetail' }, 0),
    );
    expect(without.rates ?? []).toEqual([]);

    // GST 5% → 12% as two halves, and a sale discount, in one `PUT /inventory/{id}`.
    const may = { gst: true, discount: true };
    const set = taxChanges(lot, { gst: 12, discount: '4' }, may);
    expect(set.update).toEqual({ sgst: '6', cgst: '6', saleAdditionalDiscount: 4 });
    await client.updatePrices(lot.id, set.update);
    const after = only((await client.lotsByIds([lot.id]))[0]);
    expect([after.sgst, after.cgst, after.saleAdditionalDiscount]).toEqual(['6', '6', 4]);
    const clear = taxChanges(
      { sgst: '6', cgst: '6', saleAdditionalDiscount: 4 },
      { gst: 12, discount: '' },
      may,
    );
    expect(clear.update).toEqual({ clearFields: ['saleAdditionalDiscount'] });
    await client.updatePrices(lot.id, clear.update);
    expect(only((await client.lotsByIds([lot.id]))[0]).saleAdditionalDiscount ?? null).toBeNull();
  });

  it('a purchase bill is corrected after the server shows what changes', async () => {
    const ctx = await context();
    const { billId } = await stockIn(ctx, `Parity Chikki ${Date.now().toString(36)}`, '4');
    const bill = await client.vendorBill(billId);
    const form = { ...amendFormOf(bill), shippingCharge: '50', reason: 'Freight was left out' };
    const { request } = amendRequestFrom(bill, form);
    const preview = await client.previewVendorBillAmend(billId, only(request));
    const figures = changedFigures(preview);
    expect(figures.map((f) => f.key)).toContain('invoiceTotal');
    const total = only(figures.find((f) => f.key === 'invoiceTotal'));
    expect(total.after).toBeGreaterThan(total.before);
    // The preview saved nothing.
    expect((await client.vendorBill(billId)).invoiceTotal).toBe(bill.invoiceTotal);
    const amended = await client.amendVendorBill(billId, only(request));
    expect(amended.shippingCharge).toBe(50);
    expect(amended.invoiceTotal).toBe(total.after);
    expect(amended.amendmentReason).toBe('Freight was left out');
    // A reason is required by the server too.
    expect(
      await refusal(client.amendVendorBill(billId, { shippingCharge: 60, reason: '' })),
    ).toMatch(/reason/i);
  });
});
