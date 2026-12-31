/**
 * − quantity + on a bill line. Each button is a 48 dp target; the number between them is read by
 * TalkBack as part of the buttons' labels, so it is hidden itself.
 */
import { View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

export interface QuantityStepperProps {
  quantity: number;
  onMinus: () => void;
  onPlus: () => void;
  minusLabel: string;
  plusLabel: string;
  testID?: string;
}

const STEP_ICON = 20;
const VALUE_WIDTH = 36;

export function QuantityStepper({
  quantity,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
  testID,
}: QuantityStepperProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: tokens.radius.pill,
        borderWidth: 1,
        borderColor: tokens.color.borderStrong,
      }}
      testID={testID}
    >
      <IconButton
        icon="minus"
        size={STEP_ICON}
        label={minusLabel}
        onPress={onMinus}
        testID={testID ? `${testID}-minus` : undefined}
      />
      <AppText
        align="center"
        style={{ minWidth: VALUE_WIDTH }}
        importantForAccessibility="no"
        testID={testID ? `${testID}-value` : undefined}
      >
        {String(quantity)}
      </AppText>
      <IconButton
        icon="plus"
        size={STEP_ICON}
        label={plusLabel}
        onPress={onPlus}
        testID={testID ? `${testID}-plus` : undefined}
      />
    </View>
  );
}
