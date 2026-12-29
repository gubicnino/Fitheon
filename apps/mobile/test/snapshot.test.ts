import { rowFromProcessed, rowsFromGameState } from '@fitheon/contract';
import type { Snapshot } from '@fitheon/contract';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { initialState } from '@fitheon/game';
import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from 'vitest';

import type { AppState } from '../src/state/appState';
import { activityDays, headerView } from '../src/state/selectors';
import { appStateFrom, loadSnapshot } from '../src/server/snapshot';
import { initialAppState, sync } from './localGame';

const USER = '00000000-0000-0000-0000-000000000001';

/** The rows the server would hold for this app state, as `select *` returns them. */
function snapshotOf(app: AppState): Snapshot {
  const rows = rowsFromGameState(app.game);
  const machines = rows.machines.map((m, i) => ({
    id: `m${i}`, user_id: USER, gym_id: m.gym_id, slot_id: m.slot_id, machine_id: m.machine_id,
    quality: m.quality, installed: m.installed, brought_from: null,
  }));
  return {
    profile: {
      id: USER, ...rows.profile, weekly_goal: app.defaultWeeklyGoal, pending_weekly_goal: null,
      last_summary_seen_at: null, created_at: '2026-11-01T00:00:00Z',
    },
    gyms: rows.gyms.map(g => ({ user_id: USER, unlocked_at: '2026-11-01T00:00:00Z', ...g })),
    machines,
    styles: rows.styles.map(s => ({ user_id: USER, ...s })),
    weeks: app.bonusAwardedWeeks.map(week => ({
      user_id: USER, week_start: week, goal: 3, active_days: 0, bonus_awarded_at: '2026-11-08T20:00:00Z',
    })),
    // Newest first, as fetchSnapshot orders them; numeric columns arrive as strings from PostgREST.
    workouts: [...app.workouts].reverse().map((w, i) => ({
      id: `w${i}`, user_id: USER, ...rowFromProcessed(w),
      counted_minutes: String(w.countedMinutes) as unknown as number,
    })),
  };
}

const november = (): AppState => sync(initialAppState(), NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ).app;

test('a snapshot of a new player becomes a new game', () => {
  const app = appStateFrom(snapshotOf(initialAppState()), 0);

  expect(app.game).toEqual(initialState());
  expect(app.workouts).toEqual([]);
  expect(app.defaultWeeklyGoal).toBe(3);
  expect(app.bonusAwardedWeeks).toEqual([]);
  expect(app.playerId).toBe(USER);
});

test('the game started when the profile was created', () => {
  expect(appStateFrom(snapshotOf(initialAppState()), 0).startedAt).toBe('2026-11-01T00:00:00Z');
});

test('workout rows become the processed workouts the selectors read', () => {
  const app = appStateFrom(snapshotOf(november()), 0);

  const days = activityDays(app);
  expect(days).toHaveLength(7);
  expect(days[0]?.localDate).toBe('2026-11-08');
  expect(app.workouts).toEqual(november().workouts);
});

test('the header reads the same from a snapshot as it did from the local store', () => {
  const app = appStateFrom(snapshotOf(november()), 0);

  expect(headerView(app, '2026-11-08T20:00:00Z', 'Europe/Ljubljana')).toEqual({
    coins: 1438, level: 5, xpInto: 50, xpNeeded: 60, goalDone: 6, goal: 3,
  });
});

test('the developer clock offset is carried into the app state', () => {
  expect(appStateFrom(snapshotOf(initialAppState()), 86_400_000).clockOffsetMs).toBe(86_400_000);
});

type FakeResult = { data: unknown; error: { message: string } | null; status: number };

/** A stand-in for the query builder: every chained call returns itself, awaiting it gives `answer(table)`. */
function fakeClient(answer: (table: string) => Promise<FakeResult>): SupabaseClient {
  const builder = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'order', 'limit', 'returns', 'maybeSingle']) chain[method] = () => chain;
    chain.then = (resolve: (r: FakeResult) => unknown, reject: (e: unknown) => unknown) =>
      answer(table).then(resolve, reject);
    return chain;
  };
  return { from: builder } as unknown as SupabaseClient;
}

const empty = (table: string): Promise<FakeResult> =>
  Promise.resolve({ data: table === 'profiles' ? null : [], error: null, status: 200 });

test('a missing profile row is no_profile', async () => {
  expect(await loadSnapshot(fakeClient(empty))).toEqual({ kind: 'no_profile' });
});

test('a profile row is a ready snapshot', async () => {
  const snapshot = snapshotOf(initialAppState());
  const rows: Record<string, unknown> = {
    profiles: snapshot.profile, user_gyms: snapshot.gyms, user_machines: snapshot.machines,
    user_styles: snapshot.styles, weekly_progress: snapshot.weeks, workouts: snapshot.workouts,
  };
  const client = fakeClient(table => Promise.resolve({ data: rows[table], error: null, status: 200 }));

  expect(await loadSnapshot(client)).toEqual({ kind: 'ready', snapshot });
});

test('a failed request is an error, never no_profile', async () => {
  const offline = fakeClient(table =>
    table === 'profiles'
      ? Promise.resolve({ data: null, error: { message: 'TypeError: Network request failed' }, status: 0 })
      : empty(table));
  const refused = fakeClient(table =>
    table === 'profiles'
      ? Promise.resolve({ data: null, error: { message: 'JWT expired' }, status: 401 })
      : empty(table));
  const thrown = fakeClient(() => Promise.reject(new Error('boom')));
  const otherTable = fakeClient(table =>
    table === 'workouts'
      ? Promise.resolve({ data: null, error: { message: 'TypeError: Network request failed' }, status: 0 })
      : empty(table));

  expect(await loadSnapshot(offline)).toEqual({ kind: 'error', error: 'network' });
  expect(await loadSnapshot(refused)).toEqual({ kind: 'error', error: 'internal' });
  expect(await loadSnapshot(thrown)).toEqual({ kind: 'error', error: 'internal' });
  expect(await loadSnapshot(otherTable)).toEqual({ kind: 'error', error: 'network' });
});
