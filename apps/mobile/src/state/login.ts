// Comparing the gym on this phone with the gym in an account, for a login to an account that
// already exists. Pure over the snapshots both sessions read.
import { getGym } from '@fitheon/catalog';
import type { Snapshot } from '@fitheon/contract';

/** What a card on the choice screen shows about one gym. */
export type GymSummary = {
  gymName: string;
  level: number;
  coins: number;
  /** Every machine owned, installed or stored, in every gym. */
  machines: number;
  /** Counted workouts among those read (the read stops at ACTIVITY_LIMIT). */
  workouts: number;
  /** The start of the newest counted workout. */
  lastWorkoutAt: string | null;
};

export function gymSummary(snapshot: Snapshot): GymSummary {
  const counted = snapshot.workouts.filter(w => w.status === 'counted');
  const newest = counted.reduce<string | null>(
    (latest, w) => (latest === null || Date.parse(w.start_at) > Date.parse(latest) ? w.start_at : latest),
    null,
  );
  const gymId = snapshot.profile.current_gym;
  return {
    gymName: getGym(gymId)?.name ?? gymId,
    level: snapshot.profile.level,
    coins: snapshot.profile.coins,
    machines: snapshot.machines.length,
    workouts: counted.length,
    lastWorkoutAt: newest,
  };
}

/** A gym with nothing to lose: no workouts, only the starter machine, only the first gym. */
export function isUntouched(snapshot: Snapshot): boolean {
  return snapshot.workouts.length === 0 && snapshot.machines.length <= 1 && snapshot.gyms.length <= 1;
}

/**
 * What happens after a known email's code is confirmed. Null means that side has no game. Only when
 * both gyms have something to lose is the player asked; otherwise the side with nothing is dropped.
 * When neither has anything, a phone that has a game keeps it, so the player does not go through
 * the onboarding again.
 */
export function loginOutcome(phone: Snapshot | null, account: Snapshot | null): 'ask' | 'keep_phone' | 'keep_account' {
  if (phone === null) return 'keep_account';
  if (account === null || isUntouched(account)) return 'keep_phone';
  if (isUntouched(phone)) return 'keep_account';
  return 'ask';
}
