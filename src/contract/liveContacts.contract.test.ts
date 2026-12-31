/**
 * Live contract test for the wave 3 screens (customers, vendors and paying them, reminders, low
 * stock): builds every request with the app's own code (`shopClient`, `contactsView`,
 * `reminderView`) and sends it to a real inventory-api. Skipped unless `SHOP_CONTRACT_URL` is set:
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract
 *
 * It writes to that shop (a customer, a vendor and a payment to it, reminders, an alert level it
 * puts back): point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import {
  customerCreateBody,
  customerFormOf,
  customerUpdateBody,
  owedVendors,
  vendorCreateBody,
  vendorFormOf,
  vendorPayAccount,
  vendorUpdateBody,
} from '../features/contacts/contactsView';
import {
  createReminderBody,
  filterReminders,
  reminderFormOf,
  remindAgainAt,
  scanLowStock,
  updateReminderBody,
} from '../features/reminders/reminderView';
import type { CreateVendorRequest } from '../api/contracts';
import { attemptId } from '../lib/ids';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the contacts and reminders requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

  async function signIn() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  // A 10-digit mobile no other run used: 9 + the last 9 digits of the clock.
  const phone = () => `9${String(Date.now()).slice(-9)}`;

  it('a customer: create, find with a regex character in the search, edit only what changed', async () => {
    await signIn();
    const stamp = Date.now().toString(36);
    const form = { ...customerFormOf(null), name: `Contract Customer ${stamp}`, phone: phone() };
    const created = await client.createCustomer(customerCreateBody(form));
    expect(created.customerId).toBeTruthy();
    expect(created.partyType).toBe('CONSUMER');
    // `(` would be a broken pattern on the server; the client takes it out.
    const found = await client.customerList(`Contract Customer ${stamp} (`, 0, 30);
    expect(found.data.map((c) => c.customerId)).toContain(created.customerId);
    const edited = {
      ...customerFormOf(created),
      email: `c${stamp}@example.in`,
      city: 'Pune',
      stateCode: '27',
    };
    const body = customerUpdateBody(created, edited);
    expect(body).toEqual({
      email: `c${stamp}@example.in`,
      postalAddress: { city: 'Pune', stateCode: '27' },
    });
    const saved = await client.updateCustomer(created.customerId, body);
    expect(saved.name).toBe(form.name);
    expect(saved.email).toBe(`c${stamp}@example.in`);
    expect(saved.postalAddress?.stateCode).toBe('27');
    // The server's own refusal comes back word for word.
    const refused = await client.updateCustomer(created.customerId, { phone: '', email: '' }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(isServerRefusal(refused) && refused.message).toContain('at least one of phone');
  });

  it('a vendor: create, page list with search, edit, pay it once even when sent twice', async () => {
    await signIn();
    const stamp = Date.now().toString(36);
    const form = {
      ...vendorFormOf(null),
      name: `Contract Payee ${stamp}`,
      phone: phone(),
      stateCode: '29',
    };
    const created = await client.createVendor(vendorCreateBody(form) as CreateVendorRequest);
    expect(created.vendorId).toBeTruthy();
    const list = await client.vendorList(`Payee ${stamp}*`, 0, 30);
    expect(list.data.map((v) => v.vendorId)).toEqual([created.vendorId]);
    const full = await client.vendorFull(created.vendorId);
    const saved = await client.updateVendor(
      created.vendorId,
      vendorUpdateBody(full, { ...vendorFormOf(full), companyName: 'Contract Co' }),
    );
    expect(saved.companyName).toBe('Contract Co');

    const account = vendorPayAccount(full, null);
    const sourceKey = attemptId();
    const request = {
      partyType: account.partyType,
      partyId: account.partyId,
      partyDisplayName: account.partyDisplayName,
      amount: 250,
      paymentMethod: 'CASH' as const,
      sourceKey,
    };
    const first = await client.recordSettlement(request);
    const again = await client.recordSettlement(request);
    expect(again.id).toBe(first.id);
    const accounts = await client.creditAccounts();
    const own = accounts.find((a) => a.partyType === 'VENDOR' && a.partyId === created.vendorId);
    // Paid with nothing owed: the vendor now holds an advance (a negative balance).
    expect(own?.currentBalance).toBe(-250);
    expect(owedVendors(accounts).some((a) => a.partyId === created.vendorId)).toBe(false);
    const entries = await client.creditEntries(own?.id ?? '', 0, 10);
    expect(entries.entries[0]).toMatchObject({
      entryType: 'SETTLEMENT',
      direction: 'DECREASE_DUE',
    });
  });

  it('a reminder: create CUSTOM, list, remind again as PENDING, mark done, delete', async () => {
    await signIn();
    const stamp = Date.now().toString(36);
    const form = { ...reminderFormOf(null), notes: `contract ${stamp}` };
    const written = await client.createReminder(createReminderBody(form));
    expect(written).toMatchObject({ status: 'PENDING', type: 'CUSTOM' });
    const id = written.reminderId;
    const list = await client.reminders(0, 50);
    const row = list.data.find((r) => r.id === id);
    expect(row).toBeTruthy();
    expect(filterReminders(list.data, 'open').some((r) => r.id === id)).toBe(true);
    const detail = await client.reminder(id);
    expect(detail.notes).toBe(`contract ${stamp}`);
    // An edit with no change keeps the time to the second (no time-zone shift).
    const kept = await client.updateReminder(
      id,
      updateReminderBody(detail, reminderFormOf(detail)),
    );
    expect(new Date(kept.reminderAt).getTime()).toBe(new Date(detail.reminderAt).getTime());
    const later = remindAgainAt(detail.reminderAt, 3);
    const again = await client.updateReminder(id, { reminderAt: later, status: 'PENDING' });
    expect(again.status).toBe('PENDING');
    expect(new Date(again.reminderAt).getTime()).toBe(new Date(later).getTime());
    const done = await client.updateReminder(id, { reminderAt: later, status: 'COMPLETED' });
    expect(done.status).toBe('COMPLETED');
    expect(await client.deleteReminder(id)).toBe(1);
    const buckets = await client.expiryBuckets(30);
    expect(buckets.expiringSoonDays).toBe(30);
    expect(buckets.expiringSoonTotal).toBe(
      buckets.expiringWithin7Days + buckets.expiringWithinSoonDays,
    );
  });

  it('low stock: every page read, an alert level set and put back', async () => {
    await signIn();
    const scan = await scanLowStock(
      (page, size) => client.lowStock(page, size),
      () => undefined,
      () => false,
      5,
    );
    expect(scan.done || scan.capped).toBe(true);
    // A shop with more lots than the page cap stops early and says so (`capped`).
    if (!scan.capped) expect(scan.checked).toBe(scan.total);
    const item = scan.rows[0];
    if (!item) return;
    expect(item.thresholdCount).toBeGreaterThan(0);
    const before = item.thresholdCount;
    const changed = await client.setThreshold(item.id, before + 1);
    expect((changed as unknown as { thresholdCount?: number }).thresholdCount).toBe(before + 1);
    await client.setThreshold(item.id, before);
  });
});
