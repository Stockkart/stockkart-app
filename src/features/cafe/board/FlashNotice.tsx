/**
 * The board's and the Order screen's short message (the web's toast): what was just done, in one
 * line, with "Share tickets" when a round was sent. It goes away by itself after a while, or when
 * the next message comes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useServices } from '../../../app/services';
import { Notice } from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { isUnauthorizedDownload } from '../../../lib/invoiceFiles';
import { shareRound } from '../kitchen/roundPrint';
import type { Flash } from './boardFlash';

/** How long a message stays; one with something to share stays longer. */
const SHOW_MS = 8_000;
const SHOW_SHARE_MS = 30_000;

export function useFlash(): { flash: Flash | null; say: (flash: Flash | null) => void } {
  const [flash, setFlash] = useState<Flash | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = useCallback((next: Flash | null) => {
    if (timer.current) clearTimeout(timer.current);
    setFlash(next);
    if (next) {
      timer.current = setTimeout(() => setFlash(null), next.share ? SHOW_SHARE_MS : SHOW_MS);
    }
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { flash, say };
}

export function FlashNotice({
  flash,
  say,
  testID,
}: {
  flash: Flash | null;
  say: (flash: Flash | null) => void;
  testID: string;
}) {
  const services = useServices();
  if (!flash) return null;
  const share = flash.share;
  return (
    <Notice
      tone={flash.tone}
      title={flash.text}
      line={flash.line}
      action={
        share
          ? {
              label:
                share.bill && !share.kotIds.length ? t('cpay.shareBill') : t('cafe.shareTickets'),
              icon: 'share',
              onPress: () => {
                shareRound(services, share.purchaseId, share.kotIds, share.bill).catch(
                  (error: unknown) => {
                    if (isUnauthorizedDownload(error)) services.session.sessionEnded();
                    else say({ tone: 'danger', text: errorText(error).title });
                  },
                );
              },
            }
          : undefined
      }
      testID={testID}
    />
  );
}
