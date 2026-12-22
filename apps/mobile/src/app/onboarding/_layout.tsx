import { Stack } from 'expo-router';

import { colors } from '@/ui/tokens';

/** Welcome, then the Import Summary. No back gesture: the import cannot be undone. */
export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="summary" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
