// Welcome: the first screen of a new player. "Get started" runs the first import, which creates the
// profile on the server (D4) with the default weekly goal; the goal picker joins with #47.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Dumbbell } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cropTo, spriteFor } from '@/gym/art';
import { ART } from '@/gym/art.generated';
import { IMPORT_DAYS_FIRST } from '@/health/mockHealth';
import { useMockHealth } from '@/health/useMockHealth';
import { errorMessage } from '@/server/api';
import { useFirstImport } from '@/server/hooks';
import { clockNow, devClockOffset } from '@/state/devClock';
import { beginFirstImport, finishOnboarding, showImportSummary } from '@/state/onboarding';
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
  const firstImport = useFirstImport();
  const mockHealth = useMockHealth();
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
      const workouts = await mockHealth.fetch(clockNow(devClockOffset()), IMPORT_DAYS_FIRST);
      const answer = await firstImport.run(workouts);
      if (!answer.ok) {
        // If the profile was created anyway, the screens follow the server into the gym and the
        // import arrives with the next sync; otherwise Welcome stays with the error.
        setError(errorMessage(answer.error));
        finishOnboarding();
        return;
      }
      if (workouts.length === 0) {
        // Nothing to import (#50 adds the setup guide here): straight to the gym.
        finishOnboarding();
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
      <View className="min-h-0 flex-1 items-center justify-center overflow-hidden">
        <FirstMachine />
      </View>
      <View className="w-full px-6 pb-6">
        <Text className="mt-8 font-semibold text-sm text-coin">Fitheon</Text>
        <Text className="mt-2 font-bold text-[34px] leading-[36px]" accessibilityRole="header">
          Your workouts build your gym.
        </Text>
        <Text className="mt-4 text-base leading-relaxed text-muted">
          Train with any app that saves to Apple Health. Every session turns into coins and XP. Spend them on machines
          and watch your garage grow into a club.
        </Text>
        {error !== null && (
          <View className="mt-4 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
            <Text className="text-sm text-danger">{error}</Text>
          </View>
        )}
        <Pressable
          onPress={() => void start()}
          disabled={importing}
          accessibilityRole="button"
          accessibilityLabel="Get started"
          accessibilityHint="Imports your workouts of the last seven days and opens your garage"
          accessibilityState={{ disabled: importing, busy: importing }}
          className={`mt-8 min-h-[44px] flex-row items-center justify-center gap-2 rounded-2xl py-4 ${
            importing ? 'bg-raised' : 'bg-fg active:opacity-80'
          }`}>
          {importing && <ActivityIndicator size="small" color={colors.muted} />}
          <Text className={`font-semibold text-base ${importing ? 'text-muted' : 'text-ink'}`}>
            {importing ? 'Importing your workouts…' : 'Get started'}
          </Text>
        </Pressable>
        <Text className="mt-3 text-center text-xs text-faint">No logging, no streaks. Nothing is ever taken away.</Text>
        <Pressable
          onPress={() => router.push('/account')}
          disabled={importing}
          accessibilityRole="button"
          accessibilityLabel="I already have an account"
          accessibilityHint="Log in with your email to open your saved gym"
          accessibilityState={{ disabled: importing }}
          className="mt-2 min-h-[44px] items-center justify-center active:opacity-60">
          <Text className={`font-medium text-sm ${importing ? 'text-faint' : 'text-muted'}`}>I already have an account</Text>
        </Pressable>
      </View>
    </View>
  );
}
