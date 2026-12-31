/**
 * Pick one value from a list in a bottom sheet: units, GST rates, states. A search box shows for
 * long lists; the chosen value has a check. Replaces native pickers (the owner's rule: no native
 * dropdowns).
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { MIN_TOUCH } from './layout';
import { SearchField } from './SearchField';

export interface Option {
  value: string;
  label: string;
  /** A second line ("Stock counted in bags."). */
  line?: string;
}

export interface OptionSheetProps {
  visible: boolean;
  title: string;
  options: readonly Option[];
  value: string | null;
  onPick: (value: string) => void;
  onCancel: () => void;
  testID?: string;
}

/** Lists longer than this get a search box. */
const SEARCH_FROM = 8;

export function OptionSheet({
  visible,
  title,
  options,
  value,
  onPick,
  onCancel,
  testID,
}: OptionSheetProps) {
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (visible) setQuery('');
  }, [visible]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
    >
      <AppText
        variant="heading"
        accessibilityRole="header"
        style={{ marginBottom: tokens.space.sm }}
      >
        {title}
      </AppText>
      {options.length > SEARCH_FROM ? (
        <View style={{ marginBottom: tokens.space.sm }}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t('common.search')}
            label={t('common.search')}
            clearLabel={t('common.clear')}
            testID={testID ? `${testID}-search` : undefined}
          />
        </View>
      ) : null}
      <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
        {shown.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.line ? `${option.label}. ${option.line}` : option.label}
              onPress={() => onPick(option.value)}
              style={({ pressed }) => ({
                minHeight: MIN_TOUCH,
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.space.sm,
                paddingVertical: tokens.space.sm,
                borderBottomWidth: 1,
                borderBottomColor: tokens.color.borderDefault,
                opacity: pressed ? 0.7 : 1,
              })}
              testID={testID ? `${testID}-option-${option.value}` : undefined}
            >
              <View style={{ flex: 1 }}>
                <AppText>{option.label}</AppText>
                {option.line ? (
                  <AppText variant="secondary" color="textSecondary">
                    {option.line}
                  </AppText>
                ) : null}
              </View>
              {selected ? <Icon name="check" size={20} color="brand" /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}
