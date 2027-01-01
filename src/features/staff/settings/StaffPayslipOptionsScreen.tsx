/**
 * Payslip options (the desktop's Payslip card without its live preview): layout, colour, the
 * shop's logo and signature, which parts are printed, the title and the two notes. The choice
 * applies to every payslip: the download, emailed payslips and the Team app. The preview of a
 * sample payslip stays on the computer (it is a full page beside the controls); the template is
 * sent whole with the settings revision.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { PayslipSections, PayslipTemplate } from '../../../api/staffSettingsCalls';
import { AppText, ChoiceChips, FormField, useFormErrors } from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';
import { ComputerRows } from '../staffKit';
import {
  accentLabel,
  layoutLabel,
  MAX_PAYSLIP_FOOTER_NOTE,
  MAX_PAYSLIP_HEADER_NOTE,
  MAX_PAYSLIP_TITLE,
  PAYSLIP_ACCENTS,
  PAYSLIP_LAYOUTS,
  PAYSLIP_SECTIONS,
  payslipOf,
  payslipPatch,
  payslipProblems,
} from './settingsRules';
import {
  Hint,
  SettingsForm,
  SwitchCard,
  SwitchRow,
  useSaveAndBack,
  useSettingsDoc,
} from './settingsKit';

const count = (value: string | null) => [...(value ?? '').trim()].length;

export function StaffPayslipOptionsScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<'title' | 'headerNote' | 'footerNote'>();
  const { tokens } = useTheme();
  const [draft, setDraft] = useState<PayslipTemplate | null>(null);
  const { doc } = settings;

  useEffect(() => {
    if (doc) setDraft(payslipOf(doc));
  }, [doc]);

  const set =
    <K extends keyof PayslipTemplate>(key: K) =>
    (value: PayslipTemplate[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));
  const setSection = (key: keyof PayslipSections) => (value: boolean) =>
    setDraft((d) => (d ? { ...d, sections: { ...d.sections, [key]: value } } : d));

  function save() {
    if (!draft) return;
    if (!form.show(payslipProblems(draft))) return;
    saveAndBack(payslipPatch(draft));
  }

  return (
    <SettingsForm
      title={t('staffPayslip.title')}
      testID="payslip-options"
      settings={settings}
      saveLabel={t('staffPayslip.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(stored, canEdit) => {
        if (!draft) return null;
        const pictures = stored.payslipPictures ?? { logo: false, signature: false };
        return (
          <>
            <Hint>{t('staffPayslip.lead')}</Hint>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayslip.layout')}</AppText>
              {canEdit ? (
                <ChoiceChips
                  choices={PAYSLIP_LAYOUTS.map((value) => ({ value, label: layoutLabel(value) }))}
                  value={draft.layout}
                  onChange={set('layout')}
                  label={t('staffPayslip.layout')}
                  layout="fill"
                  testID="payslip-options-layout"
                />
              ) : (
                <AppText>{layoutLabel(draft.layout)}</AppText>
              )}
              <Hint>
                {draft.layout === 'COMPACT'
                  ? t('staffPayslip.compactHint')
                  : t('staffPayslip.standardHint')}
              </Hint>
            </View>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayslip.colour')}</AppText>
              {canEdit ? (
                <ChoiceChips
                  choices={PAYSLIP_ACCENTS.map((value) => ({ value, label: accentLabel(value) }))}
                  value={draft.accent}
                  onChange={set('accent')}
                  label={t('staffPayslip.colour')}
                  layout="scroll"
                  testID="payslip-options-colour"
                />
              ) : (
                <AppText>{accentLabel(draft.accent)}</AppText>
              )}
              <Hint>{t('staffPayslip.colourHint')}</Hint>
            </View>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayslip.pictures')}</AppText>
              <SwitchCard>
                <SwitchRow
                  label={t('staffPayslip.showLogo')}
                  line={pictures.logo ? t('staffPayslip.logoHint') : t('staffPayslip.noLogo')}
                  value={draft.showLogo}
                  onChange={set('showLogo')}
                  disabled={!canEdit}
                  testID="payslip-options-logo"
                />
                <SwitchRow
                  label={t('staffPayslip.showSignature')}
                  line={
                    pictures.signature
                      ? t('staffPayslip.signatureHint')
                      : t('staffPayslip.noSignature')
                  }
                  value={draft.showSignature}
                  onChange={set('showSignature')}
                  disabled={!canEdit}
                  last
                  testID="payslip-options-signature"
                />
              </SwitchCard>
            </View>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayslip.show')}</AppText>
              <SwitchCard testID="payslip-options-sections">
                {PAYSLIP_SECTIONS.map(({ key, label }, i) => (
                  <SwitchRow
                    key={key}
                    label={t(label)}
                    value={draft.sections[key]}
                    onChange={setSection(key)}
                    disabled={!canEdit}
                    last={i === PAYSLIP_SECTIONS.length - 1}
                    testID={`payslip-options-${key}`}
                  />
                ))}
              </SwitchCard>
              <Hint>{t('staffPayslip.bankHint')}</Hint>
            </View>
            <View style={{ gap: tokens.space.xs }}>
              <AppText variant="heading">{t('staffPayslip.texts')}</AppText>
              <FormField
                label={t('staffPayslip.titleField')}
                value={draft.title}
                onChangeText={form.changing('title', set('title'))}
                helper={t('staffPayslip.titleHint', {
                  used: count(draft.title),
                  max: MAX_PAYSLIP_TITLE,
                })}
                editable={canEdit}
                {...form.field('title')}
                testID="payslip-options-title"
              />
              <FormField
                label={t('staffPayslip.headerNote')}
                value={draft.headerNote ?? ''}
                onChangeText={form.changing('headerNote', set('headerNote'))}
                helper={t('staffPayslip.headerNoteHint', {
                  used: count(draft.headerNote),
                  max: MAX_PAYSLIP_HEADER_NOTE,
                })}
                multiline
                editable={canEdit}
                {...form.field('headerNote')}
                testID="payslip-options-header-note"
              />
              <FormField
                label={t('staffPayslip.footerNote')}
                value={draft.footerNote ?? ''}
                onChangeText={form.changing('footerNote', set('footerNote'))}
                helper={t('staffPayslip.footerNoteHint', {
                  used: count(draft.footerNote),
                  max: MAX_PAYSLIP_FOOTER_NOTE,
                })}
                multiline
                editable={canEdit}
                {...form.field('footerNote')}
                testID="payslip-options-footer-note"
              />
            </View>
            <ComputerRows
              rows={[{ label: 'staffPayslip.computerPreview', path: '/dashboard/hr/settings' }]}
              testID="payslip-options-computer"
            />
          </>
        );
      }}
    </SettingsForm>
  );
}
