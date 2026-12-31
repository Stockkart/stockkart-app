/**
 * One bill line's price, extra discount and free items, in a sheet (the web's Scan & Sell edits
 * them in the bill's table). The boxes start with what the line has; Save sends only what changed
 * and the bill comes back with the server's new amounts. A batch's saved rates (Pricing) show as
 * chips: tapping one bills the line at that rate. The web lets anyone who sells change a line, and
 * so does the server, so there is no access check here.
 *
 * Used by the Sell tab's bill and by the sell-estimate editor (an estimate is edited the same way).
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { CartLine, PricingRate } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FieldRow,
  FormField,
  PrimaryButton,
  TextButton,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { useTheme } from '../../theme';
import { lineItemId, type LineEdit } from './billController';
import { lineEditFrom, lineFormOf, rateChoices, type LineForm } from './sellView';

export interface LineSheetProps {
  /** The line being changed; null closes the sheet. */
  line: CartLine | null;
  onClose: () => void;
  /** Sends the change; the sheet closes when it is done. */
  onSave: (line: CartLine, edit: LineEdit) => Promise<void>;
  onRemove: (line: CartLine) => void;
  testID?: string;
}

const MRP_CHOICE = '__mrp';

export function LineSheet({
  line,
  onClose,
  onSave,
  onRemove,
  testID = 'line-sheet',
}: LineSheetProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [form, setForm] = useState<LineForm>({ price: '', discount: '', payFor: '', free: '' });
  const [rates, setRates] = useState<PricingRate[]>([]);
  const [saving, setSaving] = useState(false);
  const errors = useFormErrors<'price' | 'discount' | 'free'>();
  const id = line ? lineItemId(line) : null;

  useEffect(() => {
    if (!line) return;
    setForm(lineFormOf(line));
    setRates([]);
    errors.clearAll();
    // Only when another line opens: typing must not be reset by the bill's own updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The batch's saved rates, read when the sheet opens; without them the sheet still works.
  useEffect(() => {
    if (!id) return;
    let live = true;
    client.lotsByIds([id]).then(
      (lots) => {
        if (live) setRates(lots[0]?.rates ?? []);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client, id]);

  if (!line) return null;
  const current = line;
  const choices = rateChoices(rates);
  const mrp = Number(current.maximumRetailPrice) || 0;
  const showMrp = mrp > 0 && Math.abs(mrp - (Number(current.priceToRetail) || 0)) > 0.0001;

  async function send(edit: LineEdit) {
    setSaving(true);
    try {
      await onSave(current, edit);
    } finally {
      setSaving(false);
    }
  }

  function save() {
    const { edit, problems } = lineEditFrom(current, form);
    const ok = errors.show({
      price: problems.price ? t('sellLine.priceProblem') : undefined,
      discount: problems.discount ? t('sellLine.discountProblem') : undefined,
      free: problems.free ? t('sellLine.freeProblem') : undefined,
    });
    if (!ok) return;
    if (!edit) {
      onClose();
      return;
    }
    void send(edit);
  }

  function pickRate(value: string) {
    if (value === MRP_CHOICE) {
      void send({ price: mrp });
      return;
    }
    const choice = choices.find((c) => c.name === value);
    if (choice) void send(choice.edit);
  }

  const set = (key: keyof LineForm) => (value: string) =>
    setForm((f) => ({
      ...f,
      [key]: value.replace(key === 'price' || key === 'discount' ? /[^0-9.]/g : /[^0-9]/g, ''),
    }));

  return (
    <BottomSheet
      visible
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('sellLine.title')}
      testID={testID}
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText color="textSecondary" testID={`${testID}-name`}>
          {current.name}
        </AppText>
        <FieldRow shares={[1, 1]}>
          <FormField
            label={t('sellLine.price')}
            value={form.price}
            onChangeText={errors.changing('price', set('price'))}
            numeric="decimal"
            prefix={t('payment.rupeeSign')}
            selectTextOnFocus
            {...errors.field('price')}
            testID={`${testID}-price`}
          />
          <FormField
            label={t('sellLine.discount')}
            value={form.discount}
            onChangeText={errors.changing('discount', set('discount'))}
            numeric="decimal"
            suffix={t('sellLine.percent')}
            {...errors.field('discount')}
            testID={`${testID}-discount`}
          />
        </FieldRow>
        {showMrp || choices.length > 0 ? (
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('sellLine.rates')}
            </AppText>
            <ChoiceChips
              choices={[
                ...(showMrp
                  ? [{ value: MRP_CHOICE, label: `${t('sellLine.mrp')} ${rupees(mrp)}` }]
                  : []),
                ...choices.map((c) => ({ value: c.name, label: `${c.name} ${rupees(c.price)}` })),
              ]}
              value={current.appliedRateName ?? ''}
              onChange={pickRate}
              label={t('sellLine.rates')}
              layout="scroll"
              testID={`${testID}-rate`}
            />
          </View>
        ) : null}
        <View style={{ gap: tokens.space.xs }}>
          <AppText variant="secondary" color="textSecondary">
            {t('sellLine.freeTitle')}
          </AppText>
          <FieldRow shares={[1, 1]}>
            <FormField
              label={t('sellLine.payFor')}
              value={form.payFor}
              onChangeText={errors.changing('free', set('payFor'))}
              numeric="whole"
              error={errors.errors.free}
              testID={`${testID}-pay-for`}
            />
            <FormField
              label={t('sellLine.free')}
              value={form.free}
              onChangeText={errors.changing('free', set('free'))}
              numeric="whole"
              testID={`${testID}-free`}
            />
          </FieldRow>
          {errors.errors.free ? null : (
            <AppText variant="secondary" color="textSecondary">
              {t('sellLine.freeHelper')}
            </AppText>
          )}
        </View>
        <PrimaryButton
          label={t('sellLine.save')}
          onPress={save}
          loading={saving}
          testID={`${testID}-save`}
        />
        <TextButton
          label={t('sellLine.remove')}
          onPress={() => onRemove(current)}
          testID={`${testID}-remove`}
        />
      </View>
    </BottomSheet>
  );
}
