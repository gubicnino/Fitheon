// Ending a login to an account that already has a game (`resolve-login`). Both run inside the
// caller's transaction, with both auth users and both profiles locked.
import type { Tx } from './db.ts';

/** Tables whose rows belong to a player through `user_id`; `profiles` is keyed by `id` itself. */
const PLAYER_TABLES = ['workouts', 'ledger', 'weekly_progress', 'user_gyms', 'user_machines', 'user_styles'] as const;

/**
 * Replaces the game of `toId` with the game of `fromId`. The target's profile is deleted (its rows
 * cascade), the source profile is copied to the target's id with every other column as it is, and
 * every row of the source is handed to the target. Row ids do not change, so `brought_from` stays
 * valid. Afterwards the source has a profile and no other rows.
 */
export async function replaceGame(tx: Tx, fromId: string, toId: string): Promise<void> {
  await tx`delete from public.profiles where id = ${toId}`;
  // Every column of the source row, with only the id changed, so a column added later is copied too.
  await tx`insert into public.profiles
    select (jsonb_populate_record(null::public.profiles, to_jsonb(p) || jsonb_build_object('id', ${toId}::uuid))).*
    from public.profiles p where p.id = ${fromId}`;
  for (const table of PLAYER_TABLES) {
    await tx`update ${tx('public.' + table)} set user_id = ${toId} where user_id = ${fromId}`;
  }
}

/** Deletes the auth user; `on delete cascade` removes the profile and every row that is left. */
export async function removePlayer(tx: Tx, userId: string): Promise<void> {
  await tx`delete from auth.users where id = ${userId}`;
}
