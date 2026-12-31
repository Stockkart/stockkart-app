import { describe, expect, it } from 'vitest';

import { createDraftController, DRAFT_MAX_AGE_MS, memoryDraftStorage } from './draftStore';
import { emptyDraft } from './stockDraft';

describe('draft store', () => {
  it('keeps the draft on the phone and reads it back', async () => {
    const storage = memoryDraftStorage();
    const a = createDraftController({ storage, shopId: 's1' });
    await a.restore();
    expect(a.state()).toEqual({ draft: null, restoring: false });
    a.start(emptyDraft('bill', '2026-12-31'));
    a.update((d) => ({ ...d, invoiceNo: 'B-1' }));
    await a.flush();
    const b = createDraftController({ storage, shopId: 's1' });
    await b.restore();
    expect(b.state().draft?.invoiceNo).toBe('B-1');
  });

  it('one draft per shop, cleared when saved', async () => {
    const storage = memoryDraftStorage();
    const a = createDraftController({ storage, shopId: 's1' });
    a.start(emptyDraft('bill', '2026-12-31'));
    await a.flush();
    const other = createDraftController({ storage, shopId: 's2' });
    await other.restore();
    expect(other.state().draft).toBeNull();
    await a.clear();
    expect(storage.files.size).toBe(0);
  });

  it('drops a draft older than two days', async () => {
    const storage = memoryDraftStorage();
    let now = 1_000_000;
    const a = createDraftController({ storage, shopId: 's1', now: () => now });
    a.start(emptyDraft('bill', '2026-12-31'));
    await a.flush();
    now += DRAFT_MAX_AGE_MS + 1;
    const b = createDraftController({ storage, shopId: 's1', now: () => now });
    await b.restore();
    expect(b.state().draft).toBeNull();
    expect(storage.files.size).toBe(0);
  });
});
