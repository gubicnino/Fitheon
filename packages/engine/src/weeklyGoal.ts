import { DAYS_PER_WEEK, MAX_AGE_DAYS, MAX_WEEKLY_GOAL, MIN_WEEKLY_GOAL, MS_PER_DAY } from './constants';

/** Weeks before the current one that a workout can still arrive for. */
const EARLIER_OPEN_WEEKS = Math.ceil(MAX_AGE_DAYS / DAYS_PER_WEEK);

/** A whole number of active days a player may aim for. */
export function isValidWeeklyGoal(goal: unknown): goal is number {
  return typeof goal === 'number' && Number.isInteger(goal) && goal >= MIN_WEEKLY_GOAL && goal <= MAX_WEEKLY_GOAL;
}

export type GoalChangeInput = {
  newGoal: number;
  /** The goal of every week that has none fixed. */
  currentGoal: number;
  /** The Monday of the current week. */
  currentWeekStart: string;
  /** Goals already fixed, by the week's Monday. */
  weekGoals: Record<string, number>;
  hasWorkouts: boolean;
};

export type GoalChange = {
  /** The goal of every week without a fixed one, from now on. */
  weeklyGoal: number;
  /** Weeks to fix at the goal they already had. */
  fixWeeks: Record<string, number>;
};

/**
 * Plans a change of the weekly goal, which applies from the next Monday. The current week and the
 * earlier weeks that workouts can still arrive for are fixed at their old goal, so a lower goal
 * never pays a bonus early. A player without workouts gets the new goal at once.
 *
 * Throws `invalid_goal` for a goal that is not allowed: the caller's mistake.
 */
export function planGoalChange(input: GoalChangeInput): GoalChange {
  const { newGoal, currentGoal, currentWeekStart, weekGoals, hasWorkouts } = input;
  if (!isValidWeeklyGoal(newGoal)) throw new Error('invalid_goal');
  const fixWeeks: Record<string, number> = {};
  if (hasWorkouts && newGoal !== currentGoal) {
    const mondayMs = Date.parse(`${currentWeekStart}T12:00:00Z`);
    for (let back = 0; back <= EARLIER_OPEN_WEEKS; back++) {
      const week = new Date(mondayMs - back * DAYS_PER_WEEK * MS_PER_DAY).toISOString().slice(0, 10);
      fixWeeks[week] = weekGoals[week] ?? currentGoal;
    }
  }
  return { weeklyGoal: newGoal, fixWeeks };
}
