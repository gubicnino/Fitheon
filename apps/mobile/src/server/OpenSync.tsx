// Syncs when the app opens and when it returns to the foreground, and opens the welcome-back
// summary when that brought something new. Draws nothing.
import { router, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { syncDays } from '@/health/mockHealth';
import { phoneHealth } from '@/health/phoneHealth';
import { clockNow, devClockOffset } from '@/state/devClock';
import { nothingNew } from '@/state/rewardSummary';
import {
  addWelcomeBack,
  clearWelcomeBack,
  markWelcomeBackOpened,
  shouldSyncOnOpen,
  useWelcomeBack,
} from '@/state/welcomeBack';

import { useSync } from './hooks';

/**
 * Mounted once per player (keyed by the player's id), so a sync still running when the player
 * changes is never shown to the next one. A failed sync is silent: the game on screen is still
 * right, and the next return to the app, or "Sync now", tries again.
 */
export function OpenSync({ startedAt }: { startedAt: string }) {
  const { run } = useSync();
  const { summary, opened } = useWelcomeBack();
  const segments: string[] = useSegments();
  const onTabs = segments[0] === '(tabs)';

  useEffect(() => {
    let active = true;
    let lastSyncAt: number | null = null;
    let inFlight = false;

    const open = async () => {
      // Back from the permission screen: the tap that opened it does the sync.
      if (phoneHealth.askingAccess()) return;
      if (!shouldSyncOnOpen(lastSyncAt, Date.now(), inFlight)) return;
      inFlight = true;
      try {
        const now = clockNow(devClockOffset());
        const workouts = await phoneHealth.fetch(now, syncDays(now, startedAt));
        if (!active) return;
        const answer = await run(workouts);
        if (!active || !answer.ok) return;
        lastSyncAt = Date.now();
        if (!nothingNew(answer.data)) addWelcomeBack(answer.data);
      } catch (e) {
        console.warn('Fitheon: the sync on open failed', e);
      } finally {
        inFlight = false;
      }
    };

    void open();
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active') void open();
    });
    return () => {
      active = false;
      subscription.remove();
      clearWelcomeBack();
    };
  }, [run, startedAt]);

  // Only over the tabs: on a sheet or the login screen it waits until the player is back, so it
  // never interrupts a purchase or the typing of a login code.
  useEffect(() => {
    if (summary === null || opened || !onTabs) return;
    markWelcomeBackOpened();
    router.push('/welcome-back');
  }, [summary, opened, onTabs]);

  return null;
}
