import { afterAll, expect, test } from 'vitest';
import { GYMS } from '@fitheon/catalog';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse, Envelope, SyncSummary } from '@fitheon/contract';
import { levelForXp } from '@fitheon/engine';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// move-gym against the local stack. The Neighbourhood gym opens at level 6 (200 XP) for 500 coins.

afterAll(closeAdmin);

type Reply = { status: number; body: Envelope<ActionResponse> };

const move = (p: Player): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.moveGym, {});

/** A started player (profile and starter rows exist) whose coins and XP are set directly. */
async function playerWith(coins: number, xp: number): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  await admin()`update public.profiles set coins = ${coins}, xp = ${xp}, level = ${levelForXp(xp)}
    where id = ${player.userId}`;
  return player;
}

async function profileOf(userId: string) {
  const [row] = await admin()<{ coins: number; current_gym: string }[]>`
    select coins, current_gym from public.profiles where id = ${userId}`;
  return row;
}

async function gymsOf(userId: string) {
  return admin()<{ gym_id: string; floor_style: string; wall_style: string }[]>`
    select gym_id, floor_style, wall_style from public.user_gyms where user_id = ${userId} order by gym_id`;
}

async function machinesOf(userId: string) {
  return admin()<{ id: string; gym_id: string; slot_id: string; machine_id: string; quality: number; installed: boolean }[]>`
    select id, gym_id, slot_id, machine_id, quality, installed from public.user_machines
    where user_id = ${userId} order by id`;
}

async function movesOf(userId: string) {
  return admin()<{ coins_delta: number; xp_delta: number; ref: string }[]>`
    select coins_delta, xp_delta, ref from public.ledger
    where user_id = ${userId} and kind = 'move_gym' order by id`;
}

const GARAGE = { gym_id: 'garage', floor_style: 'garage.floor.concrete', wall_style: 'garage.wall.bare_block' };

async function expectNotMoved(player: Player, coins: number): Promise<void> {
  expect(await profileOf(player.userId)).toEqual({ coins, current_gym: 'garage' });
  expect(await gymsOf(player.userId)).toEqual([GARAGE]);
  expect(await movesOf(player.userId)).toEqual([]);
}

test('below the level gate the move is refused', async () => {
  const player = await playerWith(1000, 190);
  expect(await move(player)).toEqual({ status: 200, body: { ok: false, error: 'level_too_low' } });
  await expectNotMoved(player, 1000);
});

test('without the coins the move is refused', async () => {
  const player = await playerWith(499, 200);
  expect(await move(player)).toEqual({ status: 200, body: { ok: false, error: 'insufficient_coins' } });
  await expectNotMoved(player, 499);
});

test('moving unlocks the next gym with default styles', async () => {
  const player = await playerWith(600, 200);
  const machines = await machinesOf(player.userId);
  expect(machines).toHaveLength(1);

  expect(await move(player)).toEqual({ status: 200, body: { ok: true, data: { coinsDelta: -500 } } });

  expect(await profileOf(player.userId)).toEqual({ coins: 100, current_gym: 'neighbourhood' });
  expect(await gymsOf(player.userId)).toEqual([
    GARAGE,
    { gym_id: 'neighbourhood', floor_style: 'neighbourhood.floor.rubber', wall_style: 'neighbourhood.wall.white' },
  ]);
  expect(await movesOf(player.userId)).toEqual([{ coins_delta: -500, xp_delta: 0, ref: 'neighbourhood' }]);
  // The Garage keeps its machine and nothing is put in the new gym.
  expect(await machinesOf(player.userId)).toEqual(machines);
});

test('two moves at once move once', async () => {
  const player = await playerWith(600, 200);
  const bodies = (await Promise.all([move(player), move(player)])).map(r => r.body);
  expect(bodies).toContainEqual({ ok: true, data: { coinsDelta: -500 } });
  // The second call sees the Neighbourhood gym, whose next gym opens at level 16.
  expect(bodies).toContainEqual({ ok: false, error: 'level_too_low' });
  expect(await profileOf(player.userId)).toEqual({ coins: 100, current_gym: 'neighbourhood' });
  expect(await movesOf(player.userId)).toHaveLength(1);
});

test('the last gym has nowhere to move to', async () => {
  const player = await playerWith(10_000, 100_000);
  for (const gym of GYMS.slice(1)) {
    await admin()`insert into public.user_gyms (user_id, gym_id, floor_style, wall_style)
      values (${player.userId}, ${gym.id}, ${`${gym.id}.floor`}, ${`${gym.id}.wall`})`;
  }
  expect(await move(player)).toEqual({ status: 200, body: { ok: false, error: 'no_next_gym' } });
  expect((await profileOf(player.userId))?.coins).toBe(10_000);
});

test('a gym or a price in the body is ignored', async () => {
  const player = await playerWith(600, 200);
  const reply = await player.call<ActionResponse>(FUNCTIONS.moveGym, { gymId: 'elite', cost: 0 });
  expect(reply.body).toEqual({ ok: true, data: { coinsDelta: -500 } });
  expect((await profileOf(player.userId))?.current_gym).toBe('neighbourhood');
});

test('a body that is not an object is refused', async () => {
  const player = await playerWith(600, 200);
  const reply = await player.call<ActionResponse>(FUNCTIONS.moveGym, []);
  expect(reply.status).toBe(400);
  expect(reply.body).toMatchObject({ ok: false, error: 'bad_request' });
  await expectNotMoved(player, 600);
});

test('the ledger still adds up after a move', async () => {
  // Coins and XP earned through a sync, so the ledger holds all of them: 1438 coins and 190 XP
  // from November, and the 10 XP to level 6 added with their own row.
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, {
    workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW,
  });
  if (!res.body.ok) throw new Error(`November sync failed: ${res.body.error}`);
  await admin()`update public.profiles set xp = xp + 10, level = 6 where id = ${player.userId}`;
  await admin()`insert into public.ledger (user_id, kind, xp_delta, ref) values (${player.userId}, 'workout', 10, 'test')`;

  expect((await move(player)).body).toEqual({ ok: true, data: { coinsDelta: -500 } });

  const [sum] = await admin()<{ coins: number; xp: number }[]>`
    select sum(coins_delta)::int as coins, sum(xp_delta)::int as xp from public.ledger where user_id = ${player.userId}`;
  expect(sum).toEqual({ coins: 938, xp: 200 });
  expect((await profileOf(player.userId))?.coins).toBe(938);
});
