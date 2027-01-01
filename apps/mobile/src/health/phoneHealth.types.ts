import type { RawWorkout } from '@fitheon/engine';

/** Where this phone keeps workouts: Health Connect in the Android build, the mock elsewhere. */
export interface PhoneHealth {
  /** True when the workouts are the mock's, kept by the app itself. */
  mock: boolean;
  /**
   * The workouts a sync at `now` sends: started within `days` days and ended by `now`.
   * `askAccess` may open the system's permission screen, so only a tap of the player sets it.
   * Throws HealthAccessError when the workouts may not be read.
   */
  fetch(now: string, days: number, options?: { askAccess?: boolean }): Promise<RawWorkout[]>;
  /** Developer buttons: saves workouts as if another app had recorded them. */
  recordMany(workouts: RawWorkout[]): Promise<void>;
  /** Developer buttons: removes what `recordMany` saved. Workouts of other apps stay. */
  clear(): Promise<void>;
  /** True while the permission screen is open and just after it, when returning is not "opening the app". */
  askingAccess(): boolean;
}

/** The phone's health store cannot be used; the message is for the player. */
export class HealthAccessError extends Error {}
