/** The "More" sheet of a detail screen: its rarer actions as rows. */
import { View } from 'react-native';

import { AppText, BottomSheet, ListCard, ListRow, type IconName } from '../../components';
import { t } from '../../i18n';
import { useTheme } from '../../theme';

export interface SheetAction {
  key: string;
  label: string;
  line?: string;
  icon: IconName;
  onPress: () => void;
}

export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
  testID,
}: {
  visible: boolean;
  title: string;
  actions: readonly SheetAction[];
  onClose: () => void;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID={testID}
    >
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        <ListCard>
          {actions.map((a, i) => (
            <ListRow
              key={a.key}
              icon={a.icon}
              label={a.label}
              line={a.line}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              last={i === actions.length - 1}
              testID={testID ? `${testID}-${a.key}` : undefined}
            />
          ))}
        </ListCard>
      </View>
    </BottomSheet>
  );
}
