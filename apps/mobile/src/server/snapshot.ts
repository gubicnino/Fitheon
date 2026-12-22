// Reads the player's rows and turns them into the AppState the screens read. Pure except fetchSnapshot.
import { gameStateFromRows, processedFromRow, weekInputsFromRows } from '@fitheon/contract';
import type {
  ProfileRow,
  Snapshot,
  UserGymRow,
  UserMachineRow,
  UserStyleRow,
  WeeklyProgressRow,
  WorkoutRow,
} from '@fitheon/contract';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { AppState } from '@/state/appState';

/** Newest workouts fetched; older ones stay on the server and only drop out of Activity. */
export const ACTIVITY_LIMIT = 200;
/** Weekly progress rows fetched, newest first. */
export const WEEKS_LIMIT = 8;

type Result<T> = { data: T | null; error: { message: string } | null; status: number };

export type SnapshotResult =
  | { kind: 'ready'; snapshot: Snapshot }
  | { kind: 'no_profile' }
  | { kind: 'error'; error: 'network' | 'internal' };

/** supabase-js answers status 0 when the request never got a response. */
function failureOf(results: readonly Result<unknown>[]): SnapshotResult | null {
  const failed = results.filter(r => r.error);
  if (failed.length === 0) return null;
  for (const r of failed) console.warn('Fitheon: reading the game failed', r.error?.message);
  return { kind: 'error', error: failed.some(r => r.status === 0) ? 'network' : 'internal' };
}

/**
 * Reads the six tables with the caller's session (row-level security limits them to the caller).
 * `no_profile` only when every read answered and there is no profile row: a first launch (E6).
 * A read that failed is an error, so a player who is offline never sees the onboarding.
 */
export async function loadSnapshot(client: SupabaseClient): Promise<SnapshotResult> {
  try {
    const [profile, gyms, machines, styles, weeks, workouts] = await Promise.all([
      client.from('profiles').select('*').maybeSingle<ProfileRow>(),
      client.from('user_gyms').select('*').returns<UserGymRow[]>(),
      client.from('user_machines').select('*').returns<UserMachineRow[]>(),
      client.from('user_styles').select('*').returns<UserStyleRow[]>(),
      client.from('weekly_progress').select('*').order('week_start', { ascending: false }).limit(WEEKS_LIMIT)
        .returns<WeeklyProgressRow[]>(),
      client.from('workouts').select('*').order('start_at', { ascending: false }).limit(ACTIVITY_LIMIT)
        .returns<WorkoutRow[]>(),
    ]);
    const failure = failureOf([profile, gyms, machines, styles, weeks, workouts]);
    if (failure) return failure;
    if (!profile.data) return { kind: 'no_profile' };
    return {
      kind: 'ready',
      snapshot: {
        profile: profile.data,
        gyms: gyms.data ?? [],
        machines: machines.data ?? [],
        styles: styles.data ?? [],
        weeks: weeks.data ?? [],
        workouts: workouts.data ?? [],
      },
    };
  } catch (error) {
    console.warn('Fitheon: reading the game failed', error);
    return { kind: 'error', error: 'internal' };
  }
}

export function appStateFrom(snapshot: Snapshot, clockOffsetMs: number): AppState {
  const { weekGoals, bonusAwardedWeeks } = weekInputsFromRows(snapshot.weeks);
  // Oldest first, as the local store kept them; the server sends the newest first.
  const workouts = snapshot.workouts
    .map(processedFromRow)
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  return {
    playerId: snapshot.profile.id,
    startedAt: snapshot.profile.created_at,
    game: gameStateFromRows(snapshot),
    workouts,
    defaultWeeklyGoal: snapshot.profile.weekly_goal,
    weekGoals,
    bonusAwardedWeeks,
    clockOffsetMs,
  };
}
