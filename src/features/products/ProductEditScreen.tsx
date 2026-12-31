/**
 * Edit details: the desktop's product-details Edit on a phone. Only the boxes this user may change
 * show (`productEdit.editableCoreFields`, and the shop's own fields such as batch and expiry in a
 * pharmacy or the ingredient type in a cafe). Save sends only what changed
 * (`PUT /inventory/{id}`); a server refusal (a short HSN, a barcode in use) is shown word for
 * word. Prices are on Change price and the alert level on the product page; deals, item type,
 * pack size and the purchase discount stay on the computer.
 */
import type { SchemaField } from '@stockkart/shop-rules';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  DateSheet,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  ScanCodeSheet,
  Screen,
  TextButton,
  useFormErrors,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { dayText } from '../../lib/dateText';
import { errorText } from '../../lib/errors';
import { todayIst } from '../../lib/today';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  editableCoreFields,
  editableExtraFields,
  hsnInput,
  productChanges,
  productFormOf,
  type CoreField,
  type ProductForm,
  type ProductProblem,
} from './productEdit';

const LABEL: Record<CoreField, StringId> = {
  name: 'productEdit.name',
  companyName: 'product.company',
  barcode: 'product.barcode',
  location: 'product.location',
  hsn: 'product.hsn',
  description: 'product.description',
};

const PROBLEM: Record<ProductProblem, StringId> = {
  missing: 'productEdit.missing',
  hsnShape: 'productEdit.hsnShape',
  notNumber: 'productEdit.notNumber',
  cannotEmpty: 'productEdit.cannotEmpty',
};

export function ProductEditScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { item } = useRoute<RouteProp<RootParams, 'ProductEdit'>>().params;
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const core = editableCoreFields(access);
  const extras = editableExtraFields(
    access,
    shopData.state.status === 'ready' ? shopData.state.data.stockFields : [],
  );
  const [form, setForm] = useState<ProductForm>(() => productFormOf(item, extras));
  const errors = useFormErrors<string>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [making, setMaking] = useState(false);
  const [picking, setPicking] = useState<SchemaField | null>(null);
  const inFlight = useRef(false);

  // The vertical boxes fill once the shop's fields have loaded.
  const extraKeys = extras.map((f) => f.key).join('|');
  const [filledFor, setFilledFor] = useState(extraKeys);
  if (filledFor !== extraKeys) {
    setFilledFor(extraKeys);
    setForm((now) => ({ ...productFormOf(item, extras), ...now }));
  }

  const set = (key: string) =>
    errors.changing(key, (value: string) => {
      setNote(null);
      setForm((now) => ({ ...now, [key]: value }));
    });

  async function makeBarcode() {
    if (making) return;
    setMaking(true);
    setFailure(null);
    try {
      const made = await client.generateBarcodes(1);
      const code = made[0]?.code;
      if (code) set('barcode')(code);
    } catch (error) {
      setFailure(error);
    } finally {
      setMaking(false);
    }
  }

  async function save() {
    const { update, problems, changed } = productChanges(item, form, core, extras);
    setNote(null);
    setFailure(null);
    const messages: Record<string, string> = {};
    for (const [key, problem] of Object.entries(problems)) messages[key] = t(PROBLEM[problem]);
    if (!errors.show(messages)) return;
    if (!changed) {
      setNote(t('pricing.nothingChanged'));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await client.updateProduct(item.id, update);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const nothing = core.length === 0 && extras.length === 0;
  const loadingAccess = shopData.state.status === 'loading';

  return (
    <Screen
      title={t('productEdit.title')}
      onBack={() => navigation.goBack()}
      backTestID="product-edit-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="product-edit"
      footer={
        nothing ? undefined : (
          <PrimaryButton
            label={t('productEdit.save')}
            onPress={() => void save()}
            loading={saving}
            testID="product-edit-save"
          />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="product-edit-error"
          />
        ) : null}
        {note ? <Notice tone="info" title={note} testID="product-edit-note" /> : null}
        {nothing && !loadingAccess ? (
          <Notice tone="info" title={t('productEdit.viewOnly')} testID="product-edit-view-only" />
        ) : null}
        {nothing ? null : (
          <AppText variant="secondary" color="textSecondary">
            {t('productEdit.thisBatch')}
          </AppText>
        )}
        {core.map((field) =>
          field === 'barcode' ? (
            <View key={field} style={{ gap: tokens.space.xs }}>
              <FormField
                label={t(LABEL.barcode)}
                value={form.barcode ?? ''}
                onChangeText={set('barcode')}
                autoCapitalize="none"
                autoCorrect={false}
                {...errors.field('barcode')}
                testID="product-edit-barcode"
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
                <TextButton
                  label={t('productEdit.scanBarcode')}
                  icon="scan"
                  onPress={() => setScanning(true)}
                  style={{ width: 'auto' }}
                  testID="product-edit-scan"
                />
                <TextButton
                  label={t('productEdit.makeBarcode')}
                  icon="barcode"
                  onPress={() => void makeBarcode()}
                  loading={making}
                  style={{ width: 'auto' }}
                  testID="product-edit-make-barcode"
                />
              </View>
            </View>
          ) : (
            <FormField
              key={field}
              label={t(LABEL[field])}
              value={form[field] ?? ''}
              onChangeText={field === 'hsn' ? (text) => set('hsn')(hsnInput(text)) : set(field)}
              {...(field === 'hsn'
                ? { numeric: 'whole' as const, helper: t('productEdit.hsnHelper') }
                : {})}
              {...(field === 'description' ? { multiline: true } : {})}
              {...errors.field(field)}
              testID={`product-edit-${field}`}
            />
          ),
        )}
        {extras.map((field) => {
          const label = field.label || field.key;
          const value = form[field.key] ?? '';
          if (field.type === 'date') {
            return (
              <PickerField
                key={field.key}
                label={label}
                value={value ? dayText(value) || value : ''}
                placeholder={t('productEdit.pickDate')}
                icon="calendar"
                onPress={() => setPicking(field)}
                {...errors.field(field.key)}
                testID={`product-edit-${field.key}`}
              />
            );
          }
          if (field.type === 'enum') {
            return (
              <PickerField
                key={field.key}
                label={label}
                value={value}
                placeholder={t('productEdit.pickOne')}
                onPress={() => setPicking(field)}
                {...errors.field(field.key)}
                testID={`product-edit-${field.key}`}
              />
            );
          }
          return (
            <FormField
              key={field.key}
              label={label}
              value={value}
              onChangeText={set(field.key)}
              {...(field.type === 'number' ? { numeric: 'decimal' as const } : {})}
              {...errors.field(field.key)}
              testID={`product-edit-${field.key}`}
            />
          );
        })}
      </View>

      <ScanCodeSheet
        visible={scanning}
        title={t('productEdit.scanBarcode')}
        onCode={(code) => {
          setScanning(false);
          set('barcode')(code);
        }}
        onCancel={() => setScanning(false)}
        testID="product-edit-scan-sheet"
      />
      {picking?.type === 'date' ? (
        <DateSheet
          visible
          title={picking.label || picking.key}
          value={form[picking.key] || todayIst()}
          today={todayIst()}
          onDone={(day) => {
            set(picking.key)(day);
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
          testID="product-edit-date"
        />
      ) : null}
      {picking?.type === 'enum' ? (
        <OptionSheet
          visible
          title={picking.label || picking.key}
          options={(picking.values ?? []).map((v) => ({ value: v, label: v }))}
          value={form[picking.key] || null}
          onPick={(value) => {
            set(picking.key)(value);
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
          testID="product-edit-choice"
        />
      ) : null}
    </Screen>
  );
}
