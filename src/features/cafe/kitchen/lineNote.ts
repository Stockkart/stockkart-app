/** A kitchen note as it is sent (pure; the sheet is `LineNoteSheet.tsx`). */
import { KITCHEN_NOTE_MAX } from '../../../api/cafeOrderContracts';

/** Control characters out, trimmed, at most 120 letters: what the server would keep anyway. */
export function cleanNote(text: string): string {
  return text
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, KITCHEN_NOTE_MAX);
}
