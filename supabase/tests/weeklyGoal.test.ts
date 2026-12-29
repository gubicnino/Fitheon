import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { SetWeeklyGoalResponse, SyncSummary } from '@fitheon/contract';
import type { RawWorkout } from '@fitheon/engine';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// set-weekly-goal against the local stack, with the developer clock on (see sync.test.ts).

const WEDNESDAY = '2026-11-11T18:00:00Z';

afterAll(closeAdmin);

function setGoal(player: Player, goal: unknown, devNow = WEDNESDAY, timeZone = NOVEMBER_TZ) {
  return player.call<SetWeeklyGoalResponse>(FUNCTIONS.setWeeklyGoal, { goal, timeZone, devNow });
}

async function sync(player: Player, workouts: RawWorkout[], devNow: string): Promise<SyncSummary> {
  const { body } = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts, timeZone: NOVEMBER_TZ, devNow });
  if (!body.ok) throw new Error(`sync failed: ${body.error}`);
  return body.data;
}

function walk(startAt: string): RawWorkout {
  return {
    hkUuid: `walk-${startAt}`, activityType: 'Walking', startAt,
    endAt: new Date(Date.parse(startAt) + 30 * 60_000).toISOString(), durationS: 1800, mets: null,
    sourceBundle: 'com.apple.health', title: null, userEntered: false,
  };
}

async function weeklyGoalOf(player: Player): Promise<number | undefined> {
  const [row] = await admin()<{ weekly_goal: number }[]>`
    select weekly_goal from public.profiles where id = ${player.userId}`;
  return row?.weekly_goal;
}

/** The fixed goal of each week with a row. */
async function fixedGoals(player: Player): Promise<Record<string, number>> {
  const rows = await admin()<{ week: string; goal: number }[]>`
    select week_start::text as week, goal from public.weekly_progress where user_id = ${player.userId}`;
  return Object.fromEntries(rows.map(r => [r.week, r.goal]));
}

test('a new player is created with the chosen goal, which counts at once', async () => {
  const player = await newPlayer();
  const { status, body } = await setGoal(player, 5);
  expect(status).toBe(200);
  expect(body).toEqual({ ok: true, data: { weeklyGoal: 5 } });
  expect(await weeklyGoalOf(player)).toBe(5);
  expect(await fixedGoals(player)).toEqual({});

  await sync(player, NOVEMBER_2026, NOVEMBER_NOW);
  // The fixture has a workout in each of these weeks.
  expect(await fixedGoals(player)).toEqual({ '2026-10-26': 5, '2026-11-02': 5 });
});

test('a changed goal leaves the current week alone and applies from the next', async () => {
  const player = await newPlayer();
  await sync(player, NOVEMBER_2026, NOVEMBER_NOW);
  await setGoal(player, 5);
  expect(await weeklyGoalOf(player)).toBe(5);
  expect(await fixedGoals(player)).toEqual({ '2026-10-26': 3, '2026-11-02': 3, '2026-11-09': 3 });

  await sync(player, [walk('2026-11-17T10:00:00Z')], '2026-11-17T18:00:00Z');
  expect((await fixedGoals(player))['2026-11-16']).toBe(5);
});

test('a lower goal pays no bonus for this week or for old workouts that arrive late', async () => {
  const player = await newPlayer();
  await sync(player, NOVEMBER_2026, NOVEMBER_NOW);
  await setGoal(player, 1);
  const summary = await sync(player, [walk('2026-10-30T10:00:00Z'), walk('2026-11-10T10:00:00Z')], WEDNESDAY);
  expect(summary.workouts.map(w => w.status)).toEqual(['counted', 'counted']);
  expect(summary.weeklyBonuses).toEqual([]);
});

test('changing it twice in a week keeps the goal the week started with', async () => {
  const player = await newPlayer();
  await sync(player, NOVEMBER_2026, NOVEMBER_NOW);
  await setGoal(player, 5);
  await setGoal(player, 2);
  expect(await weeklyGoalOf(player)).toBe(2);
  expect((await fixedGoals(player))['2026-11-09']).toBe(3);
});

test('a goal outside 1 to 7 or an unknown time zone is a bad request and changes nothing', async () => {
  const player = await newPlayer();
  await setGoal(player, 4);
  for (const goal of [0, 8, 2.5, '3', null, undefined]) {
    const { status, body } = await setGoal(player, goal);
    expect(status).toBe(400);
    expect(body).toMatchObject({ ok: false, error: 'bad_request' });
  }
  expect((await setGoal(player, 2, WEDNESDAY, 'Mars/Olympus')).status).toBe(400);
  expect(await weeklyGoalOf(player)).toBe(4);
});
