import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse, Envelope, SyncSummary } from '@fitheon/contract';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// buy-style and set-style against the local stack, in the Garage: Rubber mat costs 300, Pegboard 400.

afterAll(closeAdmin);

type Reply = { status: number; body: Envelope<ActionResponse> };

const CONCRETE = 'garage.floor.concrete';
const RUBBER_MAT = 'garage.floor.rubber_mat';
const BARE_BLOCK = 'garage.wall.bare_block';
const PEGBOARD = 'garage.wall.pegboard';

const buy = (p: Player, styleId: unknown, gymId: unknown = 'garage'): Promise<Reply> =>
  p.call<ActionResponse>(FUNCTIONS.buyStyle, { gymId, styleId });
const set = (p: Player, styleId: unknown, gymId: unknown = 'garage'): Promise<Reply> =>
  p.call<ActionResponse>(FUNCTIONS.setStyle, { gymId, styleId });

/** A started player (profile and starter rows exist) with this many coins. */
async function playerWith(coins: number): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: 'Europe/Ljubljana' });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  await admin()`update public.profiles set coins = ${coins} where id = ${player.userId}`;
  return player;
}

/** Everything a style can change. */
async function styleStateOf(userId: string) {
  const sql = admin();
  const [profile] = await sql<{ coins: number }[]>`select coins from public.profiles where id = ${userId}`;
  const [gym] = await sql<{ floor_style: string; wall_style: string }[]>`
    select floor_style, wall_style from public.user_gyms where user_id = ${userId} and gym_id = 'garage'`;
  const owned = await sql<{ style_id: string }[]>`
    select style_id from public.user_styles where user_id = ${userId} order by style_id`;
  const ledger = await sql<{ coins_delta: number; xp_delta: number; ref: string }[]>`
    select coins_delta, xp_delta, ref from public.ledger where user_id = ${userId} and kind = 'style' order by id`;
  return {
    coins: profile?.coins, floor: gym?.floor_style, wall: gym?.wall_style,
    owned: owned.map(s => s.style_id), ledger: [...ledger],
  };
}

const refusal = (error: string) => ({ status: 200, body: { ok: false, error } });
const success = (coinsDelta: number) => ({ status: 200, body: { ok: true, data: { coinsDelta } } });
const untouched = (coins: number) => ({ coins, floor: CONCRETE, wall: BARE_BLOCK, owned: [], ledger: [] });

test('buying a style applies it and takes the coins', async () => {
  const player = await playerWith(1000);
  expect(await buy(player, RUBBER_MAT)).toEqual(success(-300));
  expect(await styleStateOf(player.userId)).toEqual({
    coins: 700, floor: RUBBER_MAT, wall: BARE_BLOCK, owned: [RUBBER_MAT],
    ledger: [{ coins_delta: -300, xp_delta: 0, ref: RUBBER_MAT }],
  });

  expect(await buy(player, PEGBOARD)).toEqual(success(-400));
  expect(await styleStateOf(player.userId)).toMatchObject({
    coins: 300, floor: RUBBER_MAT, wall: PEGBOARD, owned: [RUBBER_MAT, PEGBOARD],
  });
});

test('an owned style switches freely, and stays owned', async () => {
  const player = await playerWith(300);
  await buy(player, RUBBER_MAT);
  const bought = await styleStateOf(player.userId);

  expect(await set(player, CONCRETE)).toEqual(success(0));
  expect(await styleStateOf(player.userId)).toEqual({ ...bought, floor: CONCRETE });
  expect(await set(player, RUBBER_MAT)).toEqual(success(0));
  expect(await styleStateOf(player.userId)).toEqual(bought);
});

test('a style that is not owned cannot be set', async () => {
  const player = await playerWith(1000);
  expect(await set(player, PEGBOARD)).toEqual(refusal('not_owned'));
  expect(await styleStateOf(player.userId)).toEqual(untouched(1000));
});

test('without the coins the purchase is refused', async () => {
  const player = await playerWith(299);
  expect(await buy(player, RUBBER_MAT)).toEqual(refusal('insufficient_coins'));
  expect(await styleStateOf(player.userId)).toEqual(untouched(299));
});

test('a style is paid for once, also when two purchases arrive together', async () => {
  const player = await playerWith(1000);
  const replies = await Promise.all([buy(player, RUBBER_MAT), buy(player, RUBBER_MAT)]);
  expect(replies.filter(r => r.body.ok)).toEqual([success(-300)]);
  expect(replies.filter(r => !r.body.ok)).toEqual([refusal('already_owned')]);
  expect(await styleStateOf(player.userId)).toMatchObject({ coins: 700, owned: [RUBBER_MAT] });
});

test('a default style cannot be bought', async () => {
  const player = await playerWith(1000);
  expect(await buy(player, CONCRETE)).toEqual(refusal('already_owned'));
  expect(await styleStateOf(player.userId)).toEqual(untouched(1000));
});

test('a style of another gym is unknown here, and a locked gym has none to buy', async () => {
  const player = await playerWith(1000);
  expect(await buy(player, 'neighbourhood.floor.wood')).toEqual(refusal('unknown_style'));
  expect(await set(player, 'neighbourhood.floor.rubber')).toEqual(refusal('unknown_style'));
  expect(await buy(player, 'neighbourhood.floor.wood', 'neighbourhood')).toEqual(refusal('gym_locked'));
  expect(await styleStateOf(player.userId)).toEqual(untouched(1000));
});

test('a body without a style, or with an unknown gym, is a bad request', async () => {
  const player = await playerWith(1000);
  for (const call of [buy, set]) {
    expect(await call(player, undefined)).toMatchObject({ status: 400, body: { ok: false, error: 'bad_request' } });
    expect(await call(player, RUBBER_MAT, 'moon')).toMatchObject({ status: 400, body: { ok: false, error: 'bad_request' } });
  }
});
