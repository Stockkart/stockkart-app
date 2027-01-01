/**
 * Parity: cafe (tables). Live contract test of `src/api/cafeTableCalls.ts` and the table calls the
 * Tables & QR screens make, against a real inventory-api (the throwaway stack's Sharma Cafe).
 * Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveCafe`).
 *
 * It makes one table and deletes it, uploads one small picture, and saves counts that change no
 * stock when the shop has fewer than two. The QR ordering settings are written back exactly as
 * they were read (other tests rely on the seed's values). Run contract files one at a time
 * (`--no-file-parallelism`): a second sign-in of the same user ends the first one's token.
 */
import { describe, expect, it } from 'vitest';

import type { CafeTable } from '../api/cafeContracts';
import type { CafeQrSettings, PictureFile } from '../api/cafeTableContracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, ServerRefusal } from '../api/transport';
import { countRequest, enterCount } from '../features/cafe/cafeForms';
import { menuRef } from '../features/cafe/sellableRef';
import { defaultPair, reportRow } from '../features/cafe/tablesQr/countReport';
import { draftOf, inputOf, settingsProblems } from '../features/cafe/tablesQr/qrSettings';
import { tableChanges } from '../features/cafe/tablesQr/tableColors';
import { nextTableNumber, tableRange } from '../features/cafe/tablesQr/tableNames';
import { attemptId } from '../lib/ids';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

/** A 1 x 1 PNG. */
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

async function refused(work: Promise<unknown>): Promise<ServerRefusal> {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ServerRefusal);
  return error as ServerRefusal;
}

live('inventory-api takes the Tables & QR requests the app builds', () => {
  let token: string | null = null;
  let shopId: string | null = process.env.SHOP_CONTRACT_CAFE_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });

  async function ready() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
    if (!shopId) {
      const shops = await client.myShops();
      shopId = shops.find((s) => s.shopName === 'Sharma Cafe')?.shopId ?? null;
    }
    expect(shopId).toBeTruthy();
  }

  it('the signed-in user is the owner, as the owner-only calls need', async () => {
    await ready();
    expect((await client.shopAccess()).owner).toBe(true);
  });

  it('a table: create, rename and colour, new QR code, refused delete with guests, delete', async () => {
    await ready();
    const before = await client.cafeTables();
    const prefix = `Contract ${Date.now() % 100000} `;
    const [name] = tableRange(
      prefix,
      nextTableNumber(
        before.map((t) => t.name),
        prefix,
      ),
      1,
    );
    expect(name).toBeTruthy();
    const made = await client.createCafeTable({ name: name ?? '' });
    let deleted = false;
    try {
      expect(made).toMatchObject({ name, active: true });
      expect(made.qrToken).toBeTruthy();
      expect(made.orderUrl?.endsWith(`/${made.qrToken}`)).toBe(true);
      expect(made.color ?? null).toBeNull();

      // The same name again is refused (case ignored), in the server's words.
      const twice = await refused(client.createCafeTable({ name: (name ?? '').toUpperCase() }));
      expect(twice.message).toContain('already exists');

      // Edit: only what changed is sent.
      const renamed = `${name} b`;
      const change = tableChanges(made, renamed, 'teal');
      expect(change).toEqual({ name: renamed, color: 'teal' });
      const edited = await client.updateCafeTable(made.id, change ?? {});
      expect(edited).toMatchObject({ name: renamed, color: 'teal', qrToken: made.qrToken });
      const cleared = await client.updateCafeTable(
        made.id,
        tableChanges(edited, renamed, 'none') ?? {},
      );
      expect(cleared.color ?? null).toBeNull();
      const badColor = await refused(client.updateCafeTable(made.id, { color: 'pink' }));
      expect(badColor.message).toBe('Pick one of the theme colours for the table');

      const off = await client.updateCafeTable(made.id, { active: false });
      expect(off.active).toBe(false);
      await client.updateCafeTable(made.id, { active: true });

      // A new QR code: the token and the link change, the old ones are dead.
      const fresh = await client.regenerateCafeTableQr(made.id);
      expect(fresh.id).toBe(made.id);
      expect(fresh.qrToken).not.toBe(made.qrToken);
      expect(fresh.orderUrl?.endsWith(`/${fresh.qrToken}`)).toBe(true);
      const base = (URL_ ?? '').replace(/\/api\/v1$/, '');
      const old = await fetch(`${base}/api/public/cafe/t/${made.qrToken}/menu`);
      expect(old.status).toBeGreaterThanOrEqual(400);

      // A guest's waiting order holds the table: delete is refused, word for word.
      const settings = await client.cafeQrSettings();
      const catalog = await client.sellCatalog();
      const chai = catalog.menu.sections.flatMap((s) => s.items).find((i) => !i.rates?.length);
      if (settings.enabled && chai) {
        const answer = await fetch(`${base}/api/public/cafe/t/${fresh.qrToken}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attemptId() },
          body: JSON.stringify({
            name: 'Contract Guest',
            phone: '9845000222',
            lines: [{ sellableRef: menuRef(chai.id, null, []), quantity: 1 }],
          }),
        });
        expect(answer.status).toBe(200);
        const orderId = ((await answer.json()) as { data: { id: string } }).data.id;
        const held = await refused(client.deleteCafeTable(made.id));
        expect(held.status).toBe(400);
        expect(held.message).toBe(`Table ${renamed} has guests ordering. Disable it instead.`);
        await client.rejectTableOrder(orderId);
      }

      await client.deleteCafeTable(made.id);
      deleted = true;
      const after = await client.cafeTables();
      expect(after.some((t: CafeTable) => t.id === made.id)).toBe(false);
      const gone = await refused(client.deleteCafeTable(made.id));
      expect(gone.status).toBe(404);
    } finally {
      if (!deleted) await client.deleteCafeTable(made.id).catch(() => undefined);
    }
  });

  it('QR ordering settings: read, and the same values written back', async () => {
    await ready();
    const saved = await client.cafeQrSettings();
    expect(typeof saved.enabled).toBe('boolean');
    expect(['PAY_FIRST', 'PAY_LAST']).toContain(saved.paymentTiming);
    expect(typeof saved.multipleCustomersPerTable).toBe('boolean');
    const draft = draftOf(saved);
    expect(settingsProblems(draft)).toEqual({});
    const again = await client.saveCafeQrSettings(inputOf(draft));
    expect(again).toMatchObject({
      enabled: saved.enabled,
      paymentTiming: saved.paymentTiming,
      showUpi: saved.showUpi,
      upiId: saved.upiId,
      upiQrImageUrl: saved.upiQrImageUrl,
      multipleCustomersPerTable: saved.multipleCustomersPerTable,
    });
    expect(again.upiQrPhotoKey ?? null).toBe(saved.upiQrPhotoKey ?? null);

    // The server's refusals the form checks first, word for word (nothing is saved by these).
    const wrongId = await refused(
      client.saveCafeQrSettings({ ...inputOf(draft), upiId: 'not-a-upi-id' }),
    );
    expect(wrongId.message).toBe('UPI id looks wrong, expected something like shop@okaxis');
    const nothing = await refused(
      client.saveCafeQrSettings({
        ...inputOf(draft),
        showUpi: true,
        upiId: null,
        upiQrImageUrl: null,
        upiQrPhotoKey: null,
      }),
    );
    expect(nothing.message).toBe("Add a UPI id or a scanner image to show it on the guest's phone");
    // A picture key of another shop: refused on `origin/main`; an API older than the scanner
    // picture does not know the field and saves the same values without it.
    const strangeKey = await client
      .saveCafeQrSettings({ ...inputOf(draft), upiQrPhotoKey: 'menu-photos/other/x.png' })
      .then(
        (answer) => answer,
        (error: unknown) => error,
      );
    if (strangeKey instanceof ServerRefusal) {
      expect(strangeKey.message).toBe('Upload the scanner picture again');
    } else {
      console.warn('[contract] this API ignores upiQrPhotoKey (older than the scanner picture)');
      expect((strangeKey as CafeQrSettings).upiQrPhotoKey ?? null).toBeNull();
    }
    expect(await client.cafeQrSettings()).toMatchObject({
      enabled: saved.enabled,
      paymentTiming: saved.paymentTiming,
      showUpi: saved.showUpi,
      multipleCustomersPerTable: saved.multipleCustomersPerTable,
    });
  });

  it('a scanner picture: uploaded as a file part, then read back with the session', async () => {
    await ready();
    // On a phone the part is { uri, name, type }; under Node the same call takes a File.
    const file = new File([PNG], 'upi-scanner.png', { type: 'image/png' });
    const { photoKey } = await client.uploadScannerPicture(file as unknown as PictureFile);
    expect(photoKey).toBeTruthy();
    const picture = client.scannerPicture(photoKey);
    const answer = await fetch(picture.url, { headers: picture.headers });
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain('image/');
  });

  it('the report between two counts', async () => {
    await ready();
    let counts = await client.stockCounts();
    for (let i = counts.length; i < 2; i += 1) {
      // A count that types the system stock back: no gap, no stock change.
      const sheet = await client.countSheet();
      const line = sheet.lines[0];
      if (!line) throw new Error('seed a recipe first: the count sheet is empty');
      const request = countRequest(
        attemptId(),
        sheet.lines,
        enterCount({}, line, String(line.systemStock)),
      );
      if (!request) throw new Error('the count request could not be built');
      await client.saveStockCount(request);
      await new Promise((r) => setTimeout(r, 1100));
      counts = await client.stockCounts();
    }
    const pair = defaultPair(counts);
    expect(pair).not.toBeNull();
    const report = await client.stockCountReport(pair?.from ?? '', pair?.to ?? '');
    expect(report.fromCountId).toBe(pair?.from);
    expect(report.toCountId).toBe(pair?.to);
    expect(Date.parse(report.from)).toBeLessThan(Date.parse(report.to));
    expect(report.lines.length).toBeGreaterThan(0);
    for (const line of report.lines) {
      expect(typeof line.productId).toBe('string');
      for (const key of ['received', 'recipeEstimate', 'thrownAway', 'loss'] as const) {
        expect(Number.isInteger(line[key]), key).toBe(true);
      }
      expect(reportRow(line).gap).toBeTruthy();
    }

    // The later count first is refused, in the server's words.
    const backwards = await refused(client.stockCountReport(pair?.to ?? '', pair?.from ?? ''));
    expect(backwards.message).toBe('Choose an earlier count first and a later count second');
    const unknown = await refused(client.stockCountReport(pair?.from ?? '', 'no-such-count'));
    expect(unknown.status).toBe(404);
  });
});
