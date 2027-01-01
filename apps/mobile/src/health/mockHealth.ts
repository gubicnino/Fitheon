// The mock Apple Health: a list of workouts kept on the phone (decision E5). Workouts are
// recorded into it first and a sync sends them later, the way the real anchored query will pick up
// what Apple Health has. Pure functions here; `useMockHealth` binds them to AsyncStorage.
import type { RawWorkout } from '@fitheon/engine';
import { NOVEMBER_2026 } from '@fitheon/engine/fixtures/november2026';

/** The first import looks back seven days (spec 3.5). */
export const IMPORT_DAYS_FIRST = 7;
/** Every later sync looks back 14 days; the engine marks older workouts invalid (MAX_AGE_DAYS). */
export const IMPORT_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How many days back a sync at `now` looks: IMPORT_DAYS, but never past the first import, which
 * took the seven days before the player started. Without this the first sync after the onboarding
 * would bring in the older workouts the first import left out.
 */
export function syncDays(now: string, startedAt: string): number {
  const sinceStart = (Date.parse(now) - Date.parse(startedAt)) / DAY_MS;
  if (Number.isNaN(sinceStart)) return IMPORT_DAYS;
  return Math.min(IMPORT_DAYS, Math.max(0, sinceStart) + IMPORT_DAYS_FIRST);
}

/**
 * A new mock Health: the November 2026 week moved by whole days so its last workout ended within
 * the day before `now`. Whole days keep the times of day; the ids are the fixture's.
 */
export function initialMockHealth(now: string): RawWorkout[] {
  const nowMs = Date.parse(now);
  const last = NOVEMBER_2026[NOVEMBER_2026.length - 1];
  if (Number.isNaN(nowMs) || last === undefined) return [];
  const shiftMs = Math.floor((nowMs - Date.parse(last.endAt)) / DAY_MS) * DAY_MS;
  const shift = (iso: string): string => new Date(Date.parse(iso) + shiftMs).toISOString();
  return NOVEMBER_2026.map(w => ({ ...w, startAt: shift(w.startAt), endAt: shift(w.endAt) }));
}

/** The workouts that started within the last `days` days and had ended by `now`. */
export function workoutsSince(all: readonly RawWorkout[], now: string, days: number): RawWorkout[] {
  const nowMs = Date.parse(now);
  const fromMs = nowMs - days * DAY_MS;
  return all.filter(w => Date.parse(w.startAt) >= fromMs && Date.parse(w.endAt) <= nowMs);
}

/** `all` with `recorded` added; a workout whose id is already there replaces the old one. */
export function withRecorded(all: readonly RawWorkout[], recorded: readonly RawWorkout[]): RawWorkout[] {
  const result = [...all];
  for (const workout of recorded) {
    const index = result.findIndex(w => w.hkUuid === workout.hkUuid);
    if (index >= 0) result[index] = workout;
    else result.push(workout);
  }
  return result;
}
