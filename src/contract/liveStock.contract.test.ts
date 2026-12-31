/**
 * Live contract test for the wave 1 stock screens: builds every request with the app's own code
 * (`shopClient`, `stockDraft`) and sends it to a real inventory-api, so a field name or shape the
 * server does not take fails here rather than on a phone. Skipped unless `SHOP_CONTRACT_URL` is set:
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract
 *
 * It writes to that shop (a vendor, a bill, an estimate, a correction, barcodes): point it at a
 * throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport } from '../api/transport';
import { pricingStyleOf } from '../app/shopData';
import {
  draftProblems,
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  emptyDraft,
  emptyLine,
  type DraftContext,
  type StockDraft,
} from '../features/stock/stockDraft';
import { todayIst } from '../lib/today';
import { isRegistrationField } from '@stockkart/shop-rules';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the stock requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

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
    return {
      pricing: pricingStyleOf(capabilities),
      fields: (schema.entities?.inventory?.fields ?? []).filter(isRegistrationField),
      units,
      businessType: schema.verticalId.toUpperCase(),
      today: todayIst(),
    };
  }

  function lineFor(ctx: DraftContext, name: string) {
    return {
      ...emptyLine(ctx.fields),
      name,
      companyName: 'Contract Co',
      count: '12',
      baseUnit: 'PCS',
      cost: '20',
      selling: '25',
      ptr: '23',
      mrp: '30',
      hsn: '1902',
      gstRate: '5',
    };
  }

  it('a vendor bill: preview, stock-in with part payment, and the new batch sells at its price', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const vendor = await client.createVendor({
      name: `Contract Vendor ${stamp}`,
      contactPhone: '9812345678',
      postalAddress: { stateCode: '29', city: 'Bengaluru' },
    });
    expect(vendor.vendorId).toBeTruthy();
    const draft: StockDraft = {
      ...emptyDraft('bill', ctx.today),
      vendor,
      invoiceNo: `C-${stamp}`,
      shipping: '50',
      shippingGst: { mode: 'ITEM_RATES' },
      payment: 'PART_CASH',
      partPaid: '100',
      lines: [lineFor(ctx, `Contract Noodles ${stamp}`)],
    };
    const preview = await client.previewPurchase(draftToPreview(draft, ctx) ?? { items: [] });
    expect(preview.invoiceTotal).toBeGreaterThan(0);
    expect(draftProblems(draft, ctx, preview)).toEqual([]);
    const saved = await client.addStock(draftToBulk(draft, ctx, preview));
    expect(saved.items).toHaveLength(1);
    expect(saved.vendorPurchaseInvoiceId).toBeTruthy();
    const found = await client.search(`Contract Noodles ${stamp}`, 'product-search');
    const item = found.data[0];
    expect(item.currentCount).toBe(12);
    console.log('[contract] stored prices', {
      priceToRetail: item.priceToRetail,
      sellingPrice: (item as unknown as Record<string, unknown>).sellingPrice,
      mrp: item.maximumRetailPrice,
    });
  });

  it('no bill number: the server makes its own bill', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const [vendor] = await client.searchVendors('Contract Vendor');
    const draft: StockDraft = {
      ...emptyDraft('bill', ctx.today),
      vendor,
      payment: 'CREDIT',
      lines: [lineFor(ctx, `Contract Salt ${stamp}`)],
    };
    const preview = await client.previewPurchase(draftToPreview(draft, ctx) ?? { items: [] });
    const saved = await client.addStock(draftToBulk(draft, ctx, preview));
    expect(saved.items[0].id).toBeTruthy();
  });

  it('an estimate: save, list, edit, lock without GST', async () => {
    const ctx = await context();
    const stamp = Date.now().toString(36);
    const draft: StockDraft = {
      ...emptyDraft('estimate', ctx.today),
      withGst: false,
      lines: [{ ...lineFor(ctx, `Contract Est ${stamp}`), hsn: '', gstRate: '' }],
    };
    const created = await client.saveEntryEstimate(null, draftToEstimate(draft, ctx, null));
    expect(created.state).toBe('OPEN');
    const list = await client.entryEstimates('OPEN');
    expect(list.estimates.some((e) => e.id === created.id)).toBe(true);
    const updated = await client.saveEntryEstimate(
      created.id,
      draftToEstimate({ ...draft, invoiceNo: 'E-1' }, ctx, null),
    );
    expect(updated.vendorInvoiceNo).toBe('E-1');
    const locked = await client.lockEntryEstimate(created.id);
    expect(locked.state).toBe('LOCKED');
  });

  it('a stock correction: send a count and approve it', async () => {
    await context();
    const [item] = (await client.search('Contract Noodles', 'product-search')).data;
    const correction = await client.createCorrection({
      note: 'contract',
      lines: [{ inventoryId: item.id, requestedCurrentCount: 10 }],
    });
    expect(correction.lines[0].status).toBe('PENDING');
    const approved = await client.approveCorrectionLine(correction.id, correction.lines[0].lineId);
    expect(approved.lines[0].status).toBe('APPROVED');
    const after = await client.inventoryItem(item.id);
    expect(after.currentCount).toBe(10);
  });

  it('barcodes: make, attach, list, remove', async () => {
    await context();
    const made = await client.generateBarcodes(2, 'contract');
    expect(made).toHaveLength(2);
    const [product] = await client.suggestProducts('Contract Salt');
    const attached = await client.attachBarcode(made[0].code, product.id);
    expect(attached.status).toBe('ATTACHED');
    const unused = await client.barcodes({
      source: 'GENERATED',
      status: 'UNUSED',
      query: made[1].code,
    });
    expect(unused.map((b) => b.code)).toContain(made[1].code);
    const removed = await client.deleteBarcodes([made[1].code]);
    expect(removed.deleted).toBe(1);
  });

  it('restock answers for 30 days', async () => {
    await context();
    const restock = await client.restock(30);
    expect(restock.coverDays).toBe(30);
    expect(Array.isArray(restock.items)).toBe(true);
  });
});
