import '@/global.css';

import {
  Rubik_400Regular,
  Rubik_500Medium,
  Rubik_600SemiBold,
  Rubik_700Bold,
  Rubik_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/rubik';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { useAppState } from '@/server/hooks';
import { useOnboarding } from '@/state/onboarding';
import { colors } from '@/ui/tokens';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

// Refetch the game when the app comes back to the foreground (TanStack Query's React Native guide).
function onAppStateChange(status: AppStateStatus): void {
  if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
}

// The slot sheet opens at about two thirds of the screen and can be dragged to full height.
const SLOT_SHEET_DETENTS = [0.65, 1];
const SLOT_SHEET_CORNER_RADIUS = 24;
// The splash waits this long at most for the first snapshot; after that the screens show their own
// loading view. An offline start with an expired token can take about 30 s to fail (supabase-js
// retries the refresh), and a splash that long looks frozen.
const SPLASH_MAX_MS = 2500;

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
  const { status } = useAppState();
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
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
        <Stack.Protected guard={!showOnboarding}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="slot/[slotId]"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: SLOT_SHEET_DETENTS,
              sheetGrabberVisible: true,
              sheetCornerRadius: SLOT_SHEET_CORNER_RADIUS,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
        </Stack.Protected>
        <Stack.Protected guard={showOnboarding}>
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
