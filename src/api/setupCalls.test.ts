import { describe, expect, it, vi } from 'vitest';

import type { GivableRole } from './setupContracts';
import { createShopClient } from './shopClient';
import type { Transport } from './transport';

interface Sent {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

const SHOP = 'aaaaaaaaaaaaaaaaaaaaaaaa';

function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const transport: Transport = {
    async send<T>(method: string, url: string, headers: Record<string, string>, body: unknown) {
      const call = { method, url, headers, body };
      sent.push(call);
      return answer(call) as T;
    },
  };
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => 'tok',
    shopId: () => SHOP,
    onSessionEnded: vi.fn(),
  });
  const paths = () =>
    sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`);
  return { client, sent, paths };
}

describe('parity set-up calls', () => {
  it('a role change sends Cashier, Manager or Admin, and nothing else ever leaves the phone', async () => {
    const { client, sent, paths } = setup();
    await client.changeMemberRole('u2', 'MANAGER');
    expect(paths()).toEqual([`PATCH /shops/${SHOP}/users/u2`]);
    expect(sent[0].body).toEqual({ role: 'MANAGER' });
    for (const role of ['OWNER', 'WORKER', 'SUPER_USER', 'owner']) {
      await expect(client.changeMemberRole('u2', role as GivableRole)).rejects.toThrow(
        'role not allowed',
      );
    }
    expect(sent).toHaveLength(1);
  });

  it('access control reads and writes under the shop in the path', async () => {
    const { client, sent, paths } = setup((s) =>
      s.method === 'GET' ? { productSearchEditMode: 'PERMISSION_BASED', members: null } : {},
    );
    expect(await client.accessAdmin()).toEqual({
      productSearchEditMode: 'PERMISSION_BASED',
      members: [],
    });
    await client.saveMemberModules('u2', { analytics: true, hr: false });
    expect(paths()).toEqual([`GET /shops/${SHOP}/rbac`, `PATCH /shops/${SHOP}/rbac/members/u2`]);
    expect(sent[1].body).toEqual({ modules: { analytics: true, hr: false } });
  });

  it('a GSTIN is looked up upper-cased; credit entries go to their two endpoints', async () => {
    const { client, paths, sent } = setup();
    await client.gstinLookup(' 29abcde1234f1zw ');
    const party = { partyType: 'CUSTOMER' as const, partyId: 'c1', partyDisplayName: 'Meena' };
    await client.recordCharge({ ...party, amount: 10, sourceKey: 'k' });
    await client.recordDetailedSettlement({
      ...party,
      amount: 10,
      paymentMethod: 'ADJUSTMENT',
      txnDate: '2026-12-30',
    });
    expect(paths()).toEqual([
      'GET /taxation/gstin/29ABCDE1234F1ZW',
      'POST /credit/charge',
      'POST /credit/settlement',
    ]);
    expect(sent[2].body).toMatchObject({ paymentMethod: 'ADJUSTMENT', txnDate: '2026-12-30' });
  });

  it('print settings never send branding, and only what was given', async () => {
    const { client, sent } = setup();
    await client.saveInvoicePrintSettings({
      footerNote: '',
      regularFields: { showShopPhone: false },
      ...({ branding: { logo: {} } } as object),
    });
    expect(sent[0].method).toBe('PUT');
    expect(sent[0].body).toEqual({ footerNote: '', regularFields: { showShopPhone: false } });
  });

  it('my account, password, plan history and the receipt file', async () => {
    const { client, paths, sent } = setup((s) => (s.method === 'GET' ? null : {}));
    await client.saveMyAccount(' Rakesh ', ' 9812345678 ');
    await client.changePassword('old', 'new-password');
    expect(await client.planPayments()).toEqual([]);
    expect(await client.shopAddOns()).toEqual([]);
    expect(paths()).toEqual([
      'PUT /users/me/profile',
      'POST /auth/change-password',
      'GET /plans/shop/transactions',
      'GET /plans/shop/addons',
    ]);
    expect(sent[0].body).toEqual({ name: 'Rakesh', phone: '9812345678' });
    expect(sent[1].body).toEqual({ currentPassword: 'old', password: 'new-password' });
    expect(client.planReceiptPdf('ord 1')).toEqual({
      url: 'https://api.test/api/v1/plans/orders/ord%201/receipt',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': SHOP, Accept: 'application/pdf' },
    });
  });

  it('labels: each code once, none asked for an empty list', async () => {
    const { client, sent } = setup(() => ({ labels: [{ code: 'A1', name: 'Maggi' }] }));
    expect(await client.barcodeLabels([])).toEqual([]);
    expect(sent).toHaveLength(0);
    expect(await client.barcodeLabels(['A1', ' A1 ', 'B2'])).toEqual([
      { code: 'A1', name: 'Maggi' },
    ]);
    expect(sent[0].body).toEqual({ codes: ['A1', 'B2'] });
  });
});
