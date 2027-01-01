// The welcome-back summary: when opening the app syncs, and what those syncs earned until the
// player has seen it. Kept in memory only; the rewards themselves are already on the server.
import type { SyncSummary } from '@fitheon/contract';
import { create } from 'zustand';

export const MIN_SYNC_INTERVAL_MS = 60_000;

/** Whether opening the app, or returning to it, starts a sync. `lastSyncAt` is the last one that succeeded. */
export function shouldSyncOnOpen(lastSyncAt: number | null, nowMs: number, inFlight: boolean): boolean {
  if (inFlight) return false;
  // A time in the future means the phone's clock was moved back.
  return lastSyncAt === null || nowMs < lastSyncAt || nowMs - lastSyncAt >= MIN_SYNC_INTERVAL_MS;
}

/** Two syncs in a row as one summary. */
export function mergeSummaries(first: SyncSummary, second: SyncSummary): SyncSummary {
  return {
    workouts: [...first.workouts, ...second.workouts],
    duplicates: first.duplicates + second.duplicates,
    coins: first.coins + second.coins,
    xp: first.xp + second.xp,
    weeklyBonuses: [...first.weeklyBonuses, ...second.weeklyBonuses],
    levelBefore: first.levelBefore,
    levelAfter: second.levelAfter,
  };
}

type WelcomeBack = {
  /** What was earned and not seen yet. */
  summary: SyncSummary | null;
  /** The screen was opened for it, so it is not opened again. */
  opened: boolean;
};

const EMPTY: WelcomeBack = { summary: null, opened: false };

const useStore = create<WelcomeBack>()(() => EMPTY);

export function useWelcomeBack(): WelcomeBack {
  const summary = useStore(s => s.summary);
  const opened = useStore(s => s.opened);
  return { summary, opened };
}

/** A sync brought something new. Added to a summary still waiting or showing. */
export function addWelcomeBack(summary: SyncSummary): void {
  useStore.setState(s => ({ summary: s.summary === null ? summary : mergeSummaries(s.summary, summary) }));
}

export function markWelcomeBackOpened(): void {
  useStore.setState({ opened: true });
}

/** The summary was seen, or belongs to a player who is no longer on this phone. */
export function clearWelcomeBack(): void {
  useStore.setState(EMPTY);
}
