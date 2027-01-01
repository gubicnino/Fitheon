import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS, MAX_WORKOUTS_PER_SYNC } from '@fitheon/contract';
import type { Envelope, SyncSummary } from '@fitheon/contract';
import type { RawWorkout } from '@fitheon/engine';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer, rawCall } from './helpers';
import type { Player } from './helpers';

// sync-workouts against the local stack, which serves the functions with FITHEON_DEV_CLOCK=1
// (supabase/functions/.env), so `devNow` puts the server in the November week.

const NOVEMBER = { workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW };
const NOVEMBER_WEEK = '2026-11-02';
const MS_PER_DAY = 86_400_000;

afterAll(closeAdmin);

function data(body: Envelope<SyncSummary>): SyncSummary {
  if (!body.ok) throw new Error(`expected ok, got ${body.error}: ${body.message ?? ''}`);
  return body.data;
}

async function profileOf(userId: string) {
  const [row] = await admin()<{ coins: number; xp: number; level: number }[]>`
    select coins, xp, level from public.profiles where id = ${userId}`;
  return row;
}

async function workoutCount(userId: string): Promise<number> {
  const [row] = await admin()<{ n: number }[]>`select count(*)::int as n from public.workouts where user_id = ${userId}`;
  return row?.n ?? 0;
}

async function syncNovember(player: Player) {
  return player.call<SyncSummary>(FUNCTIONS.sync, NOVEMBER);
}

function walk(hkUuid: string, startAt: string): RawWorkout {
  const endAt = new Date(Date.parse(startAt) + 30 * 60_000).toISOString();
  return {
    hkUuid, activityType: 'Walking', startAt, endAt, durationS: 1800, mets: null,
    sourceBundle: 'com.apple.health', title: null, userEntered: false,
  };
}

test('the November week earns the spec totals', async () => {
  const player = await newPlayer();
  const res = await syncNovember(player);
  expect(res.status).toBe(200);
  const summary = data(res.body);
  expect(summary).toMatchObject({ coins: 1438, xp: 190, levelBefore: 1, levelAfter: 5, duplicates: 0 });
  expect(summary.workouts).toHaveLength(12);

  expect(await profileOf(player.userId)).toEqual({ coins: 1438, xp: 190, level: 5 });
  expect(await workoutCount(player.userId)).toBe(12);
  const [week] = await admin()`select active_days, bonus_awarded_at from public.weekly_progress
    where user_id = ${player.userId} and week_start = ${NOVEMBER_WEEK}`;
  expect(week?.active_days).toBe(6);
  expect(week?.bonus_awarded_at).not.toBeNull();
});

test('syncing the same week again earns nothing', async () => {
  const player = await newPlayer();
  await syncNovember(player);
  const again = data((await syncNovember(player)).body);
  expect(again).toMatchObject({ duplicates: 12, coins: 0, xp: 0, workouts: [], weeklyBonuses: [] });
  expect(await profileOf(player.userId)).toEqual({ coins: 1438, xp: 190, level: 5 });
  expect(await workoutCount(player.userId)).toBe(12);
});

test('the same sync sent twice at once is rewarded once', async () => {
  const player = await newPlayer();
  const results = await Promise.all([syncNovember(player), syncNovember(player)]);
  expect(results.map(r => r.status)).toEqual([200, 200]);
  const coins = results.map(r => data(r.body).coins).sort((a, b) => a - b);
  expect(coins).toEqual([0, 1438]);
  expect(await profileOf(player.userId)).toEqual({ coins: 1438, xp: 190, level: 5 });
  expect(await workoutCount(player.userId)).toBe(12);
});

test('the ledger adds up to the profile', async () => {
  const player = await newPlayer();
  await syncNovember(player);
  await syncNovember(player);
  const [sum] = await admin()<{ coins: number; xp: number }[]>`
    select coalesce(sum(coins_delta), 0)::int as coins, coalesce(sum(xp_delta), 0)::int as xp
    from public.ledger where user_id = ${player.userId}`;
  const profile = await profileOf(player.userId);
  expect(sum).toEqual({ coins: profile?.coins, xp: profile?.xp });
});

test('every rewarded workout and the weekly bonus have a ledger row', async () => {
  const player = await newPlayer();
  const summary = data((await syncNovember(player)).body);
  const rewarded = summary.workouts.filter(w => w.coins > 0 || w.xp > 0);
  expect(rewarded).toHaveLength(10);

  const rows = await admin()<{ kind: string; coins_delta: number; xp_delta: number; ref: string }[]>`
    select kind, coins_delta, xp_delta, ref from public.ledger where user_id = ${player.userId} and kind <> 'starter'`;
  const workoutRows = rows.filter(r => r.kind === 'workout');
  expect(workoutRows).toHaveLength(10);
  for (const w of rewarded) {
    expect(workoutRows).toContainEqual({ kind: 'workout', coins_delta: w.coins, xp_delta: w.xp, ref: w.hkUuid });
  }
  expect(rows.filter(r => r.kind === 'weekly_bonus')).toEqual([
    { kind: 'weekly_bonus', coins_delta: 0, xp_delta: summary.weeklyBonuses[0]?.xp, ref: NOVEMBER_WEEK },
  ]);
});

test('a stored workout older than the window is a duplicate when resent', async () => {
  const player = await newPlayer();
  const day = '2026-12-01T08:00:00.000Z';
  const workout = walk('old-walk', new Date(Date.parse(day) - MS_PER_DAY).toISOString());
  const first = data((await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [workout], timeZone: NOVEMBER_TZ, devNow: day })).body);
  expect(first.workouts.map(w => w.status)).toEqual(['counted']);

  const later = new Date(Date.parse(day) + 30 * MS_PER_DAY).toISOString();
  const resent = data((await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [workout], timeZone: NOVEMBER_TZ, devNow: later })).body);
  expect(resent).toMatchObject({ duplicates: 1, workouts: [], coins: 0, xp: 0 });
  expect(await workoutCount(player.userId)).toBe(1);
});

test('an empty list is fine and creates the profile', async () => {
  const player = await newPlayer();
  const summary = data((await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ })).body);
  expect(summary).toMatchObject({ workouts: [], duplicates: 0, coins: 0, xp: 0, levelBefore: 1, levelAfter: 1 });
  expect(await profileOf(player.userId)).toEqual({ coins: 0, xp: 0, level: 1 });
});

test('a bad request writes nothing', async () => {
  const one = NOVEMBER_2026[0]!;
  const bodies: [string, unknown][] = [
    ['workouts missing', { timeZone: NOVEMBER_TZ }],
    ['too many workouts', { ...NOVEMBER, workouts: Array.from({ length: MAX_WORKOUTS_PER_SYNC + 1 }, (_, i) => ({ ...one, hkUuid: `w${i}` })) }],
    ['hkUuid is a number', { ...NOVEMBER, workouts: [{ ...one, hkUuid: 42 }] }],
    ['unknown time zone', { ...NOVEMBER, timeZone: 'Mars/Phobos' }],
  ];
  for (const [what, body] of bodies) {
    const player = await newPlayer();
    const res = await player.call(FUNCTIONS.sync, body);
    expect(res.status, what).toBe(400);
    expect(res.body, what).toMatchObject({ ok: false, error: 'bad_request' });
    expect(await workoutCount(player.userId), what).toBe(0);
  }
});

test('a body that is not JSON is refused with 400', async () => {
  const player = await newPlayer();
  const { data: session } = await player.client.auth.getSession();
  const res = await rawCall(FUNCTIONS.sync, {
    body: 'not json',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session?.access_token}` },
  });
  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({ ok: false, error: 'bad_request' });
  expect(await workoutCount(player.userId)).toBe(0);
});

test('a user id in the body is ignored', async () => {
  const [player, other] = await Promise.all([newPlayer(), newPlayer()]);
  const res = await player.call(FUNCTIONS.sync, { ...NOVEMBER, userId: other.userId, user_id: other.userId });
  expect(res.status).toBe(200);
  expect(await workoutCount(player.userId)).toBe(12);
  expect(await workoutCount(other.userId)).toBe(0);
  expect(await profileOf(other.userId)).toBeUndefined();
});

test('a full batch over several weeks is stored whole and matches the ledger', async () => {
  const player = await newPlayer();
  const now = Date.parse(NOVEMBER_NOW);
  const workouts = Array.from({ length: MAX_WORKOUTS_PER_SYNC }, (_, i) =>
    walk(`full-${i}`, new Date(now - MS_PER_DAY / 2 - i * 90 * 60_000).toISOString()));
  const summary = data((await player.call<SyncSummary>(FUNCTIONS.sync, { ...NOVEMBER, workouts })).body);
  expect(summary.workouts).toHaveLength(MAX_WORKOUTS_PER_SYNC);
  expect(await workoutCount(player.userId)).toBe(MAX_WORKOUTS_PER_SYNC);

  const [ledger] = await admin()<{ coins: number; xp: number }[]>`
    select sum(coins_delta)::int as coins, sum(xp_delta)::int as xp from public.ledger where user_id = ${player.userId}`;
  expect(ledger).toEqual({ coins: summary.coins, xp: summary.xp });
  expect(await profileOf(player.userId)).toMatchObject({ coins: summary.coins, xp: summary.xp });

  const weeks = await admin()<{ active_days: number; days: number }[]>`
    select p.active_days, (select count(distinct w.local_date)::int from public.workouts w
      where w.user_id = p.user_id and w.week_start = p.week_start and w.status = 'counted') as days
    from public.weekly_progress p where p.user_id = ${player.userId}`;
  expect(weeks.length).toBeGreaterThan(1);
  for (const week of weeks) expect(week.active_days).toBe(week.days);
});
