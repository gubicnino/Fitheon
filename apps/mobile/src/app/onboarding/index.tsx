// Welcome: the first screen of a new player. "Get started" goes on to the weekly goal.
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import Dumbbell from 'lucide-react-native/icons/dumbbell';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cropTo, spriteFor } from '@/gym/art';
import { ART } from '@/gym/art.generated';
import { HEALTH_NAME } from '@/health/healthName';
import { useOnboarding } from '@/state/onboarding';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

const PICTURE_MAX = 320;

/** The player's first machine, as large as the screen allows. */
function FirstMachine() {
  const { width, height } = useWindowDimensions();
  const size = Math.min(PICTURE_MAX, width - 48, height * 0.38);
  const sprite = spriteFor(ART, 'dumbbell_rack', 1);
  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessible
      accessibilityRole="image"
      accessibilityLabel="A dumbbell rack, your first machine">
      {sprite ? (
        <Image source={sprite.source} style={[{ position: 'absolute' }, cropTo(sprite, size)]} />
      ) : (
        <Dumbbell size={size * 0.4} color={colors.q1} />
      )}
    </View>
  );
}

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { summary, noWorkouts } = useOnboarding();
  // Android's back button leads here from the summary or the guide; the import is done, so go back to it.
  if (summary !== null) return <Redirect href="/onboarding/summary" />;
  if (noWorkouts) return <Redirect href="/onboarding/setup-guide" />;
  return (
    <View className="flex-1 bg-ink" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View className="min-h-0 flex-1 items-center justify-center overflow-hidden">
        <FirstMachine />
      </View>
      <View className="w-full px-6 pb-6">
        <Text className="mt-8 font-semibold text-sm text-coin">Fitheon</Text>
        <Text className="mt-2 font-bold text-[34px] leading-[36px]" accessibilityRole="header">
          Your workouts build your gym.
        </Text>
        <Text className="mt-4 text-base leading-relaxed text-muted">
          Train with any app that saves to {HEALTH_NAME}. Every session turns into coins and XP. Spend them on machines
          and watch your garage grow into a club.
        </Text>
        <Pressable
          onPress={() => router.push('/onboarding/goal')}
          accessibilityRole="button"
          accessibilityLabel="Get started"
          accessibilityHint="Choose your weekly goal"
          className="mt-8 min-h-[44px] items-center justify-center rounded-2xl bg-fg py-4 active:opacity-80">
          <Text className="font-semibold text-base text-ink">Get started</Text>
        </Pressable>
        <Text className="mt-3 text-center text-xs text-faint">No logging, no streaks. Nothing is ever taken away.</Text>
        <Pressable
          onPress={() => router.push('/account')}
          accessibilityRole="button"
          accessibilityLabel="I already have an account"
          accessibilityHint="Log in with your email to open your saved gym"
          className="mt-2 min-h-[44px] items-center justify-center active:opacity-60">
          <Text className="font-medium text-sm text-muted">I already have an account</Text>
        </Pressable>
      </View>
    </View>
  );
}
