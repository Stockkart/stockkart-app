/**
 * Pieces the pay screens share: a confirm sheet whose reason is required (reopening a month,
 * cancelling an advance: the server audits both and refuses an empty reason), a card of
 * label / value rows for the server's figures, and sharing one of the server's files (the salary
 * register) one at a time.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { StaffFile } from '../../../api/staffIo';
import { useServices } from '../../../app/services';
import { AppText, BottomSheet, Card, FormField, Notice, PrimaryButton } from '../../../components';
import { t } from '../../../i18n';
import { downloadProblem, type FileType } from '../../../lib/reportFiles';
import { fontFamily, useTheme } from '../../../theme';
import { ActionFailed } from '../staffKit';
import type { FigureRow } from './lineView';

export interface ReasonConfirmSheetProps {
  visible: boolean;
  title: string;
  /** What the action does, one short paragraph each. */
  explanation: readonly string[];
  reasonLabel: string;
  /** Said under the field when Confirm is pressed with nothing written. */
  reasonNeeded: string;
  confirmLabel: string;
  maxLength?: number;
  busy: boolean;
  /** The last refusal, kept in the sheet word for word. */
  error: unknown;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  testID: string;
}

export function ReasonConfirmSheet({
  visible,
  title,
  explanation,
  reasonLabel,
  reasonNeeded,
  confirmLabel,
  maxLength = 500,
  busy,
  error,
  onConfirm,
  onCancel,
  testID,
}: ReasonConfirmSheetProps) {
  const { tokens } = useTheme();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (visible) {
      setReason('');
      setMissing(false);
    }
  }, [visible]);
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      title={title}
      testID={testID}
    >
      <View style={{ gap: tokens.space.sm }}>
        {explanation.filter(Boolean).map((line) => (
          <AppText key={line} color="textSecondary">
            {line}
          </AppText>
        ))}
        <FormField
          label={reasonLabel}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            if (v.trim()) setMissing(false);
          }}
          maxLength={maxLength}
          multiline
          error={missing ? reasonNeeded : undefined}
          testID={`${testID}-reason`}
        />
        <ActionFailed error={error} testID={`${testID}-error`} />
        <PrimaryButton
          label={confirmLabel}
          onPress={() => {
            if (!reason.trim()) setMissing(true);
            else onConfirm(reason.trim());
          }}
          loading={busy}
          disabled={busy}
          testID={`${testID}-confirm`}
        />
      </View>
    </BottomSheet>
  );
}

const STRONG = { fontFamily: fontFamily.semiBold };

/** The server's figures as label / value rows in one card; the last one may be the total. */
export function FigureCard({
  rows,
  strongLast = false,
  footnote,
  testID,
}: {
  rows: readonly FigureRow[];
  strongLast?: boolean;
  footnote?: string | null;
  testID: string;
}) {
  const { tokens } = useTheme();
  if (rows.length === 0) return null;
  return (
    <Card testID={testID}>
      <View style={{ gap: tokens.space.sm }}>
        {rows.map((row, i) => {
          const strong = strongLast && i === rows.length - 1;
          return (
            <View
              key={row.key}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                gap: tokens.space.md,
              }}
              testID={`${testID}-${row.key}`}
            >
              <AppText
                color={strong ? 'textPrimary' : 'textSecondary'}
                style={[{ flexShrink: 1 }, strong ? STRONG : null]}
              >
                {row.label}
              </AppText>
              <AppText align="right" style={strong ? STRONG : null}>
                {row.value}
              </AppText>
            </View>
          );
        })}
        {footnote ? (
          <AppText variant="secondary" color="textSecondary">
            {footnote}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

/**
 * Shares one of the server's HR files. One at a time: the server builds one HR file per shop at
 * a time (`HeavyKind.HR`, a 503 while another is being made). A 401 ends the session like every
 * other call; anything else is said in one sentence, because a native download reports only the
 * status.
 */
export function usePayFileShare() {
  const { invoices, session } = useServices();
  const [sharing, setSharing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  async function share(key: string, source: StaffFile, fileName: string, type: FileType) {
    if (busy.current) return;
    busy.current = true;
    setSharing(key);
    setProblem(null);
    try {
      await invoices.shareFile(source, fileName, type);
    } catch (error) {
      const kind = downloadProblem(error);
      if (kind === 'signedOut') session.sessionEnded();
      else setProblem(kind === 'busy' ? t('staffPayFile.busy') : t('staffPayFile.failed'));
    } finally {
      busy.current = false;
      setSharing(null);
    }
  }

  return { share, sharing, problem };
}

export function FileProblem({ problem, testID }: { problem: string | null; testID: string }) {
  return problem ? <Notice tone="danger" title={problem} testID={testID} /> : null;
}
