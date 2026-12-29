import type { Snapshot, UserMachineRow, WorkoutRow } from '@fitheon/contract';
import type { WorkoutStatus } from '@fitheon/engine';
import { expect, test } from 'vitest';

import { gymSummary, isUntouched, loginOutcome } from '../src/state/login';

const USER = '00000000-0000-0000-0000-000000000001';

function machine(i: number, gymId = 'garage'): UserMachineRow {
  return {
    id: `m${i}`, user_id: USER, gym_id: gymId, slot_id: `${gymId}.${i + 1}`, machine_id: 'dumbbell_rack',
    quality: 1, installed: true, brought_from: null,
  };
}

function workout(i: number, status: WorkoutStatus, startAt: string): WorkoutRow {
  return {
    id: `w${i}`, user_id: USER, hk_uuid: `hk${i}`, activity_type: 'traditionalStrengthTraining', source_bundle: null,
    title: null, start_at: startAt, end_at: startAt, duration_s: 1800, mets: null, user_entered: false,
    local_date: startAt.slice(0, 10), week_start: null, counted_minutes: 30, multiplier: 1.25, status,
    coins_awarded: status === 'counted' ? 75 : 0, xp_awarded: 0,
  };
}

/** A player's rows: the starter state, changed by `over`. Workouts are newest first, as the read returns them. */
function snapshot(over: Partial<Snapshot> & { coins?: number; level?: number; currentGym?: string } = {}): Snapshot {
  const { coins = 0, level = 1, currentGym = 'garage', ...rows } = over;
  return {
    profile: {
      id: USER, coins, xp: 0, level, weekly_goal: 3, pending_weekly_goal: null, current_gym: currentGym,
      last_summary_seen_at: null, created_at: '2026-11-01T00:00:00Z',
    },
    gyms: [{ user_id: USER, gym_id: 'garage', floor_style: 'garage.floor.concrete', wall_style: 'garage.wall.bare_block',
      unlocked_at: '2026-11-01T00:00:00Z' }],
    machines: [machine(0)],
    styles: [],
    weeks: [],
    workouts: [],
    ...rows,
  };
}

const played = () => snapshot({ coins: 240, level: 3, workouts: [workout(0, 'counted', '2026-12-14T07:00:00Z')] });

test('a new player is untouched', () => {
  expect(isUntouched(snapshot())).toBe(true);
});

test('a workout, a second machine or a second gym is progress', () => {
  expect(isUntouched(snapshot({ workouts: [workout(0, 'below_min', '2026-12-14T07:00:00Z')] }))).toBe(false);
  expect(isUntouched(snapshot({ machines: [machine(0), machine(1)] }))).toBe(false);
  const second = { ...snapshot().gyms[0]!, gym_id: 'neighbourhood' };
  expect(isUntouched(snapshot({ gyms: [...snapshot().gyms, second] }))).toBe(false);
});

test('an untouched phone gym is not asked about', () => {
  expect(loginOutcome(snapshot(), played())).toBe('keep_account');
  expect(loginOutcome(null, played())).toBe('keep_account');
});

test('an account without a game takes the phone gym', () => {
  expect(loginOutcome(played(), null)).toBe('keep_phone');
  expect(loginOutcome(played(), snapshot())).toBe('keep_phone');
  // Nothing to lose on either side: the phone keeps its player past the onboarding.
  expect(loginOutcome(snapshot(), null)).toBe('keep_phone');
});

test('with no game on either side the account is used', () => {
  expect(loginOutcome(null, null)).toBe('keep_account');
});

test('two played gyms ask', () => {
  expect(loginOutcome(played(), played())).toBe('ask');
});

test('the summary counts only counted workouts', () => {
  const s = snapshot({
    coins: 1150, level: 8, currentGym: 'neighbourhood',
    machines: [machine(0), machine(1), machine(0, 'neighbourhood')],
    workouts: [
      workout(3, 'daily_cap', '2026-12-03T07:00:00Z'),
      workout(2, 'counted', '2026-12-02T07:00:00Z'),
      workout(1, 'below_min', '2026-12-01T07:00:00Z'),
      workout(0, 'counted', '2026-11-30T07:00:00Z'),
    ],
  });

  expect(gymSummary(s)).toEqual({
    gymName: 'Neighbourhood gym', level: 8, coins: 1150, machines: 3, workouts: 2,
    lastWorkoutAt: '2026-12-02T07:00:00Z',
  });
});

test('a player without counted workouts has no last workout', () => {
  expect(gymSummary(snapshot())).toEqual({
    gymName: 'Garage', level: 1, coins: 0, machines: 1, workouts: 0, lastWorkoutAt: null,
  });
});
