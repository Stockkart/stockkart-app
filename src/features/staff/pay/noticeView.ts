/**
 * A sent notice: who it went to, who has read it and who has not yet. The list and the read
 * marks are the server's (`GET /hr/notices/{id}`, `NoticeRecipientResponse.read`). Pure.
 */
import type { Notice, NoticeRecipient, NoticesPage } from '../../../api/contracts';
import { t, tn } from '../../../i18n';
import { dateTimeText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';

export type ReaderFilter = 'ALL' | 'READ' | 'NOT_YET';

export function readerMatches(r: NoticeRecipient, filter: ReaderFilter): boolean {
  if (filter === 'ALL') return true;
  return filter === 'READ' ? r.read : !r.read;
}

export function readerCounts(recipients: readonly NoticeRecipient[]): Record<ReaderFilter, number> {
  const read = recipients.filter((r) => r.read).length;
  return { ALL: recipients.length, READ: read, NOT_YET: recipients.length - read };
}

/** People who have not read it first, then by name. */
export function readerOrder(recipients: readonly NoticeRecipient[]): NoticeRecipient[] {
  return [...recipients].sort(
    (a, b) => Number(a.read) - Number(b.read) || (a.name ?? '').localeCompare(b.name ?? ''),
  );
}

/** "30 Dec, 10:00 am · by Rakesh" */
export function sentLine(notice: Pick<Notice, 'createdAt' | 'sentByName'>): string {
  return dotJoin(
    dateTimeText(notice.createdAt, { year: true }),
    notice.sentByName ? t('staffNotice.by', { name: notice.sentByName }) : null,
  );
}

/** "Everyone · 5 people" / "Chosen · 1 person" */
export function audienceLine(notice: Pick<Notice, 'audience' | 'recipientCount'>): string {
  return dotJoin(
    notice.audience === 'EVERYONE' ? t('staffNotices.toEveryone') : t('staffNotice.chosen'),
    tn('staffNotice.people', notice.recipientCount),
  );
}

/** More notices on the server than the pages loaded so far. */
export function hasOlder(loaded: number, page: Pick<NoticesPage, 'totalItems'> | null): boolean {
  return page != null && loaded < page.totalItems;
}

/** Pages put together, a notice listed once (a new notice shifts the pages by one). */
export function mergeNotices(pages: readonly Notice[][]): Notice[] {
  const seen = new Set<string>();
  const out: Notice[] = [];
  for (const n of pages.flat()) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    out.push(n);
  }
  return out;
}
