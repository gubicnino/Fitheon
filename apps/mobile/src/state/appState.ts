import type { ProcessedWorkout } from '@fitheon/engine';
import type { GameState } from '@fitheon/game';

export type { SyncSummary } from '@fitheon/contract';

/** The design's weekly goal; choosing a goal is issue #47. */
export const DEFAULT_WEEKLY_GOAL = 3;

/**
 * What the screens and selectors read. Built from the server's rows (`appStateFrom`); the app
 * never changes it itself, every change is an Edge Function call followed by a refetch.
 */
export type AppState = {
  /** The player's user id, shown shortened in Settings. */
  playerId: string;
  /** When the profile was created on the server: the start of the game. */
  startedAt: string;
  game: GameState;
  /** The newest processed workouts, oldest first. */
  workouts: ProcessedWorkout[];
  defaultWeeklyGoal: number;
  /** weekStart -> goal fixed for that week. */
  weekGoals: Record<string, number>;
  bonusAwardedWeeks: string[];
  /** Developer clock offset, kept on the device; 0 in normal use. */
  clockOffsetMs: number;
};
