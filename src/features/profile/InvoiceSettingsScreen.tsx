/**
 * Printed bills (the web Profile page's Invoice layout tab, without its visual editor): the
 * default paper, the note at the foot of every bill, and switches for what a GST bill and an
 * estimate show, grouped as Your shop / Customer / Money. The next bill number is shown as the
 * server has it. One "Save" sends only what changed.
 *
 * Logo, signature and watermark, the live preview and bill numbering set-up stay on the computer.
 * The owner, admins and managers may save; everyone else reads.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import { OnOffRow } from '../team/OnOffRow';
import {
  canEditPrintSettings,
  fieldGroups,
  printerLabel,
  printerOptions,
  printFormOf,
  printUpdate,
  type DocKind,
  type PrintForm,
} from './settingsView';

const DOCS: readonly Choice<DocKind>[] = [
  { value: 'regular', label: t('printSettings.docBill') },
  { value: 'basic', label: t('printSettings.docEstimate') },
];

/** The longest footer note the phone takes. */
export const FOOTER_MAX = 300;

export function InvoiceSettingsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const settings = useLoad(() => client.invoicePrintSettings(), [client, shop.shopId]);
  const series = useLoad(() => client.invoiceSeries().catch(() => null), [client, shop.shopId]);
  const canEdit = canEditPrintSettings(shop.role);
  const [form, setForm] = useState<PrintForm | null>(null);
  const [doc, setDoc] = useState<DocKind>('regular');
  const [printerOpen, setPrinterOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loaded = settings.state.data;
  useEffect(() => {
    if (loaded) setForm(printFormOf(loaded));
  }, [loaded]);

  async function save() {
    if (saving || !loaded || !form) return;
    setNotice(null);
    const update = printUpdate(loaded, form);
    if (!update) {
      setNotice(t('printSettings.nothingChanged'));
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await client.saveInvoicePrintSettings(update);
      setNotice(t('printSettings.saved'));
      settings.reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  const failureText = failure
    ? errorText(failure)
    : settings.state.status === 'failed'
    ? errorText(settings.state.error)
    : null;
  const fields = form ? (doc === 'regular' ? form.regular : form.basic) : null;
  const groups = fieldGroups(fields);
  const nextNumber = series.state.data?.nextPreview?.trim();

  return (
    <Screen
      title={t('printSettings.title')}
      onBack={() => navigation.goBack()}
      backTestID="print-settings-back"
      scroll
      testID="print-settings"
      footer={
        canEdit && form ? (
          <PrimaryButton
            label={t('printSettings.save')}
            onPress={() => void save()}
            loading={saving}
            testID="print-settings-save"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            action={
              settings.state.status === 'failed'
                ? { label: t('common.retry'), icon: 'refresh', onPress: settings.reload }
                : undefined
            }
            testID="print-settings-error"
          />
        ) : null}
        {notice ? <Notice tone="success" title={notice} testID="print-settings-notice" /> : null}
        {!canEdit ? (
          <Notice tone="info" title={t('printSettings.readOnly')} testID="print-settings-read" />
        ) : null}
        {!form ? (
          settings.state.status === 'failed' ? null : (
            <SkeletonList rows={5} testID="print-settings-loading" />
          )
        ) : (
          <>
            <ListCard>
              <ListRow
                icon="document"
                label={t('printSettings.printer')}
                line={t('printSettings.printerLine')}
                trailing={
                  <AppText color="textSecondary" align="right" testID="print-settings-printer">
                    {printerLabel(form.printer)}
                  </AppText>
                }
                onPress={canEdit ? () => setPrinterOpen(true) : undefined}
                last={!nextNumber}
                testID="print-settings-printer-row"
              />
              {nextNumber ? (
                <ListRow
                  icon="receipt"
                  label={t('printSettings.nextNumber')}
                  line={t('printSettings.nextNumberLine')}
                  trailing={
                    <AppText color="textSecondary" align="right" testID="print-settings-next">
                      {nextNumber}
                    </AppText>
                  }
                  last
                  testID="print-settings-next-row"
                />
              ) : null}
            </ListCard>
            <FormField
              label={t('printSettings.footer')}
              value={form.footerNote}
              onChangeText={(v) => setForm({ ...form, footerNote: v })}
              multiline
              maxLength={FOOTER_MAX}
              editable={canEdit}
              helper={t('printSettings.footerHelper')}
              testID="print-settings-footer"
            />
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading" accessibilityRole="header">
                {t('printSettings.showHeading')}
              </AppText>
              <ChoiceChips
                choices={DOCS}
                value={doc}
                onChange={setDoc}
                label={t('printSettings.showHeading')}
                layout="fill"
                testID="print-settings-doc"
              />
            </View>
            {groups.map((group) => (
              <View key={group.title} style={{ gap: tokens.space.xs }}>
                <AppText variant="secondary" color="textSecondary">
                  {group.title}
                </AppText>
                <Card flush>
                  {group.rows.map((row, i) => (
                    <OnOffRow
                      key={row.key}
                      label={row.label}
                      value={fields?.[row.key] === true}
                      onChange={(value) =>
                        setForm(
                          doc === 'regular'
                            ? { ...form, regular: { ...form.regular, [row.key]: value } }
                            : { ...form, basic: { ...form.basic, [row.key]: value } },
                        )
                      }
                      disabled={!canEdit || saving}
                      last={i === group.rows.length - 1}
                      testID={`print-settings-${doc}-${row.key}`}
                    />
                  ))}
                </Card>
              </View>
            ))}
            <ListCard>
              <ListRow
                icon="computer"
                label={t('printSettings.onComputer')}
                line={t('printSettings.onComputerLine')}
                onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/profile' }))}
                last
                testID="print-settings-computer"
              />
            </ListCard>
          </>
        )}
      </View>
      <OptionSheet
        visible={printerOpen}
        title={t('printSettings.printer')}
        options={printerOptions()}
        value={form?.printer ?? null}
        onPick={(value) => {
          setPrinterOpen(false);
          if (form) setForm({ ...form, printer: value });
        }}
        onCancel={() => setPrinterOpen(false)}
        testID="print-settings-printer-sheet"
      />
    </Screen>
  );
}
