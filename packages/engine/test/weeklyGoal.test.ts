import { expect, test } from 'vitest';
import { isValidWeeklyGoal, planGoalChange, processWorkouts } from '@fitheon/engine';
import type { ProcessInput, RawWorkout } from '@fitheon/engine';

const TZ = 'Europe/Ljubljana';
const THIS_WEEK = '2026-11-09';
const base = { newGoal: 5, currentGoal: 3, currentWeekStart: THIS_WEEK, weekGoals: {}, hasWorkouts: true };

function walk(startAt: string): RawWorkout {
  return {
    hkUuid: startAt, activityType: 'Walking', startAt,
    endAt: new Date(Date.parse(startAt) + 1_800_000).toISOString(),
    durationS: 1800, mets: null, sourceBundle: null, title: null, userEntered: false,
  };
}

function run(incoming: RawWorkout[], over: Partial<ProcessInput>) {
  return processWorkouts({
    now: '2026-11-12T20:00:00Z', timeZone: TZ, history: [], incoming,
    defaultWeeklyGoal: 3, weekGoals: {}, bonusAwardedWeeks: [], ...over,
  });
}

test('goals are whole numbers from 1 to 7', () => {
  expect([1, 3, 7].every(isValidWeeklyGoal)).toBe(true);
  expect([0, 8, 2.5, NaN, '3', null, undefined].some(isValidWeeklyGoal)).toBe(false);
});

test('a player without workouts gets the chosen goal at once', () => {
  expect(planGoalChange({ ...base, hasWorkouts: false })).toEqual({ weeklyGoal: 5, fixWeeks: {} });
});

test('a change keeps the old goal for this week and every earlier week that can still get workouts', () => {
  expect(planGoalChange(base)).toEqual({
    weeklyGoal: 5, fixWeeks: { '2026-11-09': 3, '2026-11-02': 3, '2026-10-26': 3 },
  });
});

test('a week whose goal is already fixed keeps it', () => {
  const { fixWeeks } = planGoalChange({ ...base, weekGoals: { [THIS_WEEK]: 4 } });
  expect(fixWeeks).toEqual({ '2026-11-09': 4, '2026-11-02': 3, '2026-10-26': 3 });
});

test('choosing the goal the player already has fixes nothing', () => {
  expect(planGoalChange({ ...base, newGoal: 3 })).toEqual({ weeklyGoal: 3, fixWeeks: {} });
});

test('an invalid goal throws', () => {
  expect(() => planGoalChange({ ...base, newGoal: 8 })).toThrow('invalid_goal');
});

test('lowering the goal in the middle of a week does not pay the bonus early', () => {
  const twoDays = [walk('2026-11-09T16:00:00Z'), walk('2026-11-10T16:00:00Z')];
  const first = run(twoDays, {});
  expect(first.weeklyBonuses).toEqual([]);

  const { weeklyGoal, fixWeeks } = planGoalChange({ ...base, newGoal: 2 });
  const after = { history: first.workouts, defaultWeeklyGoal: weeklyGoal, weekGoals: fixWeeks };
  const again = run([{ ...walk('2026-11-10T18:00:00Z') }], after);
  expect(again.weeklyBonuses).toEqual([]);

  const nextWeek = run([walk('2026-11-16T16:00:00Z'), walk('2026-11-17T16:00:00Z')],
    { ...after, now: '2026-11-17T20:00:00Z' });
  expect(nextWeek.weeklyBonuses).toEqual([{ weekStart: '2026-11-16', xp: 50 }]);
});

test('old workouts that arrive after the goal was lowered are held to the old goal', () => {
  const { weeklyGoal, fixWeeks } = planGoalChange({ ...base, newGoal: 1 });
  const late = run([walk('2026-10-30T16:00:00Z')], { defaultWeeklyGoal: weeklyGoal, weekGoals: fixWeeks });
  expect(late.workouts[0]?.status).toBe('counted');
  expect(late.weeklyBonuses).toEqual([]);
});
