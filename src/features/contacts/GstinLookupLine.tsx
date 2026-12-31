/**
 * The line under a GSTIN field: once the text is a well-formed GSTIN and the user has the Taxes
 * module, the GST network's answer (name and state, or a warning), with "Use these details" to
 * fill the name and address. Nothing is filled without that tap. Without the module, or while the
 * GSTIN is incomplete, it draws nothing and the form's own check applies.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { GstinLookup } from '../../api/setupContracts';
import { useServices } from '../../app/services';
import { useShopDataIfAny } from '../../app/shopData';
import { AppText, TextButton } from '../../components';
import { t } from '../../i18n';
import { gstinShapeOk } from '../../lib/gstStates';
import { useTheme } from '../../theme';
import { canLookUpGstin, gstinFill, gstinLine, type GstinFill, type GstinParty } from './gstinView';

/** The lookup waits this long after the last keystroke. */
export const GSTIN_LOOKUP_DELAY_MS = 400;

export function GstinLookupLine({
  gstin,
  party,
  onUse,
  testID,
}: {
  gstin: string;
  party: GstinParty;
  onUse: (fill: GstinFill) => void;
  testID: string;
}) {
  const { client } = useServices();
  const shopData = useShopDataIfAny();
  const { tokens } = useTheme();
  const modules =
    shopData?.state.status === 'ready' ? shopData.state.data.access.modules : undefined;
  const allowed = canLookUpGstin(modules);
  const clean = gstin.trim().toUpperCase();
  const ready = allowed && gstinShapeOk(clean);
  const [record, setRecord] = useState<GstinLookup | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setRecord(null);
    if (!ready) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      client.gstinLookup(clean).then(
        (answer) => {
          if (!live) return;
          setRecord(answer);
          setLoading(false);
        },
        () => {
          // The form's own check still stands; a failed lookup is not an error to show.
          if (live) setLoading(false);
        },
      );
    }, GSTIN_LOOKUP_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, clean, ready]);

  if (!ready) return null;
  if (loading) {
    return (
      <AppText variant="secondary" color="textSecondary" testID={`${testID}-checking`}>
        {t('gstin.checking')}
      </AppText>
    );
  }
  const line = gstinLine(record, party);
  if (!line || !record) return null;
  return (
    <View style={{ gap: tokens.space.xs }} testID={testID}>
      <AppText
        variant="secondary"
        color={
          line.tone === 'secondary'
            ? 'textSecondary'
            : line.tone === 'success'
            ? 'success'
            : line.tone
        }
        accessibilityLiveRegion="polite"
        testID={`${testID}-text`}
      >
        {line.text}
      </AppText>
      {line.usable ? (
        <TextButton
          label={t('gstin.use')}
          onPress={() => onUse(gstinFill(record))}
          link
          testID={`${testID}-use`}
        />
      ) : null}
    </View>
  );
}
