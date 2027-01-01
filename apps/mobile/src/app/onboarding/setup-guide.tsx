// Shown when the first import found no workouts. The profile exists by now, so the player can go on
// to the garage at any time; checking again does the first import's seven days once more.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMPORT_DAYS_FIRST } from '@/health/mockHealth';
import { phoneHealth } from '@/health/phoneHealth';
import { HealthAccessError } from '@/health/phoneHealth.types';
import { errorMessage } from '@/server/api';
import { useSync } from '@/server/hooks';
import { clockNow, devClockOffset } from '@/state/devClock';
import { finishOnboarding, showImportSummary, useOnboarding } from '@/state/onboarding';
import { SetupGuide } from '@/ui/SetupGuide';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

type Notice = { error: boolean; text: string };

export default function OnboardingSetupGuideScreen() {
  const insets = useSafeAreaInsets();
  const { active } = useOnboarding();
  const sync = useSync();
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // `checking` comes from the last render; two taps in one frame both see false. The ref does not.
  const running = useRef(false);

  // Opened without a first import (the app was reloaded on this screen): back to Welcome. A player
  // with a profile is already in the gym, and a protected route ignores this.
  useEffect(() => {
    if (!active) router.replace('/onboarding');
  }, [active]);

  const checkAgain = async () => {
    if (running.current) return;
    running.current = true;
    setChecking(true);
    setNotice(null);
    try {
      const workouts = await phoneHealth.fetch(clockNow(devClockOffset()), IMPORT_DAYS_FIRST, { askAccess: true });
      if (workouts.length === 0) {
        setNotice({ error: false, text: 'Still no workouts from the last 7 days.' });
        return;
      }
      const answer = await sync.run(workouts);
      if (!answer.ok) {
        setNotice({ error: true, text: errorMessage(answer.error) });
        return;
      }
      showImportSummary(answer.data);
      router.replace('/onboarding/summary');
    } catch (e) {
      console.warn('Fitheon: checking for workouts failed', e);
      setNotice({ error: true, text: e instanceof HealthAccessError ? e.message : errorMessage('internal') });
    } finally {
      running.current = false;
      setChecking(false);
    }
  };

  return (
    <View className="flex-1 bg-ink" style={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom }}>
      <SetupGuide title="No workouts in the last 7 days.">
        <View className="px-6 pb-4 pt-4">
          {notice !== null && (
            <View
              className={`mb-4 rounded-xl px-3 py-2 ${notice.error ? 'bg-danger/[.12]' : 'bg-raised'}`}
              accessibilityLiveRegion="polite">
              <Text className={`text-sm ${notice.error ? 'text-danger' : 'text-muted'}`}>{notice.text}</Text>
            </View>
          )}
          <Pressable
            onPress={() => void checkAgain()}
            disabled={checking}
            accessibilityRole="button"
            accessibilityLabel="Check for workouts again"
            accessibilityState={{ disabled: checking, busy: checking }}
            className={`min-h-[44px] flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
              checking ? 'bg-raised' : 'bg-fg active:opacity-80'
            }`}>
            {checking && <ActivityIndicator size="small" color={colors.muted} />}
            <Text className={`font-semibold text-base ${checking ? 'text-muted' : 'text-ink'}`}>
              {checking ? 'Checking…' : 'Check for workouts again'}
            </Text>
          </Pressable>
          <Pressable
            onPress={finishOnboarding}
            disabled={checking}
            accessibilityRole="button"
            accessibilityLabel="Go to my garage for now"
            accessibilityState={{ disabled: checking }}
            className="mt-2 min-h-[44px] items-center justify-center active:opacity-60">
            <Text className={`font-medium text-sm ${checking ? 'text-faint' : 'text-muted'}`}>
              Go to my garage for now
            </Text>
          </Pressable>
        </View>
      </SetupGuide>
    </View>
  );
}
