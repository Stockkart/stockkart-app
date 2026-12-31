import { describe, expect, it, vi } from 'vitest';

import { createSalesCalls } from './salesCalls';

function setup(answer: unknown = null) {
  const call = vi.fn(async () => answer);
  const calls = createSalesCalls({ call: call as never });
  return { call, calls };
}

describe('salesCalls', () => {
  it('reads the open bills out of their wrapper', async () => {
    const { call, calls } = setup({ quotations: [{ purchaseId: 'p1' }] });
    await expect(calls.openBills()).resolves.toEqual([{ purchaseId: 'p1' }]);
    expect(call).toHaveBeenCalledWith('GET', '/cart/quotations');
    await expect(setup(null).calls.openBills()).resolves.toEqual([]);
  });

  it('sets charges and asks the change to give back', async () => {
    const { call, calls } = setup({ changeReturned: 46 });
    await calls.setBillCharges({ purchaseId: 'p1', deliveryCharge: 40 });
    expect(call).toHaveBeenLastCalledWith('PUT', '/cart/charges', {
      purchaseId: 'p1',
      deliveryCharge: 40,
    });
    await expect(calls.cashChange(54, 100)).resolves.toBe(46);
    expect(call).toHaveBeenLastCalledWith('POST', '/cart/cash-change', {
      cashDue: 54,
      cashReceived: 100,
    });
    await expect(setup({}).calls.cashChange(54, 54)).resolves.toBeNull();
  });

  it('reads and patches a batch pricing by its id', async () => {
    const { call, calls } = setup({});
    await calls.pricing('pr/1');
    expect(call).toHaveBeenLastCalledWith('GET', '/pricing/pr%2F1');
    await calls.updatePricing('pr1', { defaultRate: 'Wholesale' });
    expect(call).toHaveBeenLastCalledWith('PATCH', '/pricing/pr1', { defaultRate: 'Wholesale' });
  });

  it('previews and saves a purchase bill correction', async () => {
    const { call, calls } = setup({});
    const request = { roundOff: -0.5, reason: 'As on the paper bill' };
    await calls.previewVendorBillAmend('vb1', request);
    expect(call).toHaveBeenLastCalledWith(
      'POST',
      '/vendor-purchase-invoices/vb1/amend-preview',
      request,
    );
    await calls.amendVendorBill('vb1', request);
    expect(call).toHaveBeenLastCalledWith('PATCH', '/vendor-purchase-invoices/vb1', request);
  });
});
