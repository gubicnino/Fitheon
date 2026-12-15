import type { RawWorkout } from '@fitheon/engine';
import { useQueryClient } from '@tanstack/react-query';
import { openURL } from 'expo-linking';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { generateWorkout, mockHealthSource } from '@/health/healthSource';
import { errorMessage } from '@/server/api';
import { SNAPSHOT_KEY, useDevGrant, useSync } from '@/server/hooks';
import { startNewPlayer } from '@/server/supabase';
import type { SyncSummary } from '@/state/appState';
import { clockNow, devClockOffset, useDevClock } from '@/state/devClock';
import { serverIgnoredClock } from '@/state/rewardSummary';
import { unlocksBetween } from '@/state/unlocks';
import { Button } from '@/ui/Button';
import { RewardSummary } from '@/ui/RewardSummary';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

const PACK_URL = 'https://vnbp.itch.io/low-poly-gym-set';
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

type Busy = 'simulate' | 'import' | 'grant' | 'new_player' | null;

export default function SettingsScreen() {
  const clock = useDevClock();
  const sync = useSync();
  const devGrant = useDevGrant();
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockIgnored, setClockIgnored] = useState(false);

  // `busy` comes from the last render; two taps in one frame both see null. The ref does not.
  const running = useRef(false);

  const simulatedNow = clockNow(clock.offsetMs);

  /** Sends workouts to the server; the reward summary shows what it answered. */
  const send = async (kind: Busy, workouts: () => Promise<RawWorkout[]>) => {
    if (running.current) return;
    running.current = true;
    setBusy(kind);
    setError(null);
    try {
      const result = await sync.run(await workouts());
      if (result.ok) {
        setClockIgnored(serverIgnoredClock(result.data, devClockOffset(), Date.now()));
        setSummary(result.data);
      } else {
        setError(errorMessage(result.error));
      }
    } catch (e) {
      console.warn('Fitheon: reading the mock workouts failed', e);
      setError(errorMessage('internal'));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  // The time is read when tapped, not at render, so "Next day" just before counts.
  const simulate = () => send('simulate', async () => [generateWorkout(clockNow(devClockOffset()), Math.random())]);
  const importNovember = () => send('import', () => mockHealthSource.fetchWorkouts(clockNow(devClockOffset())));

  const grant = async () => {
    if (running.current) return;
    running.current = true;
    setBusy('grant');
    setError(null);
    const result = await devGrant.run().finally(() => {
      running.current = false;
      setBusy(null);
    });
    if (result.ok) router.navigate('/');
    else if (result.error === 'network') setError(errorMessage('network'));
    else setError('The server refused. Restart npm run functions:serve; it works only on a local server.');
  };

  const newPlayer = async () => {
    if (running.current) return;
    running.current = true;
    setBusy('new_player');
    setError(null);
    try {
      await startNewPlayer();
      clock.reset();
      setClockIgnored(false);
      // Drops the old player's game; the screens load the new one, creating its profile.
      await queryClient.resetQueries({ queryKey: SNAPSHOT_KEY });
      router.navigate('/');
    } catch (e) {
      console.warn('Fitheon: starting a new player failed', e);
      setError('Starting a new player failed. Check your connection and try again.');
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  const confirmNewPlayer = () => {
    Alert.alert(
      'Start as a new player?',
      'This phone signs in as a new player with a new game. The current player cannot be opened again.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'New player', style: 'destructive', onPress: () => void newPlayer() },
      ],
    );
  };

  const closeSummary = () => {
    setSummary(null);
    router.navigate('/');
  };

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
        <Text className="font-semibold text-xs uppercase tracking-wide text-faint">About</Text>
        <Text className="mt-1 text-sm text-muted">
          3D models: “Low Poly Gym Set” by VNB (Leo), CC BY 4.0. Some models were assembled from its parts and
          recoloured.
        </Text>
        <View className="mt-3 self-start">
          <Button label="Open the model pack" variant="quiet" onPress={() => void openURL(PACK_URL).catch(() => {})} />
        </View>
      </View>

      <View className="mx-4 mt-6 rounded-2xl bg-surface p-4">
        <Text className="font-semibold text-xs uppercase tracking-wide text-faint">Developer · mock workouts</Text>
        <Text className="mt-1 text-sm text-muted">
          Apple Health is not available in Expo Go, so these buttons stand in for it. The workouts are sent to the
          server like real ones.
        </Text>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <Button
            label="Simulate workout"
            onPress={simulate}
            disabled={busy !== null}
            loading={busy === 'simulate'}
          />
          <Button
            label="Import November week"
            variant="quiet"
            onPress={importNovember}
            disabled={busy !== null}
            loading={busy === 'import'}
          />
          <Button label="Next day" variant="quiet" onPress={() => clock.advance(DAY_MS)} disabled={busy !== null} />
          <Button
            label="Coins and max level"
            variant="quiet"
            onPress={() => void grant()}
            disabled={busy !== null}
            loading={busy === 'grant'}
          />
          <Button
            label="New player"
            variant="quiet"
            onPress={confirmNewPlayer}
            disabled={busy !== null}
            loading={busy === 'new_player'}
          />
        </View>
        {error !== null && (
          <View className="mt-3 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
            <Text className="text-sm text-danger">{error}</Text>
          </View>
        )}
        <Text className="mt-3 text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
          Simulated date: {clockLabel(simulatedNow, clock.offsetMs)}
        </Text>
        {clockIgnored && (
          <Text className="mt-1 text-xs text-muted">
            The server ignored the simulated date and used its own, so workouts dated ahead were not counted. It
            honours the date only with FITHEON_DEV_CLOCK=1.
          </Text>
        )}
        {clock.offsetMs !== 0 && (
          <View className="mt-2 self-start">
            <Button
              label="Back to today"
              variant="quiet"
              onPress={() => {
                clock.reset();
                setClockIgnored(false);
              }}
              disabled={busy !== null}
            />
          </View>
        )}
      </View>

      <Modal
        visible={summary !== null}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={closeSummary}>
        {/* A modal is its own native window, so it needs its own safe-area measurement. */}
        <SafeAreaProvider>
          {summary !== null && (
            <RewardSummary
              summary={summary}
              unlocks={unlocksBetween(summary.levelBefore, summary.levelAfter)}
              onContinue={closeSummary}
            />
          )}
        </SafeAreaProvider>
      </Modal>
    </Screen>
  );
}
