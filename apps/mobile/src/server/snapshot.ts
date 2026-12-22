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

type Result<T> = { data: T | null; error: { message: string } | null };

function rowsOf<T>(table: string, result: Result<T[]>): T[] {
  if (result.error) throw new Error(`Reading ${table} failed: ${result.error.message}`);
  return result.data ?? [];
}

/**
 * Reads the six tables with the caller's session (row-level security limits them to the caller).
 * Null when there is no profile yet; throws when a read fails, so the query shows an error.
 */
export async function fetchSnapshot(client: SupabaseClient): Promise<Snapshot | null> {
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
  if (profile.error) throw new Error(`Reading profiles failed: ${profile.error.message}`);
  if (!profile.data) return null;
  return {
    profile: profile.data,
    gyms: rowsOf('user_gyms', gyms),
    machines: rowsOf('user_machines', machines),
    styles: rowsOf('user_styles', styles),
    weeks: rowsOf('weekly_progress', weeks),
    workouts: rowsOf('workouts', workouts),
  };
}

export function appStateFrom(snapshot: Snapshot, clockOffsetMs: number): AppState {
  const { weekGoals, bonusAwardedWeeks } = weekInputsFromRows(snapshot.weeks);
  // Oldest first, as the local store kept them; the server sends the newest first.
  const workouts = snapshot.workouts
    .map(processedFromRow)
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  return {
    playerId: snapshot.profile.id,
    game: gameStateFromRows(snapshot),
    workouts,
    defaultWeeklyGoal: snapshot.profile.weekly_goal,
    weekGoals,
    bonusAwardedWeeks,
    clockOffsetMs,
  };
}
