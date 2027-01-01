/**
 * The words of a bill's kitchen tickets (web `ui/KotTicketStrip.tsx`): "KOT 14 · Kitchen", when it
 * was written, whether it cancels a round, and how often it was printed again.
 */
import type { KotTicket } from '../../../api/cafeContracts';
import { t } from '../../../i18n';
import { timeText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';

/** "KITCHEN" → "Kitchen", "COLD_BAR" → "Cold bar"; the server's word when it is already mixed case. */
export function stationName(department: string | null | undefined): string {
  const raw = (department ?? '').trim();
  if (!raw) return t('cafeKitchen.station');
  if (raw !== raw.toUpperCase()) return raw;
  const words = raw.replace(/_+/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "KOT 14 · Kitchen", with "· Take away" for a take-away round. */
export function ticketTitle(ticket: Pick<KotTicket, 'kotNo' | 'department' | 'orderType'>): string {
  return dotJoin(
    t('cafeKitchen.kot', { number: ticket.kotNo }),
    stationName(ticket.department),
    ticket.orderType === 'TAKE_AWAY' ? t('cafeKitchen.takeAway') : null,
  );
}

/** "7:21 pm · printed again ×2"; either part may be missing. */
export function ticketLine(ticket: Pick<KotTicket, 'createdAt' | 'reprintCount'>): string {
  const again = ticket.reprintCount ?? 0;
  return dotJoin(
    timeText(ticket.createdAt),
    again > 0 ? t('cafeKitchen.printedAgain', { count: again }) : null,
  );
}

/** "2 × Masala Chai, 1 × Paneer Tikka": what the ticket carried, to tell rounds apart. */
export function ticketItems(ticket: Pick<KotTicket, 'lines'>): string {
  return (ticket.lines ?? [])
    .map((line) => t('cafeKitchen.item', { count: line.quantity, name: line.name }))
    .join(', ');
}

/** The file name part of a ticket's PDF: `KOT-14-KITCHEN.pdf`, `KOT-14-KITCHEN-reprint.pdf`. */
export function ticketFileNo(
  ticket: Pick<KotTicket, 'kotNo' | 'department'>,
  reprint = false,
): string {
  return `${ticket.kotNo}-${ticket.department}${reprint ? '-reprint' : ''}`;
}
