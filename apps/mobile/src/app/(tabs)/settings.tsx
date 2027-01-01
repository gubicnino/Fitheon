import type { RawWorkout } from '@fitheon/engine';
import { useQueryClient } from '@tanstack/react-query';
import { openURL } from 'expo-linking';
import { router } from 'expo-router';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { generateWorkout } from '@/health/healthSource';
import { initialMockHealth, syncDays } from '@/health/mockHealth';
import { HEALTH_NAME } from '@/health/healthName';
import { phoneHealth } from '@/health/phoneHealth';
import { HealthAccessError } from '@/health/phoneHealth.types';
import { errorMessage } from '@/server/api';
import {
  deviceTimeZone,
  now,
  SNAPSHOT_KEY,
  useAppState,
  useDeleteAccount,
  useDevGrant,
  useSync,
  type AppStateResult,
} from '@/server/hooks';
import { useAccount } from '@/server/account';
import { logOut, startNewPlayer } from '@/server/supabase';
import type { AppState, SyncSummary } from '@/state/appState';
import { clockNow, devClockOffset, useDevClock } from '@/state/devClock';
import { resetLoginPrompt } from '@/state/loginPrompt';
import { nothingNew, serverIgnoredClock } from '@/state/rewardSummary';
import { goalNote, goalView } from '@/state/selectors';
import { unlocksBetween } from '@/state/unlocks';
import { Button } from '@/ui/Button';
import { RewardSummary } from '@/ui/RewardSummary';
import { Screen } from '@/ui/Screen';
import { GUIDE_APPS } from '@/ui/SetupGuide';
import { OfflineNote } from '@/ui/OfflineNote';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

const PACK_URL = 'https://vnbp.itch.io/low-poly-gym-set';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Where the developer buttons save workouts, in a sentence. */
const STORE = phoneHealth.mock ? 'the mock Health' : HEALTH_NAME;

const DELETE_TITLE = 'Delete account?';
const DELETE_MESSAGE = 'Delete your gyms, machines, coins and workout history? This cannot be undone.';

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

type Busy = 'sync' | 'record' | 'record_week' | 'grant' | 'new_player' | 'delete' | 'log_out' | null;

/** A message under a section: a failure in the danger colour, or a plain note. */
type Notice = { kind: 'error' | 'note'; text: string };

function NoticeLine({ notice }: { notice: Notice | null }) {
  if (notice === null) return null;
  const error = notice.kind === 'error';
  return (
    <View
      className={`mt-3 rounded-xl px-3 py-2 ${error ? 'bg-danger/[.12]' : 'bg-raised'}`}
      accessibilityLiveRegion="polite">
      <Text className={`text-sm ${error ? 'text-danger' : 'text-muted'}`}>{notice.text}</Text>
    </View>
  );
}

/** This week's goal and a changed one waiting for Monday. Opens the goal picker. */
function GoalCard({ app }: { app: AppState }) {
  const view = goalView(app, now(app), deviceTimeZone());
  const note = goalNote(view);
  return (
    <Pressable
      onPress={() => router.push('/goal')}
      accessibilityRole="button"
      accessibilityLabel={`Weekly goal: ${view.thisWeek} active ${view.thisWeek === 1 ? 'day' : 'days'} per week. ${note}`}
      accessibilityHint="Change your weekly goal"
      className="rounded-2xl border border-line bg-surface p-4 active:bg-raised">
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text className="font-semibold text-base">Weekly goal</Text>
          <Text className="text-sm text-muted">Active days per week</Text>
        </View>
        <Text className="w-9 text-center font-bold text-2xl" style={{ fontVariant: ['tabular-nums'] }}>
          {view.thisWeek}
        </Text>
        <ChevronRight size={16} color={colors.faint} />
      </View>
      <Text className={`mt-3 border-t border-line pt-3 text-sm ${view.next === null ? 'text-muted' : 'text-xp'}`}>
        {note}
      </Text>
    </Pressable>
  );
}

/** In place of the sections that need the game, while it loads or when it could not be loaded. */
function GameUnavailable({ result }: { result: AppStateResult }) {
  if (result.status === 'error') {
    return (
      <View className="rounded-2xl border border-line bg-surface p-4" accessibilityLiveRegion="polite">
        <Text className="font-semibold text-base">Could not load your account</Text>
        {result.message !== null && <Text className="mt-1 text-sm text-muted">{result.message}</Text>}
        <View className="mt-3 self-start">
          <Button label="Retry" variant="quiet" onPress={result.refetch} loading={result.refreshing} />
        </View>
      </View>
    );
  }
  return (
    <View className="items-center rounded-2xl border border-line bg-surface p-6" accessibilityLabel="Loading">
      <ActivityIndicator color={colors.muted} />
    </View>
  );
}

export default function SettingsScreen() {
  const result = useAppState();
  const clock = useDevClock();
  const sync = useSync();
  const devGrant = useDevGrant();
  const deleteAccount = useDeleteAccount();
  const account = useAccount();
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [syncNotice, setSyncNotice] = useState<Notice | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<Notice | null>(null);
  const [devNotice, setDevNotice] = useState<Notice | null>(null);
  const [clockIgnored, setClockIgnored] = useState(false);

  // `busy` comes from the last render; two taps in one frame both see null. The ref does not.
  const running = useRef(false);

  const simulatedNow = clockNow(clock.offsetMs);
  const app = result.app;

  /** Runs one thing at a time; every button is disabled while it runs. */
  const exclusive = async (kind: Exclude<Busy, null>, work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(kind);
    setSyncNotice(null);
    setDeleteError(null);
    setAccountNotice(null);
    setDevNotice(null);
    try {
      await work();
    } catch (e) {
      // Each action words its own failures; this only keeps an unexpected one from going unhandled.
      console.warn(`Fitheon: ${kind} failed`, e);
      const text = errorMessage('internal');
      if (kind === 'sync') setSyncNotice({ kind: 'error', text });
      else if (kind === 'delete') setDeleteError(text);
      else if (kind === 'log_out') setAccountNotice({ kind: 'error', text });
      else setDevNotice({ kind: 'error', text });
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  const setDevError = (text: string) => setDevNotice({ kind: 'error', text });

  /** Sends the phone's recent workouts to the server; the reward summary shows what it answered. */
  const syncNow = () =>
    void exclusive('sync', async () => {
      if (app === null) return;
      const fail = (text: string) => setSyncNotice({ kind: 'error', text });
      try {
        // The time is read when tapped, not at render, so "Next day" just before counts.
        const time = clockNow(devClockOffset());
        const answer = await sync.run(await phoneHealth.fetch(time, syncDays(time, app.startedAt), { askAccess: true }));
        if (!answer.ok) {
          fail(errorMessage(answer.error));
          return;
        }
        setClockIgnored(serverIgnoredClock(answer.data, devClockOffset(), Date.now()));
        if (nothingNew(answer.data)) {
          setSyncNotice({ kind: 'note', text: 'Nothing new. Every workout was already imported.' });
        } else {
          setSummary(answer.data);
        }
      } catch (e) {
        console.warn('Fitheon: reading the workouts failed', e);
        fail(e instanceof HealthAccessError ? e.message : errorMessage('internal'));
      }
    });

  /** Adds workouts to the phone's health store only; "Sync now" is what sends them. */
  const record = (kind: 'record' | 'record_week', workouts: (now: string) => RawWorkout[]) =>
    void exclusive(kind, async () => {
      try {
        const recorded = workouts(clockNow(devClockOffset()));
        await phoneHealth.recordMany(recorded);
        const what = recorded.length === 1 ? 'One workout' : `${recorded.length} workouts`;
        setDevNotice({ kind: 'note', text: `${what} added to ${STORE}. Sync now, or reopening the app, sends them.` });
      } catch (e) {
        console.warn('Fitheon: saving the workouts failed', e);
        setDevError(e instanceof HealthAccessError ? e.message : 'Saving the workouts failed. Try again.');
      }
    });
  const recordWorkout = () => record('record', now => [generateWorkout(now, Math.random())]);
  const recordWeek = () => record('record_week', initialMockHealth);

  const grant = () =>
    void exclusive('grant', async () => {
      const answer = await devGrant.run();
      if (answer.ok) router.navigate('/');
      else if (answer.error === 'network') setDevError(errorMessage('network'));
      else setDevError('The server refused. Restart npm run functions:serve; it works only on a local server.');
    });

  const newPlayer = (health: 'sample' | 'empty') =>
    void exclusive('new_player', async () => {
      try {
        clock.reset();
        setClockIgnored(false);
        await phoneHealth.clear();
        if (health === 'sample') await phoneHealth.recordMany(initialMockHealth(clockNow(0)));
        await startNewPlayer();
        // Drops the old player's game; the new player has no profile yet, so the onboarding opens.
        await queryClient.resetQueries({ queryKey: SNAPSHOT_KEY });
      } catch (e) {
        console.warn('Fitheon: starting a new player failed', e);
        setDevError(
          e instanceof HealthAccessError
            ? e.message
            : 'Starting a new player failed. Check your connection and try again.',
        );
      }
    });

  const confirmNewPlayer = () => {
    const current = account.email
      ? `Your gym stays in your account; log in with ${account.email} to open it again.`
      : 'The current player cannot be opened again.';
    Alert.alert(
      'Start as a new player?',
      `This phone signs in as a new player and starts the onboarding. ${current} ${
        phoneHealth.mock ? 'The mock Health starts' : 'The workouts added with the developer buttons start'
      } again with the sample week, or empty.`,
      [
        { text: 'With sample workouts', onPress: () => newPlayer('sample') },
        { text: 'With an empty Health', style: 'destructive', onPress: () => newPlayer('empty') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  /** Logs out on this phone; the app then starts as on a first launch. The gym stays in the account. */
  const logOutNow = () =>
    void exclusive('log_out', async () => {
      await logOut();
      clock.reset();
      resetLoginPrompt();
      setClockIgnored(false);
      await queryClient.resetQueries({ queryKey: SNAPSHOT_KEY });
    });

  const confirmLogOut = () => {
    Alert.alert('Log out?', 'Your gym stays in your account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logOutNow },
    ]);
  };

  // On failure nothing on the phone changes: the session, the clock and the game stay as they were.
  const removeAccount = () =>
    void exclusive('delete', async () => {
      const answer = await deleteAccount.run();
      if (!answer.ok) {
        setDeleteError(errorMessage(answer.error));
        return;
      }
      setClockIgnored(false);
    });

  const confirmDelete = () => {
    Alert.alert(DELETE_TITLE, DELETE_MESSAGE, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: removeAccount },
    ]);
  };

  const closeSummary = () => {
    setSummary(null);
    router.navigate('/');
  };

  const deleting = busy === 'delete' || deleteAccount.pending;

  return (
    <Screen>
      <View className="px-4 pb-3 pt-2">
        <Text className="font-bold text-3xl" accessibilityRole="header">
          Settings
        </Text>
      </View>
      <OfflineNote result={result} />

      <ScrollView className="flex-1" contentContainerClassName="px-4 pb-8">
        {app === null ? (
          <GameUnavailable result={result} />
        ) : (
          <>
            <GoalCard app={app} />

            <View className="mt-6 rounded-2xl border border-line bg-surface">
              <View className="flex-row items-center justify-between gap-3 px-4 py-3.5">
                <View className="min-w-0 flex-1">
                  <Text className="font-medium text-base">{HEALTH_NAME}</Text>
                  <Text className="text-sm text-muted">
                    {busy === 'sync' ? 'Syncing…' : phoneHealth.mock ? 'Mock workouts on this phone' : 'Workouts on this phone'}
                  </Text>
                </View>
                <Button
                  label="Sync now"
                  variant="quiet"
                  icon={<RefreshCw size={14} color={colors.fg} />}
                  onPress={syncNow}
                  disabled={busy !== null}
                  loading={busy === 'sync'}
                />
              </View>
              <Pressable
                onPress={() => router.push('/setup-guide')}
                accessibilityRole="button"
                accessibilityLabel="Connect a workout app"
                accessibilityHint={`Shows how to save workouts to ${HEALTH_NAME}`}
                className="min-h-[44px] flex-row items-center justify-between gap-3 border-t border-line px-4 py-3.5 active:bg-raised">
                <View className="min-w-0 flex-1">
                  <Text className="font-medium text-base">Connect a workout app</Text>
                  <Text className="text-sm text-muted">{GUIDE_APPS}</Text>
                </View>
                <ChevronRight size={16} color={colors.faint} />
              </Pressable>
              <View className="flex-row items-center justify-between gap-3 border-t border-line px-4 py-3.5">
                <View className="min-w-0 flex-1" accessible>
                  <Text className="font-medium text-base">Account</Text>
                  <Text className="text-sm text-muted" numberOfLines={1}>
                    {account.email ?? 'Your gym is only on this phone.'}
                  </Text>
                  <Text className="mt-0.5 text-xs text-faint" style={{ fontVariant: ['tabular-nums'] }}>
                    Player {app.playerId.slice(0, 8)}
                  </Text>
                </View>
                {account.ready && account.email !== null && (
                  <Button
                    label="Log out"
                    variant="quiet"
                    onPress={confirmLogOut}
                    disabled={busy !== null}
                    loading={busy === 'log_out'}
                  />
                )}
              </View>
              {account.ready && account.email === null && (
                <View className="border-t border-line px-4 py-3.5">
                  <Button
                    label="Save your progress / Log in"
                    accessibilityLabel="Save your progress or log in"
                    onPress={() => router.push('/account')}
                    disabled={busy !== null}
                  />
                </View>
              )}
            </View>
            <NoticeLine notice={syncNotice} />
            <NoticeLine notice={accountNotice} />

            <Pressable
              onPress={confirmDelete}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              accessibilityHint="Asks for confirmation, then deletes your gyms, machines, coins and workout history"
              accessibilityState={{ disabled: busy !== null, busy: deleting }}
              className={`mt-6 min-h-[44px] flex-row items-center justify-center gap-2 rounded-2xl border border-line py-3.5 ${
                busy === null ? 'active:bg-surface' : ''
              }`}>
              {deleting && <ActivityIndicator size="small" color={colors.danger} />}
              <Text className={`font-medium text-base ${busy !== null && !deleting ? 'text-faint' : 'text-danger'}`}>
                {deleting ? 'Deleting account…' : 'Delete account'}
              </Text>
            </Pressable>
            <Text className="mt-2 text-center text-xs text-faint">
              Removes your gyms, workouts and progress from our servers.
            </Text>
            <NoticeLine notice={deleteError === null ? null : { kind: 'error', text: deleteError }} />
          </>
        )}

        <View className="mt-6 rounded-2xl bg-surface p-4">
          <Text className="font-semibold text-xs uppercase tracking-wide text-faint">About</Text>
          <Text className="mt-1 text-sm text-muted">
            3D models: “Low Poly Gym Set” by VNB (Leo), CC BY 4.0. Some models were assembled from its parts and
            recoloured.
          </Text>
          <View className="mt-3 self-start">
            <Button
              label="Open the model pack"
              variant="quiet"
              onPress={() => void openURL(PACK_URL).catch((e: unknown) => console.warn('Fitheon: opening the link failed', e))}
            />
          </View>
        </View>

        <View className="mt-8 h-px bg-line" />

        <View className="mt-8 rounded-2xl bg-surface p-4">
          <Text className="font-semibold text-xs uppercase tracking-wide text-faint">Developer · test workouts</Text>
          <Text className="mt-1 text-sm text-muted">
            {phoneHealth.mock
              ? `${HEALTH_NAME} is not available in Expo Go, so these buttons stand in for it. Recorded workouts wait in a mock Health on this phone until Sync now, or opening the app again, sends them, like real ones.`
              : 'These buttons save workouts to Health Connect, as a workout app would. Sync now, or opening the app again, reads them from there.'}
          </Text>
          <View className="mt-3 flex-row flex-wrap gap-2">
            <Button
              label="Record a workout"
              onPress={recordWorkout}
              disabled={busy !== null}
              loading={busy === 'record'}
            />
            <Button
              label="Record the November week"
              variant="quiet"
              onPress={recordWeek}
              disabled={busy !== null}
              loading={busy === 'record_week'}
            />
            <Button label="Next day" variant="quiet" onPress={() => clock.advance(DAY_MS)} disabled={busy !== null} />
            <Button
              label="Coins and max level"
              variant="quiet"
              onPress={grant}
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
          <NoticeLine notice={devNotice} />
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
      </ScrollView>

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
