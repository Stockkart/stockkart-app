/**
 * Edit shop profile (the web's Profile "Edit profile" form): tagline and address, then
 * `PATCH /shops/active-shop`. An empty tagline clears it. The address is sent whole (the server
 * replaces it) with the stored country; the server's refusal is shown word for word.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { ShopDetail } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  FieldRow,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  formOf,
  pinInput,
  profileErrors,
  stateOptions,
  updateRequest,
  type ProfileErrors,
  type ProfileForm,
} from './profileView';

export function EditShopProfileScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.activeShop(), [client, shop.shopId]);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saving, setSaving] = useState(false);
  const [pickingState, setPickingState] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const detail: ShopDetail | null = state.data;

  useEffect(() => {
    if (detail && !form) setForm(formOf(detail));
  }, [detail, form]);

  function set<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function save() {
    if (!form || !detail || saving) return;
    const problems = profileErrors(form);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setSaving(true);
    setFailure(null);
    try {
      await client.updateActiveShop(updateRequest(form, detail));
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const loadFailure = state.status === 'failed' ? errorText(state.error) : null;
  const saveFailure = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('profile.editTitle')}
      onBack={() => navigation.goBack()}
      backTestID="profile-edit-back"
      scroll
      testID="profile-edit"
      footer={
        form ? (
          <PrimaryButton
            label={t('profile.save')}
            onPress={() => void save()}
            loading={saving}
            testID="profile-save"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {loadFailure ? (
          <Notice
            tone="danger"
            title={loadFailure.title}
            action={{ label: t('common.retry'), icon: 'refresh', onPress: reload }}
            testID="profile-edit-load-error"
          />
        ) : null}
        {saveFailure ? (
          <Notice
            tone="danger"
            title={saveFailure.title}
            line={saveFailure.line}
            testID="profile-edit-error"
          />
        ) : null}
        {!form ? (
          loadFailure ? null : (
            <SkeletonList rows={4} testID="profile-edit-loading" />
          )
        ) : (
          <>
            <FormField
              label={t('profile.tagline')}
              value={form.tagline}
              onChangeText={(v) => set('tagline', v)}
              maxLength={120}
              helper={t('profile.taglineHelper')}
              testID="profile-tagline-field"
            />
            <FormField
              label={t('profile.address1')}
              value={form.primaryAddress}
              onChangeText={(v) => set('primaryAddress', v)}
              error={errors.primaryAddress}
              testID="profile-address1"
            />
            <FormField
              label={t('profile.address2')}
              value={form.secondaryAddress}
              onChangeText={(v) => set('secondaryAddress', v)}
              testID="profile-address2"
            />
            <FieldRow shares={[1.4, 1]}>
              <FormField
                label={t('profile.city')}
                value={form.city}
                onChangeText={(v) => set('city', v)}
                error={errors.city}
                testID="profile-city"
              />
              <FormField
                label={t('profile.pin')}
                value={form.pin}
                onChangeText={(v) => set('pin', pinInput(v))}
                numeric="whole"
                maxLength={6}
                error={errors.pin}
                testID="profile-pin"
              />
            </FieldRow>
            <PickerField
              label={t('profile.state')}
              value={form.state}
              placeholder={t('profile.statePick')}
              onPress={() => setPickingState(true)}
              error={errors.state}
              testID="profile-state"
            />
          </>
        )}
      </View>
      <OptionSheet
        visible={pickingState}
        title={t('profile.state')}
        options={stateOptions(form?.state ?? '')}
        value={form?.state ?? null}
        onPick={(name) => {
          set('state', name);
          setPickingState(false);
        }}
        onCancel={() => setPickingState(false)}
        testID="profile-state-sheet"
      />
    </Screen>
  );
}
