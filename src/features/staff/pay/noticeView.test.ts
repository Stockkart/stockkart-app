import { describe, expect, it } from 'vitest';

import type { Notice, NoticeRecipient } from '../../../api/contracts';
import {
  audienceLine,
  hasOlder,
  mergeNotices,
  readerCounts,
  readerMatches,
  readerOrder,
  sentLine,
} from './noticeView';

const reader = (employeeId: string, name: string, read: boolean): NoticeRecipient => ({
  employeeId,
  code: null,
  name,
  designation: null,
  read,
});

describe('a sent notice', () => {
  const people = [
    reader('e1', 'Ravi', true),
    reader('e2', 'Asha', false),
    reader('e3', 'Bina', false),
  ];

  it('counts who has read it and who has not', () => {
    expect(readerCounts(people)).toEqual({ ALL: 3, READ: 1, NOT_YET: 2 });
    expect(readerMatches(people[0], 'READ')).toBe(true);
    expect(readerMatches(people[0], 'NOT_YET')).toBe(false);
    expect(readerMatches(people[1], 'ALL')).toBe(true);
  });

  it('lists the people who have not read it first, by name', () => {
    expect(readerOrder(people).map((p) => p.name)).toEqual(['Asha', 'Bina', 'Ravi']);
  });

  it('says when it was sent, by whom and to how many', () => {
    expect(sentLine({ createdAt: '2026-12-30T10:00:00Z', sentByName: 'Rakesh' })).toBe(
      '30\u00a0Dec\u00a02026, 3:30\u00a0pm\u00a0· by Rakesh',
    );
    expect(sentLine({ createdAt: '2026-12-30T10:00:00Z', sentByName: null })).toBe(
      '30\u00a0Dec\u00a02026, 3:30\u00a0pm',
    );
    expect(audienceLine({ audience: 'EVERYONE', recipientCount: 5 })).toBe(
      'Everyone\u00a0· 5 people',
    );
    expect(audienceLine({ audience: 'CHOSEN', recipientCount: 1 })).toBe(
      'Chosen people\u00a0· 1 person',
    );
  });

  it('offers older notices while the server has more, and lists a notice once', () => {
    expect(hasOlder(50, { totalItems: 120 })).toBe(true);
    expect(hasOlder(120, { totalItems: 120 })).toBe(false);
    expect(hasOlder(0, null)).toBe(false);
    const n = (id: string) => ({ id } as Notice);
    expect(
      mergeNotices([
        [n('a'), n('b')],
        [n('b'), n('c')],
      ]).map((x) => x.id),
    ).toEqual(['a', 'b', 'c']);
  });
});
