/**
 * The kitchen note of one bill line ("less sugar"), as the computer's Sell screen edits it on a
 * cart line (`ScanSellMenuCartLine.tsx` → `PUT /cafe/purchases/{id}/line-note`). Free text, cut
 * at 120 letters by the server; an empty note takes it off. The server refuses once the whole
 * line is with the kitchen (no ticket would carry the note any more) and its words are shown.
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { CartLine, CartResponse } from '../../../api/contracts';
import { KITCHEN_NOTE_MAX } from '../../../api/cafeOrderContracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  FormField,
  Notice,
  PrimaryButton,
  TextButton,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { cleanNote } from './lineNote';

export interface LineNoteSheetProps {
  purchaseId: string;
  /** The line being noted; null hides the sheet. */
  line: CartLine | null;
  /** The note was saved: the parent reads the bill again (the server's bill is passed along). */
  onSaved: (bill: CartResponse) => void;
  onClose: () => void;
}

export function LineNoteSheet({ purchaseId, line, onSaved, onClose }: LineNoteSheetProps) {
  return (
    <BottomSheet
      visible={line != null}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('cafeKitchen.noteTitle')}
      testID="line-note"
    >
      {line ? (
        <NoteForm
          key={`${line.lineRef ?? ''}:${line.sellableRef ?? ''}`}
          purchaseId={purchaseId}
          line={line}
          onSaved={onSaved}
        />
      ) : null}
    </BottomSheet>
  );
}

function NoteForm({
  purchaseId,
  line,
  onSaved,
}: {
  purchaseId: string;
  line: CartLine;
  onSaved: (bill: CartResponse) => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [note, setNote] = useState(line.note ?? '');
  const [saving, setSaving] = useState<'save' | 'remove' | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  async function send(kind: 'save' | 'remove') {
    if (saving || !line.sellableRef) return;
    setFailure(null);
    setSaving(kind);
    try {
      onSaved(
        await client.setLineNote(purchaseId, {
          sellableRef: line.sellableRef,
          lineRef: line.lineRef,
          note: kind === 'remove' ? '' : cleanNote(note),
        }),
      );
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(null);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <View style={{ gap: tokens.space.md }}>
      <AppText color="textSecondary" testID="line-note-item">
        {line.name}
      </AppText>
      <FormField
        label={t('cafeKitchen.noteLabel')}
        value={note}
        onChangeText={setNote}
        placeholder={t('cafeKitchen.notePlaceholder')}
        maxLength={KITCHEN_NOTE_MAX}
        helper={t('cafeKitchen.noteHelper')}
        testID="line-note-text"
      />
      {failureText ? (
        <Notice
          tone="danger"
          title={failureText.title}
          line={failureText.line}
          testID="line-note-error"
        />
      ) : null}
      <PrimaryButton
        label={t('cafeKitchen.saveNote')}
        onPress={() => void send('save')}
        loading={saving === 'save'}
        disabled={saving === 'remove'}
        testID="line-note-save"
      />
      {line.note ? (
        <TextButton
          label={t('cafeKitchen.removeNote')}
          onPress={() => void send('remove')}
          loading={saving === 'remove'}
          disabled={saving === 'save'}
          testID="line-note-remove"
        />
      ) : null}
    </View>
  );
}
