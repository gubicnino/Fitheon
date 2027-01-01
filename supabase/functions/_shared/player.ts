// Loading, locking and storing a player's game. Every function that changes a player runs
// inside `withPlayer`, so two calls for one player run one after the other.
import { changedRows, gameStateFromRows } from '@fitheon/contract';
import type { LedgerKind, ProfileRow, UserGymRow, UserMachineRow, UserStyleRow } from '@fitheon/contract';
import { initialState } from '@fitheon/game';
import type { GameState } from '@fitheon/game';
import { sql } from './db.ts';
import { UserGone } from './http.ts';
import type { Tx } from './db.ts';

export type Player = { profile: ProfileRow; game: GameState };

export type LedgerEntry = { kind: LedgerKind; coinsDelta: number; xpDelta: number; ref: string };

export async function addLedger(tx: Tx, userId: string, ...entries: LedgerEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const rows = entries.map(e => ({
    user_id: userId, kind: e.kind, coins_delta: e.coinsDelta, xp_delta: e.xpDelta, ref: e.ref,
  }));
  await tx`insert into public.ledger ${tx(rows)}`;
}

/**
 * Stores the game: an upsert of the rows that differ from `before`, the game as it is stored now
 * (null when nothing is). One statement per table, since each is a round trip to the database.
 * Machines are never deleted and gyms never locked again, so there is nothing to delete.
 */
export async function saveGame(tx: Tx, userId: string, before: GameState | null, after: GameState): Promise<void> {
  const rows = changedRows(before, after);
  const p = rows.profile;
  await tx`update public.profiles
    set coins = ${p.coins}, xp = ${p.xp}, level = ${p.level}, current_gym = ${p.current_gym}
    where id = ${userId}`;

  if (rows.gyms.length > 0) {
    await tx`insert into public.user_gyms ${tx(rows.gyms.map(g => ({ user_id: userId, ...g })))}
      on conflict (user_id, gym_id) do update
        set floor_style = excluded.floor_style, wall_style = excluded.wall_style`;
  }

  if (rows.styles.length > 0) {
    await tx`insert into public.user_styles ${tx(rows.styles.map(s => ({ user_id: userId, ...s })))}
      on conflict do nothing`;
  }

  // Machines taken out of a slot first, in a statement of their own, so a swap never has two
  // installed rows at once (the database allows one installed machine per slot).
  for (const installed of [false, true]) {
    const machines = rows.machines
      .filter(m => m.installed === installed)
      .map(({ broughtFromKey: _key, ...m }) => ({ user_id: userId, ...m }));
    if (machines.length === 0) continue;
    await tx`insert into public.user_machines ${tx(machines)}
      on conflict (user_id, gym_id, slot_id, machine_id) do update
        set quality = excluded.quality, installed = excluded.installed`;
  }
  // At most one machine is brought over per action, so these stay single statements.
  for (const m of rows.machines) {
    const from = m.broughtFromKey;
    if (!from) continue;
    await tx`update public.user_machines as copy
      set brought_from = source.id
      from public.user_machines as source
      where copy.user_id = ${userId} and copy.gym_id = ${m.gym_id} and copy.slot_id = ${m.slot_id}
        and copy.machine_id = ${m.machine_id} and copy.brought_from is null
        and source.user_id = ${userId} and source.gym_id = ${from.gym_id} and source.slot_id = ${from.slot_id}
        and source.machine_id = ${from.machine_id}`;
  }
}

const FOREIGN_KEY_VIOLATION = '23503';

/** Creates the profile and the starter state on the player's first call (decision D4). Safe to race. */
async function ensureStarted(tx: Tx, userId: string): Promise<void> {
  // A second transaction racing this insert waits for the first to commit, then does nothing.
  const created = await tx`insert into public.profiles (id) values (${userId})
    on conflict (id) do nothing returning id`.catch((error: unknown) => {
    // profiles.id references auth.users: the account was deleted while its token is still valid.
    if ((error as { code?: unknown }).code === FOREIGN_KEY_VIOLATION) throw new UserGone();
    throw error;
  });
  if (created.length === 0) return;
  await saveGame(tx, userId, null, initialState());
  await addLedger(tx, userId, { kind: 'starter', coinsDelta: 0, xpDelta: 0, ref: 'initial_state' });
}

/**
 * Runs `fn` in one transaction with the player's profile row locked and their game loaded.
 * Commits when `fn` returns, rolls back when it throws.
 */
export async function withPlayer<T>(userId: string, fn: (tx: Tx, player: Player) => Promise<T>): Promise<T> {
  const result = await sql.begin(async tx => {
    await ensureStarted(tx, userId);
    const [profile] = await tx<ProfileRow[]>`select * from public.profiles where id = ${userId} for update`;
    if (!profile) throw new Error(`profile ${userId} is missing after it was created`);
    const gyms = await tx<UserGymRow[]>`select * from public.user_gyms where user_id = ${userId}`;
    const machines = await tx<UserMachineRow[]>`select * from public.user_machines where user_id = ${userId}`;
    const styles = await tx<UserStyleRow[]>`select * from public.user_styles where user_id = ${userId}`;
    const game = gameStateFromRows({ profile, gyms, machines, styles });
    return await fn(tx, { profile, game });
  });
  return result as T;
}
