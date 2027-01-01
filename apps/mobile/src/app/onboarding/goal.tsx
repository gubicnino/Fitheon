// The weekly goal of a new player. "Continue" saves it, which creates the profile on the server (D4),
// and runs the first import; the goal counts at once, for the imported workouts too.
import { router, Stack } from 'expo-router';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMPORT_DAYS_FIRST } from '@/health/mockHealth';
import { phoneHealth } from '@/health/phoneHealth';
import { HealthAccessError } from '@/health/phoneHealth.types';
import { errorMessage } from '@/server/api';
import { useFirstImport } from '@/server/hooks';
import { DEFAULT_WEEKLY_GOAL } from '@/state/appState';
import { clockNow, devClockOffset } from '@/state/devClock';
import { beginFirstImport, finishOnboarding, showImportSummary, showSetupGuide } from '@/state/onboarding';
import { GoalPicker } from '@/ui/GoalPicker';
import { colors } from '@/ui/tokens';

function back(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/onboarding');
}

export default function OnboardingGoalScreen() {
  const insets = useSafeAreaInsets();
  const firstImport = useFirstImport();
  const [goal, setGoal] = useState(DEFAULT_WEEKLY_GOAL);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // `importing` comes from the last render; two taps in one frame both see false. The ref does not.
  const running = useRef(false);

  const start = async () => {
    if (running.current) return;
    running.current = true;
    setImporting(true);
    setError(null);
    beginFirstImport();
    try {
      const workouts = await phoneHealth
        .fetch(clockNow(devClockOffset()), IMPORT_DAYS_FIRST, { askAccess: true })
        .catch((e: unknown) => {
          // Without access the player still gets a gym; the setup guide can ask again.
          if (e instanceof HealthAccessError) return [];
          throw e;
        });
      const answer = await firstImport.run({ goal, workouts });
      if (!answer.ok) {
        // If the profile was created anyway, the screens follow the server into the gym and the
        // import arrives with the next sync; otherwise this screen stays with the error.
        setError(errorMessage(answer.error));
        finishOnboarding();
        return;
      }
      if (workouts.length === 0) {
        showSetupGuide();
        router.replace('/onboarding/setup-guide');
        return;
      }
      showImportSummary(answer.data);
      router.replace('/onboarding/summary');
    } catch (e) {
      console.warn('Fitheon: the first import failed', e);
      setError(errorMessage('internal'));
      finishOnboarding();
    } finally {
      running.current = false;
      setImporting(false);
    }
  };

  return (
    <View className="flex-1 bg-ink" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <Stack.Screen options={{ gestureEnabled: !importing }} />
      <View className="flex-row px-3 pt-2">
        <Pressable
          onPress={back}
          disabled={importing}
          accessibilityRole="button"
          accessibilityLabel="Back"
          accessibilityState={{ disabled: importing }}
          hitSlop={8}
          className="h-11 w-11 items-center justify-center rounded-full active:bg-surface">
          <ChevronLeft size={22} color={importing ? colors.faint : colors.muted} />
        </Pressable>
      </View>
      <GoalPicker
        value={goal}
        onChange={setGoal}
        note="You can change this any time in Settings. It applies from the next Monday."
        error={error}
        submitLabel="Continue"
        busyLabel="Importing your workouts…"
        busy={importing}
        onSubmit={() => void start()}
      />
    </View>
  );
}
