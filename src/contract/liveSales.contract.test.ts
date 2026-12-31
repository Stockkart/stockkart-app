/**
 * Live contract test for the wave 2 sales screens (History, returns, sell estimates, pricing,
 * count this bill): every request is built with the app's own code (`shopClient`, `returnsView`,
 * `countBill`, `pricingView`) and sent to a real inventory-api. Skipped unless `SHOP_CONTRACT_URL`
 * is set (same variables as `liveStock.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract --no-file-parallelism
 *
 * One file at a time: each file signs in, and a new sign-in of the same user ends the token the
 * other file holds ("Invalid or expired token"). It writes to that shop (a vendor bill, sales, returns, estimates, a correction, a price): point
 * it at a throwaway stack only.
 */
import { isRegistrationField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import type { CartResponse, InventoryItem } from '../api/contracts';
import { createShopClient, type PdfSource, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import { pricingStyleOf } from '../app/shopData';
import { correctionBillFields, countBillOf } from '../features/sales/countBill';
import { grantedPriceFields } from '../features/sales/pricingView';
import {
  billLotIds,
  customerReturnRequest,
  returnableLines,
  vendorReturnRequest,
  vendorReturnRows,
} from '../features/sales/returnsView';
import { phonePrinterType, shownSales } from '../features/sales/salesView';
import { paymentSplit } from '../features/sell/billController';
import {
  draftToBulk,
  draftToPreview,
  emptyDraft,
  emptyLine,
  type DraftContext,
  type StockDraft,
} from '../features/stock/stockDraft';
import { todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the sales requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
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

  async function pdfOf(source: PdfSource): Promise<{ status: number; type: string | null }> {
    const answer = await fetch(source.url, { headers: source.headers });
    await answer.arrayBuffer();
    return { status: answer.status, type: answer.headers.get('content-type') };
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

  /** A fresh batch on a fresh vendor bill; answers the bill id and the batch. */
  async function stockIn(ctx: DraftContext, name: string, count: string) {
    const stamp = Date.now().toString(36);
    const vendor = await client.createVendor({
      name: `Contract Supplier ${stamp}`,
      contactPhone: '9812345679',
      postalAddress: { stateCode: '29', city: 'Bengaluru' },
    });
    const draft: StockDraft = {
      ...emptyDraft('bill', ctx.today),
      vendor,
      invoiceNo: `W2-${stamp}`,
      payment: 'CASH',
      lines: [
        {
          ...emptyLine(ctx.fields),
          name,
          companyName: 'Contract Co',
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
    const billId = saved.vendorPurchaseInvoiceId ?? '';
    expect(billId).toBeTruthy();
    const found = await client.search(name, 'product-search');
    return { billId, invoiceNo: draft.invoiceNo, lot: found.data[0] as InventoryItem };
  }

  /** A paid sale of `qty` of `lot`, the way the Sell tab pays. */
  async function sell(lot: InventoryItem, qty: number): Promise<CartResponse> {
    let bill = await client.createBill({ businessType: vertical });
    bill = await client.changeBill({
      businessType: vertical,
      purchaseId: bill.purchaseId,
      items: [{ id: lot.id, quantity: qty }],
      customerName: 'Contract Buyer',
      customerPhone: '9812345670',
    });
    await client.setBillStatus({
      purchaseId: bill.purchaseId,
      status: 'PENDING',
      paymentMethod: 'CASH',
    });
    const paid = await client.setBillStatus({
      purchaseId: bill.purchaseId,
      status: 'COMPLETED',
      paymentMethod: 'CASH',
      ...paymentSplit('CASH', Number(bill.grandTotal) || 0),
    });
    return { ...bill, ...paid };
  }

  it('a vendor bill: find it, open its batches, count it, return to vendor, debit note PDF', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const { billId, invoiceNo } = await stockIn(ctx, `Contract Return Noodles ${stamp}`, '12');

    const page = await client.vendorBills(invoiceNo);
    expect(page.invoices.map((b) => b.id)).toContain(billId);
    const bill = await client.vendorBill(billId);
    const ids = billLotIds(bill);
    expect(ids).toHaveLength(1);
    const lots = await client.lotsByIds(ids);
    // The by-ids answer has no batch id; its lotId is the stock-in lot (the bill).
    expect(lots[0].inventoryId).toBe(ids[0]);
    expect(lots[0].lotId).toBe(billId);

    const counted = countBillOf(bill, lots);
    const correction = await client.createCorrection({
      note: 'contract count of a bill',
      lines: [{ inventoryId: counted.items[0].id, requestedCurrentCount: 11 }],
      ...correctionBillFields(counted),
    });
    expect(correction.lines[0].status).toBe('PENDING');
    const rejected = await client.rejectCorrectionLine(correction.id, correction.lines[0].lineId);
    expect(rejected.lines[0].status).toBe('REJECTED');

    const rows = vendorReturnRows(bill, lots);
    expect(rows[0].max).toBe(12);
    const request = vendorReturnRequest(bill, rows, { [rows[0].key]: 2 }, 'CREDIT', 'contract');
    expect(request).not.toBeNull();
    const done = await client.returnToVendor(request!);
    expect(done.returnAmount).toBeGreaterThan(0);
    expect(done.supplierCreditNoteNo).toBeTruthy();
    const after = await client.lotsByIds(ids);
    expect(after[0].currentCount).toBe(10);

    const tooMany = await refusal(
      client.returnToVendor({
        ...request!,
        items: [{ inventoryId: rows[0].key, baseQuantityReturned: 999 }],
      }),
    );
    expect(tooMany).toMatch(/at most 10/i);

    const returns = await client.vendorReturns();
    expect(returns.returns.map((r) => r.returnId)).toContain(done.returnId);
    const note = await pdfOf(client.debitNotePdf(done.returnId, 'NORMAL'));
    expect(note).toEqual({ status: 200, type: expect.stringContaining('application/pdf') });
  });

  it('a sale: History finds it, invoice PDF in the phone layout, return to customer', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const { lot } = await stockIn(ctx, `Contract Sold Salt ${stamp}`, '10');
    const paid = await sell(lot, 3);
    expect(paid.invoiceNo).toBeTruthy();

    const found = await client.sales({ invoiceNo: paid.invoiceNo ?? '' });
    const sale = shownSales(found.purchases).find((s) => s.purchaseId === paid.purchaseId);
    expect(sale).toBeTruthy();
    expect(sale!.status).toBe('COMPLETED');
    const byName = await client.sales({ customer: 'Contract Buyer' });
    expect(byName.purchases.some((s) => s.purchaseId === paid.purchaseId)).toBe(true);
    const today = await client.sales({ from: todayIst(), to: todayIst() });
    expect(today.page).toBe(1);

    const printer = phonePrinterType(await client.invoiceSettings());
    expect(['NORMAL', 'THERMAL_3INCH']).toContain(printer);
    for (const layout of ['THERMAL_3INCH', 'NORMAL'] as const) {
      const invoice = await pdfOf(client.invoicePdf(sale!.purchaseId, layout));
      expect(invoice).toEqual({ status: 200, type: expect.stringContaining('application/pdf') });
    }

    const lines = returnableLines(sale!, []);
    const first = customerReturnRequest(sale!, lines, { [lines[0].key]: 1 }, 'CASH', '');
    const refund = await client.returnToCustomer(first!);
    expect(refund.refundAmount).toBeGreaterThan(0);
    expect(refund.creditNoteNo).toBeTruthy();

    const earlier = await client.customerReturns({ invoiceNo: sale!.invoiceNo ?? '' });
    expect(earlier.refunds.map((r) => r.refundId)).toContain(refund.refundId);
    const left = returnableLines(sale!, earlier.refunds);
    expect(left[0].max).toBe(2);

    const tooMany = await refusal(
      client.returnToCustomer({ ...first!, items: [{ ...first!.items[0], quantity: 3 }] }),
    );
    expect(tooMany).toMatch(/exceeds/i);
    const note = await pdfOf(client.creditNotePdf(refund.refundId, printer));
    expect(note).toEqual({ status: 200, type: expect.stringContaining('application/pdf') });
  });

  it('a sell estimate: create, add through the cart, list, lock, share, turn into a bill', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const { lot } = await stockIn(ctx, `Contract Quote Tea ${stamp}`, '10');
    const created = await client.createSellEstimate({ businessType: vertical });
    expect(created.estimateState).toBe('OPEN');
    expect(created.estimateNo).toBeTruthy();
    const id = created.purchaseId;

    const changed = await client.changeBill({
      businessType: vertical,
      purchaseId: id,
      items: [{ id: lot.id, quantity: 1 }],
      customerName: 'Contract Quote',
    });
    expect(changed.items).toHaveLength(1);
    await client.changeBill({
      businessType: vertical,
      purchaseId: id,
      items: [{ id: lot.id, quantity: 1 }],
    });
    const read = await client.sellEstimate(id);
    expect(read.items[0].quantity).toBe(2);
    expect(read.status).toBe('CREATED');

    const open = await client.sellEstimates('OPEN', created.estimateNo ?? '');
    expect(open.estimates.map((e) => e.purchaseId)).toContain(id);
    expect((await pdfOf(client.invoicePdf(id, 'NORMAL'))).status).toBe(400);

    const locked = await client.lockSellEstimate(id);
    expect(locked.estimateState).toBe('LOCKED');
    expect(
      await refusal(
        client.changeBill({
          businessType: vertical,
          purchaseId: id,
          items: [{ id: lot.id, quantity: 1 }],
        }),
      ),
    ).toMatch(/LOCKED/);
    const pdf = await pdfOf(client.invoicePdf(id, 'THERMAL_3INCH'));
    expect(pdf).toEqual({ status: 200, type: expect.stringContaining('application/pdf') });

    const converted = await client.convertSellEstimate(id);
    expect(converted.salePurchaseId).toBeTruthy();
    const sale = await client.bill(converted.salePurchaseId);
    expect(sale.status).toBe('CREATED');
    expect(sale.items).toHaveLength(1);
    await client.discardBill(converted.salePurchaseId);

    const thrown = await client.createSellEstimate({ businessType: vertical });
    await client.discardSellEstimate(thrown.purchaseId);
    const all = await client.sellEstimates(null);
    expect(all.estimates.map((e) => e.purchaseId)).not.toContain(thrown.purchaseId);
  });

  it('pricing: the owner changes the selling price and the batch answers it', async () => {
    const ctx = await context();
    const access = await client.shopAccess();
    expect(grantedPriceFields(access)).toContain('priceToRetail');
    const stamp = Date.now().toString(36);
    const { lot } = await stockIn(ctx, `Contract Priced Soap ${stamp}`, '5');
    expect(lot.pricingId).toBeTruthy();
    const answer = await client.updatePrices(lot.id, { priceToRetail: 24, maximumRetailPrice: 31 });
    expect(answer.priceToRetail).toBe(24);
    expect(answer.maximumRetailPrice).toBe(31);
    const after = await client.inventoryItem(lot.id);
    expect(after.priceToRetail).toBe(24);
    console.log('[contract] after price edit', {
      priceToRetail: answer.priceToRetail,
      sellingPrice: answer.sellingPrice,
    });
  });
});
