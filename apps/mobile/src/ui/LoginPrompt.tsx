import { Pressable, View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  onSave: () => void;
  /** "Not now", and any other way of closing it. */
  onLater: () => void;
};

/**
 * "Don't lose your gym": drawn over the gym screen only, so it never covers another tab or the
 * reward summary. Tapping outside the card counts as "Not now".
 */
export function LoginPrompt({ onSave, onLater }: Props) {
  return (
    <View className="absolute inset-0 justify-end">
      <Pressable
        className="absolute inset-0 bg-ink/70"
        onPress={onLater}
        accessibilityRole="button"
        accessibilityLabel="Not now"
        accessibilityHint="Closes this suggestion for a week"
      />
      <View
        className="m-4 rounded-2xl border border-line bg-surface p-5"
        accessibilityViewIsModal
        accessibilityLiveRegion="polite">
        <Text className="font-bold text-xl" accessibilityRole="header">
          Don&apos;t lose your gym
        </Text>
        <Text className="mt-2 text-base leading-relaxed text-muted">
          Your gym is only on this phone. Save it to your email so you can get it back.
        </Text>
        <View className="mt-5 flex-row flex-wrap items-center gap-2">
          <View className="min-h-[44px] justify-center">
            <Button label="Save progress" onPress={onSave} />
          </View>
          <View className="min-h-[44px] justify-center">
            <Button label="Not now" variant="quiet" onPress={onLater} />
          </View>
        </View>
      </View>
    </View>
  );
}
