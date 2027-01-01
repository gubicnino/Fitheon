import { Stack } from 'expo-router';

import { colors } from '@/ui/tokens';

/** Welcome, the weekly goal, then the Import Summary or the setup guide, without a back gesture: the import cannot be undone. */
export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ink } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="goal" />
      <Stack.Screen name="summary" options={{ gestureEnabled: false }} />
      <Stack.Screen name="setup-guide" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
