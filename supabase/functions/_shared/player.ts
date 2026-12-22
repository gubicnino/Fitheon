// Loading, locking and storing a player's game. Every function that changes a player runs
// inside `withPlayer`, so two calls for one player run one after the other.
import { gameStateFromRows, rowsFromGameState } from '@fitheon/contract';
import type { LedgerKind, ProfileRow, UserGymRow, UserMachineRow, UserStyleRow } from '@fitheon/contract';
import { initialState } from '@fitheon/game';
import type { GameState } from '@fitheon/game';
import { sql } from './db.ts';
import { UserGone } from './http.ts';
import type { Tx } from './db.ts';

export type Player = { profile: ProfileRow; game: GameState };

export type LedgerEntry = { kind: LedgerKind; coinsDelta: number; xpDelta: number; ref: string };

export async function addLedger(tx: Tx, userId: string, entry: LedgerEntry): Promise<void> {
  await tx`insert into public.ledger (user_id, kind, coins_delta, xp_delta, ref)
    values (${userId}, ${entry.kind}, ${entry.coinsDelta}, ${entry.xpDelta}, ${entry.ref})`;
}

/**
 * Stores the game as rows: an upsert of every row, since machines are never deleted and gyms
 * never locked again.
 */
export async function saveGame(tx: Tx, userId: string, game: GameState): Promise<void> {
  const rows = rowsFromGameState(game);
  const p = rows.profile;
  await tx`update public.profiles
    set coins = ${p.coins}, xp = ${p.xp}, level = ${p.level}, current_gym = ${p.current_gym}
    where id = ${userId}`;

  for (const gym of rows.gyms) {
    await tx`insert into public.user_gyms (user_id, gym_id, floor_style, wall_style)
      values (${userId}, ${gym.gym_id}, ${gym.floor_style}, ${gym.wall_style})
      on conflict (user_id, gym_id) do update
        set floor_style = excluded.floor_style, wall_style = excluded.wall_style`;
  }

  for (const style of rows.styles) {
    await tx`insert into public.user_styles (user_id, gym_id, style_id)
      values (${userId}, ${style.gym_id}, ${style.style_id})
      on conflict do nothing`;
  }

  // Machines taken out of a slot first, so a swap never has two installed rows at once
  // (the database allows one installed machine per slot).
  const machines = [...rows.machines].sort((a, b) => Number(a.installed) - Number(b.installed));
  for (const m of machines) {
    await tx`insert into public.user_machines (user_id, gym_id, slot_id, machine_id, quality, installed)
      values (${userId}, ${m.gym_id}, ${m.slot_id}, ${m.machine_id}, ${m.quality}, ${m.installed})
      on conflict (user_id, gym_id, slot_id, machine_id) do update
        set quality = excluded.quality, installed = excluded.installed`;
  }
  for (const m of machines) {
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
  await saveGame(tx, userId, initialState());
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
