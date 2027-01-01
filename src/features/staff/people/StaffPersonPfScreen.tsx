/**
 * PF, ESI and professional tax of one person (the web's block of the employee form): the UAN and
 * the ESI number, and whether the person is in PF, in ESI and pays professional tax. They take
 * effect only where the shop has switched PF, ESI or the tax on (Staff settings); the screen says
 * which are off. For a login that sees salaries; saving needs ADD_EDIT_EMPLOYEES.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  AppText,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import {
  statutoryLine,
  statutoryOf,
  statutoryPatch,
  statutoryProblems,
  type StatutoryValues,
} from './payment';
import { PersonTopic, usePerson } from './personKit';

type YesNo = 'YES' | 'NO';

export function StaffPersonPfScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonPf'>>();
  const { tokens } = useTheme();
  const person = usePerson(route.params.id);
  const settings = useLoad(() => client.peopleSettings().catch(() => null), [client]);
  const form = useFormErrors<'uan' | 'esiNumber'>();
  const [values, setValues] = useState<StatutoryValues | null>(null);
  const employee = person.employee;

  useEffect(() => {
    if (employee && !values) setValues(statutoryOf(employee));
  }, [employee, values]);

  async function save() {
    if (!values || person.saving) return;
    if (!form.show(statutoryProblems(values))) return;
    if (await person.save(statutoryPatch(values))) navigation.goBack();
  }

  const shop = settings.state.data?.statutory ?? null;
  const allOff =
    settings.state.data != null && !shop?.pfEnabled && !shop?.esiEnabled && !shop?.ptEnabled;
  const yesNo = (yes: string, no: string): readonly Choice<YesNo>[] => [
    { value: 'YES', label: yes },
    { value: 'NO', label: no },
  ];
  const choice = (
    key: 'inPf' | 'inEsi' | 'paysPt',
    label: string,
    yes: string,
    no: string,
    testID: string,
  ) =>
    values ? (
      <View style={{ gap: tokens.space.xs }}>
        <AppText>{label}</AppText>
        <ChoiceChips
          choices={yesNo(yes, no)}
          value={values[key] ? 'YES' : 'NO'}
          onChange={(v) => setValues({ ...values, [key]: v === 'YES' })}
          layout="fill"
          label={label}
          testID={testID}
        />
      </View>
    ) : null;

  return (
    <PersonTopic
      title={t('staffPersonPf.title')}
      testID="person-pf"
      person={person}
      scrollRef={form.scrollRef}
      allowed={(gate) => gate.can('VIEW_SALARIES')}
      footer={(e, gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && !e.payHidden ? (
          <PrimaryButton
            label={t('staffPersonPf.save')}
            onPress={() => void save()}
            loading={person.saving}
            disabled={person.saving}
            testID="person-pf-save"
          />
        ) : null
      }
    >
      {(e, gate) =>
        !gate.can('ADD_EDIT_EMPLOYEES') || e.payHidden || !values ? (
          <ListCard testID="person-pf-shown">
            <ListRow
              icon="shield"
              label={statutoryLine(e.statutory)}
              last
              testID="person-pf-line"
            />
          </ListCard>
        ) : (
          <View style={{ gap: tokens.space.sm }}>
            {allOff ? (
              <Notice tone="info" title={t('staffPersonPf.shopOff')} testID="person-pf-shop-off" />
            ) : null}
            <FormField
              label={t('staffPersonPf.uan')}
              value={values.uan}
              onChangeText={form.changing('uan', (uan: string) => setValues({ ...values, uan }))}
              numeric="whole"
              maxLength={14}
              autoComplete="off"
              helper={t('staffPersonPf.uanHelper')}
              {...form.field('uan')}
              testID="person-pf-uan"
            />
            {choice(
              'inPf',
              t('staffPersonPf.pf'),
              t('staffPersonPf.inPf'),
              t('staffPersonPf.notInPf'),
              'person-pf-pf',
            )}
            <FormField
              label={t('staffPersonPf.esiNumber')}
              value={values.esiNumber}
              onChangeText={form.changing('esiNumber', (esiNumber: string) =>
                setValues({ ...values, esiNumber }),
              )}
              numeric="whole"
              maxLength={20}
              autoComplete="off"
              helper={t('staffPersonPf.esiHelper')}
              {...form.field('esiNumber')}
              testID="person-pf-esi-number"
            />
            {choice(
              'inEsi',
              t('staffPersonPf.esi'),
              t('staffPersonPf.inEsi'),
              t('staffPersonPf.notInEsi'),
              'person-pf-esi',
            )}
            {choice(
              'paysPt',
              t('staffPersonPf.pt'),
              t('staffPersonPf.paysPt'),
              t('staffPersonPf.noPtShort'),
              'person-pf-pt',
            )}
          </View>
        )
      }
    </PersonTopic>
  );
}
