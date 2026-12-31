/**
 * A "More details" disclosure: a 48 dp header row with a title, an optional summary of what is
 * inside ("None", "Delivery ₹ 50") and a chevron that points down while closed and up while open.
 * The content is drawn under the header only while open.
 *
 *   <Collapsible title="More details" summary={summary} testID="line-more">
 *     <FormField ... />
 *   </Collapsible>
 *
 * It keeps its own open state (`defaultOpen`), or is controlled with `open` + `onToggle`. Open it
 * from code when a field inside has an error, so the message is never hidden.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { talkbackLabel } from './a11y';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { MIN_TOUCH } from './layout';

export interface CollapsibleProps {
  title: string;
  /** Shown at the right of the title while closed: what is inside, in a word or two. */
  summary?: string;
  /** Open at first (uncontrolled). */
  defaultOpen?: boolean;
  /** Controlled: whether it is open. Use with `onToggle`. */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  /** `heading` for a section title, `body` (default) for a quiet "More details" row. */
  titleVariant?: 'body' | 'heading';
  children?: ReactNode;
  testID?: string;
}

const CHEVRON = 20;

export function Collapsible({
  title,
  summary,
  defaultOpen = false,
  open,
  onToggle,
  titleVariant = 'body',
  children,
  testID,
}: CollapsibleProps) {
  const { tokens } = useTheme();
  const [own, setOwn] = useState(defaultOpen);
  const shown = open ?? own;
  const toggle = () => {
    if (open === undefined) setOwn(!shown);
    onToggle?.(!shown);
  };
  return (
    <View testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={talkbackLabel(title, shown ? undefined : summary)}
        accessibilityState={{ expanded: shown }}
        onPress={toggle}
        style={({ pressed }) => ({
          minHeight: MIN_TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          opacity: pressed ? 0.7 : 1,
        })}
        testID={testID ? `${testID}-toggle` : undefined}
      >
        <AppText
          variant={titleVariant}
          color={titleVariant === 'heading' ? 'textPrimary' : 'brand'}
          style={{ flexShrink: 1 }}
        >
          {title}
        </AppText>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>
          {summary && !shown ? (
            <AppText
              variant="secondary"
              color="textSecondary"
              align="right"
              testID={testID ? `${testID}-summary` : undefined}
            >
              {summary}
            </AppText>
          ) : null}
        </View>
        <Icon
          name={shown ? 'chevronUp' : 'chevronDown'}
          size={CHEVRON}
          color="textSecondary"
          testID={testID ? `${testID}-chevron` : undefined}
        />
      </Pressable>
      {shown ? (
        <View
          style={{ paddingTop: tokens.space.sm }}
          testID={testID ? `${testID}-content` : undefined}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}
