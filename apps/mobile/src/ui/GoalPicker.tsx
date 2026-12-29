import { MAX_WEEKLY_GOAL, MIN_WEEKLY_GOAL } from '@fitheon/engine';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Text } from './Text';
import { colors } from './tokens';

const HINT: Record<number, string> = {
  1: 'A gentle start. Anything counts.',
  2: 'A steady habit, easy to keep.',
  3: 'Most people pick this. Room for life.',
  4: 'Training most of the week.',
  5: 'Weekdays, or close to it.',
  6: 'Nearly every day.',
  7: 'Every single day.',
};
const GOALS = Array.from({ length: MAX_WEEKLY_GOAL - MIN_WEEKLY_GOAL + 1 }, (_, i) => MIN_WEEKLY_GOAL + i);

type Props = {
  value: number;
  onChange: (goal: number) => void;
  /** When the choice starts to count. */
  note: string;
  /** Why the last try failed; null when it did not. */
  error: string | null;
  submitLabel: string;
  busyLabel: string;
  /** The choice is being sent: nothing can be pressed. */
  busy: boolean;
  onSubmit: () => void;
};

/** The body of the two goal screens, onboarding and Settings: the number, seven choices and one button. */
export function GoalPicker({ value, onChange, note, error, submitLabel, busyLabel, busy, onSubmit }: Props) {
  return (
    <>
      <ScrollView className="flex-1" contentContainerClassName="px-6 pb-6 pt-4">
        <Text className="font-bold text-3xl leading-tight" accessibilityRole="header">
          How many days a week will you train?
        </Text>
        <Text className="mt-3 text-base text-muted">
          Hit your goal and earn a 50 XP bonus that week. Miss it and nothing happens.
        </Text>

        <View className="mt-10 items-center" accessible accessibilityLiveRegion="polite">
          <Text className="font-bold text-[96px] leading-[104px]" style={{ fontVariant: ['tabular-nums'] }}>
            {value}
          </Text>
          <Text className="text-base text-muted">{value === 1 ? 'day' : 'days'} a week</Text>
          <Text className="mt-1 text-center text-sm text-xp">{HINT[value]}</Text>
        </View>

        <View className="mt-8 flex-row gap-1.5" accessibilityRole="radiogroup" accessibilityLabel="Active days per week">
          {GOALS.map(goal => {
            const selected = goal === value;
            const box = selected ? 'bg-xp' : goal < value ? 'bg-xp/20' : 'bg-surface';
            const text = selected ? 'text-xp-ink' : goal < value ? 'text-xp' : 'text-muted';
            return (
              <Pressable
                key={goal}
                onPress={() => onChange(goal)}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityLabel={`${goal} ${goal === 1 ? 'day' : 'days'} a week`}
                accessibilityState={{ checked: selected, disabled: busy }}
                className={`h-12 flex-1 items-center justify-center rounded-xl active:opacity-70 ${box}`}>
                <Text className={`font-semibold text-base ${text}`}>{goal}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="mt-4 text-center text-sm text-muted">{note}</Text>
      </ScrollView>

      <View className="px-6 pb-6">
        {error !== null && (
          <View className="mb-4 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
            <Text className="text-sm text-danger">{error}</Text>
          </View>
        )}
        <Pressable
          onPress={onSubmit}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={submitLabel}
          accessibilityState={{ disabled: busy, busy }}
          className={`min-h-[44px] flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
            busy ? 'bg-raised' : 'bg-fg active:opacity-80'
          }`}>
          {busy && <ActivityIndicator size="small" color={colors.muted} />}
          <Text className={`font-semibold text-base ${busy ? 'text-muted' : 'text-ink'}`}>
            {busy ? busyLabel : submitLabel}
          </Text>
        </Pressable>
      </View>
    </>
  );
}
