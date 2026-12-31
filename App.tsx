import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createServices } from './src/app/deps';
import { ServicesProvider } from './src/app/services';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAppFonts } from './src/theme/fonts';
import { ThemeProvider } from './src/theme/ThemeProvider';
import { useTheme, type ThemeOverride } from './src/theme/useTheme';

/**
 * Root component: loads the bundled typeface before anything is drawn, builds the app's services
 * once (`src/app/deps.ts`), reads the stored session and theme, and mounts the navigator inside the
 * theme. The theme choice is written back to the secure store on every change.
 */
export function App() {
  const fontsReady = useAppFonts();
  const services = useMemo(() => createServices(), []);
  const [override, setOverride] = useState<ThemeOverride>('system');

  useEffect(() => {
    services.store
      .theme()
      .then(setOverride)
      .catch(() => undefined);
    void services.session.start();
  }, [services]);

  if (!fontsReady) {
    // Nothing is drawn in the system font and re-laid out a moment later; the splash stays.
    return null;
  }
  return (
    <SafeAreaProvider>
      <ServicesProvider value={services}>
        <ThemeProvider
          override={override}
          onOverrideChange={(next) => {
            setOverride(next);
            void services.store.saveTheme(next).catch(() => undefined);
          }}
        >
          <ThemedNavigation />
        </ThemeProvider>
      </ServicesProvider>
    </SafeAreaProvider>
  );
}

/** The navigation container in the current theme's colours, and the matching status bar. */
function ThemedNavigation() {
  const { scheme, tokens } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: tokens.color.brand,
      background: tokens.color.bgCanvas,
      card: tokens.color.bgElevated,
      text: tokens.color.textPrimary,
      border: tokens.color.borderDefault,
    },
  };
  return (
    <NavigationContainer theme={theme}>
      <RootNavigator />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </NavigationContainer>
  );
}
