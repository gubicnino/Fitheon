// Change the weekly goal, opened from Settings. The note under the choices says when it counts.
import { router } from 'expo-router';
import X from 'lucide-react-native/icons/x';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage } from '@/server/api';
import { deviceTimeZone, now, useAppState, useSetWeeklyGoal } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { goalNote, goalPreview } from '@/state/selectors';
import { GoalPicker } from '@/ui/GoalPicker';
import { AppStateFallback } from '@/ui/StateView';
import { colors } from '@/ui/tokens';

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/settings');
}

function ChangeGoal({ app }: { app: AppState }) {
  const setWeeklyGoal = useSetWeeklyGoal();
  const [goal, setGoal] = useState(app.defaultWeeklyGoal);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (goal === app.defaultWeeklyGoal) {
      close();
      return;
    }
    setError(null);
    const answer = await setWeeklyGoal.run(goal);
    if (answer.ok) close();
    else setError(errorMessage(answer.error));
  };

  return (
    <GoalPicker
      value={goal}
      onChange={setGoal}
      note={goalNote(goalPreview(app, goal, now(app), deviceTimeZone()))}
      error={error}
      submitLabel="Save"
      busyLabel="Saving…"
      busy={setWeeklyGoal.pending}
      onSubmit={() => void save()}
    />
  );
}

export default function GoalScreen() {
  const insets = useSafeAreaInsets();
  const result = useAppState();
  return (
    <View className="flex-1 bg-ink" style={{ paddingBottom: insets.bottom }}>
      <View className="flex-row justify-end px-2 pt-2">
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          className="h-11 w-11 items-center justify-center rounded-full active:bg-surface">
          <X size={22} color={colors.muted} />
        </Pressable>
      </View>
      {result.app === null ? <AppStateFallback result={result} /> : <ChangeGoal app={result.app} />}
    </View>
  );
}
