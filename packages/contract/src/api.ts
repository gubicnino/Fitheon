import type { GymId } from '@fitheon/catalog';
import type { ProcessedWorkout, RawWorkout } from '@fitheon/engine';
import type { ActionError } from '@fitheon/game';

/** Failures that are not game outcomes. Rule refusals are an `ActionError` with HTTP 200. */
export type ApiError = 'unauthenticated' | 'bad_request' | 'method_not_allowed' | 'internal';

/** Every function answers with this. */
export type Envelope<T> = { ok: true; data: T } | { ok: false; error: ApiError | ActionError; message?: string };

/** `devNow` is honoured only where the server runs with `FITHEON_DEV_CLOCK=1`. */
export type SyncRequest = { workouts: RawWorkout[]; timeZone: string; devNow?: string };

export type SyncSummary = {
  workouts: ProcessedWorkout[]; duplicates: number; coins: number; xp: number;
  weeklyBonuses: { weekStart: string; xp: number }[]; levelBefore: number; levelAfter: number;
};

/** The second form brings the machine in `fromSlotId` of the previous gym over as a free copy. */
export type InstallRequest =
  | { gymId: GymId; slotId: string; lineId: string }
  | { gymId: GymId; slotId: string; fromSlotId: string };
export type UpgradeRequest = { gymId: GymId; slotId: string };
export type SwapRequest = { gymId: GymId; slotId: string; lineId: string };
/** Nothing to choose: the next gym and its price come from the rules. */
export type MoveGymRequest = Record<string, never>;
export type SetCurrentGymRequest = { gymId: GymId };
/** For buy-style and set-style. The style's id says whether it is a floor or a wall. */
export type StyleRequest = { gymId: GymId; styleId: string };
/** `goal` is 1 to 7 active days. The time zone and `devNow` decide which week is the current one, as in a sync. */
export type SetWeeklyGoalRequest = { goal: number; timeZone: string; devNow?: string };
/** The goal of every week without a fixed one; a week already running may keep another. */
export type SetWeeklyGoalResponse = { weeklyGoal: number };
/** For testing; answered only where the server runs with `FITHEON_DEV_GRANT=1`. */
export type DevGrantRequest = Record<string, never>;
export type ActionResponse = { coinsDelta: number };
/** Deletes the caller's account and every row of it. Nothing to choose. */
export type DeleteAccountRequest = Record<string, never>;
export type DeleteAccountResponse = { deleted: true };
/**
 * Ends a login to an account that already exists, from a phone with an anonymous player. The
 * `Authorization` header carries the account's token, `phoneToken` the phone player's. `keep: 'phone'`
 * moves the phone's game to the account and replaces the account's; `keep: 'account'` keeps the
 * account's. Either way the phone's anonymous player is removed. `changed` is false when the phone
 * player was already gone, so a repeated call changes nothing.
 */
export type ResolveLoginRequest = { phoneToken: string; keep: 'phone' | 'account' };
export type ResolveLoginResponse = { changed: boolean };

export const MAX_WORKOUTS_PER_SYNC = 200;

export const FUNCTIONS = {
  sync: 'sync-workouts', install: 'install-machine', upgrade: 'upgrade-machine', swap: 'swap-machine',
  moveGym: 'move-gym', setCurrentGym: 'set-current-gym', buyStyle: 'buy-style', setStyle: 'set-style',
  setWeeklyGoal: 'set-weekly-goal', deleteAccount: 'delete-account', resolveLogin: 'resolve-login', devGrant: 'dev-grant',
} as const;
