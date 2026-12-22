import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { DeleteAccountResponse, SyncSummary } from '@fitheon/contract';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer, playerWithEmail, rawCall } from './helpers';
import type { Player } from './helpers';

// delete-account against the local stack. Deleting the auth user removes every row through the
// `on delete cascade` keys.

afterAll(closeAdmin);

const TABLES = ['profiles', 'workouts', 'ledger', 'weekly_progress', 'user_gyms', 'user_machines', 'user_styles'] as const;

/** Rows per table for one user. */
async function rowCounts(userId: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    const column = table === 'profiles' ? 'id' : 'user_id';
    const [row] = await admin()<{ n: number }[]>`
      select count(*)::int as n from ${admin()('public.' + table)} where ${admin()(column)} = ${userId}`;
    counts[table] = row?.n ?? 0;
  }
  return counts;
}

async function authUserExists(userId: string): Promise<boolean> {
  const rows = await admin()`select 1 from auth.users where id = ${userId}`;
  return rows.length > 0;
}

/** A player with a row in every table: the November week synced and a machine bought. */
async function playedAccount(): Promise<Player> {
  const player = await newPlayer();
  const synced = await player.call<SyncSummary>(FUNCTIONS.sync, {
    workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW,
  });
  if (!synced.body.ok) throw new Error(`sync failed: ${synced.body.error}`);
  const bought = await player.call(FUNCTIONS.install, { gymId: 'garage', slotId: 'garage.2', lineId: 'dumbbell_rack' });
  if (!bought.body.ok) throw new Error(`install failed: ${bought.body.error}`);
  // No function sells styles yet, so the owned style is written directly.
  await admin()`insert into public.user_styles (user_id, gym_id, style_id)
    values (${player.userId}, 'garage', 'garage.floor.rubber_mat')`;
  return player;
}

const remove = (p: Player) => p.call<DeleteAccountResponse>(FUNCTIONS.deleteAccount, {});

test('deleting removes the user and every row', async () => {
  const player = await playedAccount();
  for (const [table, n] of Object.entries(await rowCounts(player.userId))) {
    expect(n, `${table} before`).toBeGreaterThan(0);
  }

  const res = await remove(player);

  expect(res).toEqual({ status: 200, body: { ok: true, data: { deleted: true } } });
  expect(await rowCounts(player.userId)).toEqual(Object.fromEntries(TABLES.map(t => [t, 0])));
  expect(await authUserExists(player.userId)).toBe(false);
});

test('another player is untouched', async () => {
  const [leaving, staying] = await Promise.all([playedAccount(), playedAccount()]);
  const before = await rowCounts(staying.userId);

  expect((await remove(leaving)).body.ok).toBe(true);

  expect(await rowCounts(staying.userId)).toEqual(before);
  expect(await authUserExists(staying.userId)).toBe(true);
});

test('the old session cannot call anything afterwards', async () => {
  const player = await playedAccount();
  expect((await remove(player)).body.ok).toBe(true);

  const sync = await player.call(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });
  expect(sync).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  const again = await remove(player);
  expect(again).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  // Nothing was created again for the deleted user.
  expect(await rowCounts(player.userId)).toEqual(Object.fromEntries(TABLES.map(t => [t, 0])));
});

test('a call without a session is refused', async () => {
  const player = await playedAccount();
  const before = await rowCounts(player.userId);

  const res = await rawCall(FUNCTIONS.deleteAccount, {
    body: '{}', headers: { 'Content-Type': 'application/json' },
  });

  expect(res).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  expect(await rowCounts(player.userId)).toEqual(before);
  expect(await authUserExists(player.userId)).toBe(true);
});

test('a token whose user is gone is refused, not answered with a server error', async () => {
  // The hosted project checks tokens against its signing keys without asking Auth, so a deleted
  // user's token stays valid until it expires. Every function must still answer 401.
  const player = await newPlayer();
  await admin()`delete from auth.users where id = ${player.userId}`;

  for (const fn of [FUNCTIONS.sync, FUNCTIONS.moveGym]) {
    const body = fn === FUNCTIONS.sync ? { workouts: [], timeZone: NOVEMBER_TZ } : {};
    expect(await player.call(fn, body), fn).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  }
  expect(await rowCounts(player.userId)).toEqual(Object.fromEntries(TABLES.map(t => [t, 0])));
});

test('a player with an email is deleted, and the email can be used again', async () => {
  const email = `p-${randomUUID()}@example.com`;
  const saved = await playerWithEmail(email);
  const synced = await saved.call<SyncSummary>(FUNCTIONS.sync, { workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW });
  expect(synced.body.ok).toBe(true);

  expect(await remove(saved)).toEqual({ status: 200, body: { ok: true, data: { deleted: true } } });

  expect(await rowCounts(saved.userId)).toEqual(Object.fromEntries(TABLES.map(t => [t, 0])));
  expect(await authUserExists(saved.userId)).toBe(false);
  const again = await playerWithEmail(email);
  expect(again.userId).not.toBe(saved.userId);
});
