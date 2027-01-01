import '@/global.css';

// From their own files: the package index would put all 14 styles in the app.
import { Rubik_400Regular } from '@expo-google-fonts/rubik/400Regular';
import { Rubik_500Medium } from '@expo-google-fonts/rubik/500Medium';
import { Rubik_600SemiBold } from '@expo-google-fonts/rubik/600SemiBold';
import { Rubik_700Bold } from '@expo-google-fonts/rubik/700Bold';
import { Rubik_800ExtraBold } from '@expo-google-fonts/rubik/800ExtraBold';
import { useFonts } from '@expo-google-fonts/rubik/useFonts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform, View, type AppStateStatus } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppState } from '@/server/hooks';
import { OpenSync } from '@/server/OpenSync';
import { finishOnboarding, useOnboarding } from '@/state/onboarding';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

// Fails only where there is no native splash screen (web); the app then simply opens.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient();

// Refetch the game when the app comes back to the foreground (TanStack Query's React Native guide).
function onAppStateChange(status: AppStateStatus): void {
  if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
}

// The slot sheet opens at about two thirds of the screen and can be dragged to full height.
const SLOT_SHEET_DETENTS = [0.65, 1];
// The style sheet is short and leaves the room above it visible.
const STYLE_SHEET_DETENTS = [0.5, 1];
const SHEET_CORNER_RADIUS = 24;
// The splash waits this long at most for the first snapshot; after that the screens show their own
// loading view. An offline start with an expired token can take about 30 s to fail (supabase-js
// retries the refresh), and a splash that long looks frozen.
const SPLASH_MAX_MS = 2500;

/**
 * Expo Router wraps this layout, and so every screen, in this boundary: an unexpected render error
 * shows this screen instead of a blank one. Restart drops the cached game, so it is read again from
 * the server, and draws the app again from the top.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    console.warn('Fitheon: a screen crashed', error);
    // The error may have come before the splash screen was hidden.
    SplashScreen.hideAsync().catch(() => undefined);
  }, [error]);

  const restart = () => {
    queryClient.clear();
    finishOnboarding();
    retry().catch(() => undefined);
  };

  return (
    <View
      className="flex-1 items-center justify-center bg-ink px-8"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      accessibilityLiveRegion="polite">
      <StatusBar style="light" />
      <Text className="font-semibold text-lg" accessibilityRole="header">
        Something went wrong
      </Text>
      <Text className="mt-1 text-center text-sm text-muted">
        The app ran into a problem it did not expect. Your gym is safe on the server.
      </Text>
      <View className="mt-4">
        <Button label="Restart" onPress={restart} />
      </View>
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', onAppStateChange);
    return () => subscription.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <RootStack />
    </QueryClientProvider>
  );
}

/**
 * Fonts, then sign-in and the first snapshot; the splash screen stays up until both are known.
 * A session without a profile on the server sees the onboarding (E6), which stays open until its
 * import summary was seen; everyone else sees the tabs, which show their own loading and errors.
 */
function RootStack() {
  const [fontsLoaded, fontError] = useFonts({
    Rubik_400Regular,
    Rubik_500Medium,
    Rubik_600SemiBold,
    Rubik_700Bold,
    Rubik_800ExtraBold,
  });
  // Starts sign-in and the snapshot read at once; the screens read the same cached query.
  const { status, app } = useAppState();
  const onboarding = useOnboarding();
  const showOnboarding = status === 'onboarding' || onboarding.active;
  const [waitedEnough, setWaitedEnough] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaitedEnough(true), SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, []);
  // A font that fails to load falls back to the system font; the app still opens. A failed or slow
  // load also opens it: the screens show the loading view, or the error and a Retry.
  const ready = (fontsLoaded || fontError !== null) && (status !== 'loading' || waitedEnough);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
      {app !== null && !showOnboarding && <OpenSync key={app.playerId} startedAt={app.startedAt} />}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
        {/* Each group names where a blocked route goes: SDK 58 no longer falls back by declaration
            order, and the always-open account screen would otherwise be chosen. The installed
            expo-router takes a link here (newer docs use a route name). */}
        <Stack.Protected guard={!showOnboarding} redirectTo="/onboarding">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="slot/[slotId]"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: SLOT_SHEET_DETENTS,
              sheetGrabberVisible: true,
              sheetCornerRadius: SHEET_CORNER_RADIUS,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen
            name="style"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: STYLE_SHEET_DETENTS,
              sheetGrabberVisible: true,
              sheetCornerRadius: SHEET_CORNER_RADIUS,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="goal" options={{ presentation: 'modal' }} />
          <Stack.Screen name="setup-guide" options={{ presentation: 'modal' }} />
          <Stack.Screen name="welcome-back" options={{ presentation: 'fullScreenModal' }} />
        </Stack.Protected>
        <Stack.Protected guard={showOnboarding} redirectTo="/(tabs)">
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        </Stack.Protected>
        {/* Save your progress / Log in: open from the tabs and from the onboarding. */}
        <Stack.Screen name="account" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
}
