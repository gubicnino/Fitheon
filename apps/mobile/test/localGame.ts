// Test fixtures only: builds app states the way the server would, by running the rule packages
// locally. The app itself no longer does this; every change goes through an Edge Function.
import { levelForXp, processWorkouts } from '@fitheon/engine';
import type { RawWorkout } from '@fitheon/engine';
import { addRewards, applyAction, initialState } from '@fitheon/game';
import type { Action, ActionResult } from '@fitheon/game';
import type { SyncSummary } from '@fitheon/contract';

import { DEFAULT_WEEKLY_GOAL } from '../src/state/appState';
import type { AppState } from '../src/state/appState';

export function initialAppState(): AppState {
  return {
    playerId: '00000000-0000-0000-0000-000000000001',
    startedAt: '2026-11-01T00:00:00Z',
    game: initialState(),
    workouts: [],
    defaultWeeklyGoal: DEFAULT_WEEKLY_GOAL,
    weekGoals: {},
    bonusAwardedWeeks: [],
    clockOffsetMs: 0,
  };
}

export function act(app: AppState, action: Action): { app: AppState; result: ActionResult } {
  const result = applyAction(app.game, action);
  if (!result.ok) return { app, result };
  return { app: { ...app, game: result.state }, result };
}

export function sync(
  app: AppState,
  incoming: RawWorkout[],
  now: string,
  timeZone: string,
): { app: AppState; summary: SyncSummary } {
  const result = processWorkouts({
    now,
    timeZone,
    history: app.workouts,
    incoming,
    defaultWeeklyGoal: app.defaultWeeklyGoal,
    weekGoals: app.weekGoals,
    bonusAwardedWeeks: app.bonusAwardedWeeks,
  });
  const game = addRewards(app.game, result.coins, result.xp);
  return {
    app: {
      ...app,
      game,
      workouts: [...app.workouts, ...result.workouts],
      bonusAwardedWeeks: [...app.bonusAwardedWeeks, ...result.weeklyBonuses.map(b => b.weekStart)],
    },
    summary: {
      workouts: result.workouts,
      duplicates: result.duplicates.length,
      coins: result.coins,
      xp: result.xp,
      weeklyBonuses: result.weeklyBonuses,
      levelBefore: levelForXp(app.game.xp),
      levelAfter: levelForXp(game.xp),
    },
  };
}
