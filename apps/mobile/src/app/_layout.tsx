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
import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { useAppState } from '@/server/hooks';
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

/** Fonts, then sign-in and the first snapshot; the splash screen stays up until both are known. */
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
  // A font that fails to load falls back to the system font; the app still opens. A failed load
  // also opens it: the screens show the error and a Retry.
  const ready = (fontsLoaded || fontError !== null) && status !== 'loading';

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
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
      </Stack>
    </>
  );
}
