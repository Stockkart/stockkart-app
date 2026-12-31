/**
 * The StockKart building mark at the top of Sign in: navy in the light theme, white in the dark
 * one (the owner's rule for the logo: one solid colour, never a gradient). Decoration: the screen's
 * title names the app, so the mark is hidden from TalkBack.
 */
import { Image } from 'react-native';

import { useTheme } from '../theme';
import { APP_MARK_SIZE } from './layout';
import logoDark from '../../assets/logo-dark.png';
import logoLight from '../../assets/logo-light.png';

export interface AppMarkProps {
  /** Width in dp; `APP_MARK_SIZE` by default (the building is wider than tall). */
  size?: number;
  testID?: string;
}

/** The building's height as a share of its width. */
const ASPECT = 0.56;

export function AppMark({ size = APP_MARK_SIZE, testID }: AppMarkProps) {
  const { scheme } = useTheme();
  return (
    <Image
      source={scheme === 'dark' ? logoDark : logoLight}
      style={{ width: size, height: size * ASPECT }}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    />
  );
}
