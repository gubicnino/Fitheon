import { View } from 'react-native';

import { clockNow, useDevClock } from '@/state/devClock';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

const DAY_MS = 24 * 60 * 60 * 1000;

function clockLabel(iso: string, offsetMs: number): string {
  const date = new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const days = Math.round(offsetMs / DAY_MS);
  return days === 0 ? `${date} (today)` : `${date} (+${days} ${days === 1 ? 'day' : 'days'})`;
}

// Simulate workout, Import November week and New player write through the server; they return in
// issue #37 (Task 12). Until then they stay visible but disabled.
const noop = () => undefined;

export default function SettingsScreen() {
  const clock = useDevClock();
  const simulatedNow = clockNow(clock.offsetMs);

  return (
    <Screen>
      <View className="px-4 pt-2">
        <Text className="font-bold text-2xl" accessibilityRole="header">
          Settings
        </Text>
        <Text className="mt-1 text-sm text-muted">
          Weekly goal and account settings arrive in a later update.
        </Text>
      </View>

      <View className="mx-4 mt-6 rounded-2xl bg-surface p-4">
        <Text className="font-semibold text-xs uppercase tracking-wide text-faint">Developer · mock workouts</Text>
        <Text className="mt-1 text-sm text-muted">
          Apple Health is not available in Expo Go, so these buttons stand in for it. Sending workouts to
          the server arrives in the next update.
        </Text>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <Button label="Simulate workout" onPress={noop} disabled />
          <Button label="Import November week" variant="quiet" onPress={noop} disabled />
          <Button label="Next day" variant="quiet" onPress={() => clock.advance(DAY_MS)} />
          <Button label="New player" variant="quiet" onPress={noop} disabled />
        </View>
        <Text className="mt-3 text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
          Simulated date: {clockLabel(simulatedNow, clock.offsetMs)}
        </Text>
      </View>
    </Screen>
  );
}
