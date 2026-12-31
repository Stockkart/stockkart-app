/**
 * "Split the refund" under a return's method chips: pick the second way, type how much goes back
 * the first way, and the rest shows on the second. The amounts are typed against an "about"
 * figure (a return has no server preview); the server keeps the same shares on its exact amount.
 */
import { View } from 'react-native';

import type { ReturnMethod } from '../../api/contracts';
import {
  AppText,
  Card,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  TextButton,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { rupees } from '../../lib/money';
import { useTheme } from '../../theme';
import { parseAmount } from '../sell/payView';
import type { RefundSplitChoice } from './returnsView';

const METHOD: Record<ReturnMethod, StringId> = {
  CASH: 'returns.cash',
  ONLINE: 'returns.upi',
  CREDIT: 'returns.credit',
};

const AMOUNT: Record<ReturnMethod, StringId> = {
  CASH: 'pay.splitAmountCash',
  ONLINE: 'pay.splitAmountUpi',
  CREDIT: 'pay.splitAmountCredit',
};

const REST: Record<ReturnMethod, StringId> = {
  CASH: 'pay.restCash',
  ONLINE: 'pay.restUpi',
  CREDIT: 'pay.restCredit',
};

export interface RefundSplitProps {
  /** The ways this return may be paid back. */
  methods: readonly ReturnMethod[];
  first: ReturnMethod;
  /** About what the return comes to; 0 until items are chosen. */
  about: number;
  value: RefundSplitChoice;
  onChange: (value: RefundSplitChoice) => void;
  /** Shown under the amount box after Confirm was pressed with an unusable amount. */
  error?: string;
  testID: string;
}

export function RefundSplit({
  methods,
  first,
  about,
  value,
  onChange,
  error,
  testID,
}: RefundSplitProps) {
  const { tokens } = useTheme();
  const others = methods.filter((m) => m !== first);
  if (others.length === 0) return null;

  if (!value.second) {
    return (
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="secondary" color="textSecondary" testID={`${testID}-about`}>
          {about > 0 ? t('returns.about', { amount: rupees(about) }) : t('returns.amountAfter')}
        </AppText>
        {about > 0 ? (
          <ListCard>
            <ListRow
              icon="plus"
              label={t('returns.split')}
              line={t('pay.splitLine')}
              onPress={() => onChange({ second: others[0] ?? null, firstText: '' })}
              last
              testID={`${testID}-start`}
            />
          </ListCard>
        ) : null}
      </View>
    );
  }

  const second = others.includes(value.second) ? value.second : others[0] ?? first;
  const typed = parseAmount(value.firstText);
  const rest = typed != null && typed > 0 && typed < about ? about - typed : null;
  return (
    <Card testID={`${testID}-card`}>
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary" testID={`${testID}-about`}>
          {t('returns.aboutSplit', { amount: rupees(about) })}
        </AppText>
        <FormField
          label={t(AMOUNT[first])}
          value={value.firstText}
          onChangeText={(v: string) => onChange({ second, firstText: v.replace(/[^0-9.]/g, '') })}
          numeric="decimal"
          prefix={t('payment.rupeeSign')}
          error={error}
          testID={`${testID}-amount`}
        />
        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="secondary" color="textSecondary">
            {t('pay.restBy')}
          </AppText>
          <ChoiceChips
            choices={others.map((m) => ({ value: m, label: t(METHOD[m]) }))}
            value={second}
            onChange={(next: ReturnMethod) =>
              onChange({ second: next, firstText: value.firstText })
            }
            label={t('pay.restBy')}
            layout="fill"
            testID={`${testID}-second`}
          />
        </View>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: tokens.space.md }}
        >
          <AppText style={{ flex: 1 }}>{t(REST[second])}</AppText>
          <AppText variant="heading" testID={`${testID}-rest`}>
            {rest != null ? rupees(rest) : t('pay.restBlank')}
          </AppText>
        </View>
        <TextButton
          label={t('returns.splitOff')}
          onPress={() => onChange({ second: null, firstText: '' })}
          testID={`${testID}-off`}
        />
      </View>
    </Card>
  );
}
