/**
 * The app's component kit. Every component reads colours through `useTheme()` (no colour literal
 * outside `theme/tokens.ts`), spreads `TEXT_SCALING` on its text, carries an `accessibilityRole`
 * and label, and, when tappable, measures at least 48 × 48 dp to the touch (`layout.ts`). Cards
 * follow `surfaces.ts`. Most pieces come from the Stockkart Team app's kit; `Card`, `Notice`,
 * `QuantityStepper`, `ChoiceChips`, `SearchField` and `BarChart` are this app's.
 */
export { talkbackLabel } from './a11y';
export { AppMark, type AppMarkProps } from './AppMark';
export { AppText, type AppTextProps } from './AppText';
export { BarChart, barHeights, type Bar, type BarChartProps } from './BarChart';
export { BottomSheet, type BottomSheetProps } from './BottomSheet';
export type { ButtonProps, ButtonVariant } from './Button';
export { Card, type CardProps } from './Card';
export { Chip, type ChipProps, type ChipTone } from './Chip';
export {
  ChoiceChips,
  type Choice,
  type ChoiceChipsLayout,
  type ChoiceChipsProps,
} from './ChoiceChips';
export { ConfirmSheet, type ConfirmSheetProps } from './ConfirmSheet';
export { DangerButton, type DangerButtonProps } from './DangerButton';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { FormField, labelFloats, numericKeyboard, type FormFieldProps } from './FormField';
export {
  FieldRow,
  FieldShell,
  fieldBox,
  type FieldRowProps,
  type FieldShellProps,
} from './fieldParts';
export { useFieldChain, nextInChain, type FieldChain, type FieldChainProps } from './useFieldChain';
export { useFormErrors, messagesOf, type FormErrors, type FormProblems } from './useFormErrors';
export { Collapsible, type CollapsibleProps } from './Collapsible';
export { SummaryBar, type SummaryBarProps } from './SummaryBar';
export { Icon, ICON_NAMES, type IconName, type IconProps } from './Icon';
export { IconButton, type IconButtonProps } from './IconButton';
export {
  APP_MARK_SIZE,
  BUTTON_HEIGHT,
  BUTTON_ICON_SIZE,
  CHIP_HEIGHT,
  CHIP_ICON_SIZE,
  hitSlopFor,
  INPUT_HEIGHT,
  MIN_TOUCH,
  ROW_CHEVRON_SIZE,
  ROW_HEIGHT,
  ROW_ICON_CIRCLE,
  ROW_ICON_SIZE,
  SCREEN_PADDING,
  TEXT_BUTTON_HEIGHT,
  TOUCH_GAP,
} from './layout';
export {
  ListCard,
  ListRow,
  type ListCardProps,
  type ListRowConfirm,
  type ListRowProps,
  type ListRowTone,
} from './ListRow';
export { Notice, type NoticeProps, type NoticeTone } from './Notice';
export { PrimaryButton, type PrimaryButtonProps } from './PrimaryButton';
export { QuantityStepper, type QuantityStepperProps } from './QuantityStepper';
export { RefreshScroll, type RefreshScrollProps } from './RefreshScroll';
export { Screen, type ScreenProps } from './Screen';
export { SearchField, type SearchFieldProps } from './SearchField';
export { SecondaryButton, type SecondaryButtonProps } from './SecondaryButton';
export {
  Skeleton,
  SkeletonBlock,
  SkeletonList,
  SKELETON_MIN_OPACITY,
  SKELETON_PULSE_MS,
  type SkeletonBlockProps,
  type SkeletonListProps,
} from './Skeleton';
export { cardFrame, elevatedCard } from './surfaces';
export { TextButton, type TextButtonProps } from './TextButton';
export {
  moreAction,
  MORE_ACTIONS_ICON,
  TopBar,
  TOP_BAR_ICON_SIZE,
  type TopBarAction,
  type TopBarProps,
} from './TopBar';
export { addMonths, monthGrid, monthOf } from './calendarGrid';
export { DateSheet, dayLabel, type DateSheetProps } from './DateSheet';
export { OptionSheet, type Option, type OptionSheetProps } from './OptionSheet';
export { PickerField, type PickerFieldProps } from './PickerField';
export { ScanCodeSheet, type ScanCodeSheetProps } from './ScanCodeSheet';
export { QrCode, QR_QUIET, type QrCodeProps } from './QrCode';
export { qrMatrix, qrPath, type QrLevel } from './qrMatrix';
