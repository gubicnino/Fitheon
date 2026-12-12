import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse, Envelope, InstallRequest, SwapRequest, SyncSummary, UpgradeRequest } from '@fitheon/contract';
import { totalXpForLevel } from '@fitheon/engine';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// install-machine, upgrade-machine and swap-machine against the local stack. Players that need
// coins get the November week first (1438 coins, level 5). Prices come from the catalog:
// a tier-1 machine of size 1 costs 100, of size 0.5 (adjustable bench) 50, and tier 2 costs 300.

afterAll(closeAdmin);

type Reply = { status: number; body: Envelope<ActionResponse> };

const install = (p: Player, body: InstallRequest): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.install, body);
const upgrade = (p: Player, body: UpgradeRequest): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.upgrade, body);
const swap = (p: Player, body: SwapRequest): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.swap, body);

function coinsDelta(reply: Reply): number {
  expect(reply.status).toBe(200);
  if (!reply.body.ok) throw new Error(`expected ok, got ${reply.body.error}: ${reply.body.message ?? ''}`);
  return reply.body.data.coinsDelta;
}

async function novemberPlayer(): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, {
    workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW,
  });
  if (!res.body.ok) throw new Error(`November sync failed: ${res.body.error}`);
  return player;
}

/** A started player whose coins and level are set directly, for the cases November cannot reach. */
async function playerWith(coins: number, level: number): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  await admin()`update public.profiles set coins = ${coins}, xp = ${totalXpForLevel(level)}, level = ${level}
    where id = ${player.userId}`;
  return player;
}

async function coinsOf(userId: string): Promise<number> {
  const [row] = await admin()<{ coins: number }[]>`select coins from public.profiles where id = ${userId}`;
  return row?.coins ?? -1;
}

async function machinesIn(userId: string, gymId: string, slotId: string) {
  return admin()<{ machine_id: string; quality: number; installed: boolean }[]>`
    select machine_id, quality, installed from public.user_machines
    where user_id = ${userId} and gym_id = ${gymId} and slot_id = ${slotId} order by machine_id`;
}

async function ledgerOf(userId: string, kind: string) {
  return admin()<{ coins_delta: number; ref: string }[]>`
    select coins_delta, ref from public.ledger where user_id = ${userId} and kind = ${kind} order by id`;
}

test('buying a machine installs it and takes the coins', async () => {
  const player = await novemberPlayer();
  const delta = coinsDelta(await install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'exercise_bike' }));
  expect(delta).toBe(-100);
  expect(await coinsOf(player.userId)).toBe(1338);
  expect(await machinesIn(player.userId, 'garage', 'garage.2'))
    .toEqual([{ machine_id: 'exercise_bike', quality: 1, installed: true }]);
  expect(await ledgerOf(player.userId, 'install')).toEqual([{ coins_delta: -100, ref: 'garage/garage.2' }]);
});

test('buying without enough coins returns the typed error', async () => {
  const player = await newPlayer();
  const reply = await install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'bench_press' });
  expect(reply).toEqual({ status: 200, body: { ok: false, error: 'insufficient_coins' } });
  expect(await machinesIn(player.userId, 'garage', 'garage.2')).toEqual([]);
  expect(await ledgerOf(player.userId, 'install')).toEqual([]);
});

test('a locked machine returns line_locked', async () => {
  const player = await newPlayer();
  const reply = await install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'squat_rack' });
  expect(reply).toEqual({ status: 200, body: { ok: false, error: 'line_locked' } });
});

test('an unknown slot or line, or a locked gym, returns the typed error', async () => {
  const player = await newPlayer();
  expect((await install(player, { gymId: 'garage', slotId: 'garage.99', lineId: 'bench_press' })).body)
    .toEqual({ ok: false, error: 'unknown_slot' });
  expect((await install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'rocket' })).body)
    .toEqual({ ok: false, error: 'unknown_line' });
  expect((await install(player, { gymId: 'elite', slotId: 'elite.1', lineId: 'bench_press' })).body)
    .toEqual({ ok: false, error: 'gym_locked' });
});

test('upgrading past the gym cap returns quality_locked', async () => {
  const player = await novemberPlayer();
  const reply = await upgrade(player, { gymId: 'garage', slotId: 'garage.1' });
  expect(reply).toEqual({ status: 200, body: { ok: false, error: 'quality_locked' } });
  expect(await coinsOf(player.userId)).toBe(1438);
});

test('upgrading an empty slot returns slot_empty', async () => {
  const player = await novemberPlayer();
  const reply = await upgrade(player, { gymId: 'garage', slotId: 'garage.2' });
  expect(reply.body).toEqual({ ok: false, error: 'slot_empty' });
});

test('upgrading raises the quality and takes the coins', async () => {
  // The Garage caps quality at Basic, so this player is given the Neighbourhood gym and level 7.
  const player = await playerWith(1000, 7);
  await admin()`insert into public.user_gyms (user_id, gym_id, floor_style, wall_style)
    values (${player.userId}, 'neighbourhood', 'neighbourhood.floor.rubber', 'neighbourhood.wall.white')`;
  expect(coinsDelta(await install(player, { gymId: 'neighbourhood', slotId: 'neighbourhood.1', lineId: 'bench_press' })))
    .toBe(-100);
  expect(coinsDelta(await upgrade(player, { gymId: 'neighbourhood', slotId: 'neighbourhood.1' }))).toBe(-300);
  expect(await coinsOf(player.userId)).toBe(600);
  expect(await machinesIn(player.userId, 'neighbourhood', 'neighbourhood.1'))
    .toEqual([{ machine_id: 'bench_press', quality: 2, installed: true }]);
  expect(await ledgerOf(player.userId, 'upgrade')).toEqual([{ coins_delta: -300, ref: 'neighbourhood/neighbourhood.1' }]);
  // Neighbourhood caps quality at Standard.
  expect((await upgrade(player, { gymId: 'neighbourhood', slotId: 'neighbourhood.1' })).body)
    .toEqual({ ok: false, error: 'quality_locked' });
});

test('replacing a machine stores the old one, and swapping back is free', async () => {
  const player = await novemberPlayer();
  expect(coinsDelta(await install(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'adjustable_bench' }))).toBe(-50);
  expect(await machinesIn(player.userId, 'garage', 'garage.1')).toEqual([
    { machine_id: 'adjustable_bench', quality: 1, installed: true },
    { machine_id: 'dumbbell_rack', quality: 1, installed: false },
  ]);

  expect(coinsDelta(await swap(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'dumbbell_rack' }))).toBe(0);
  expect(await machinesIn(player.userId, 'garage', 'garage.1')).toEqual([
    { machine_id: 'adjustable_bench', quality: 1, installed: false },
    { machine_id: 'dumbbell_rack', quality: 1, installed: true },
  ]);
  expect(await coinsOf(player.userId)).toBe(1388);
  expect(await ledgerOf(player.userId, 'install')).toHaveLength(1);
});

test('swapping to a machine that is not stored returns not_owned', async () => {
  const player = await newPlayer();
  const reply = await swap(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'bench_press' });
  expect(reply).toEqual({ status: 200, body: { ok: false, error: 'not_owned' } });
  // The installed machine is not stored, so swapping to it is refused too.
  expect((await swap(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'dumbbell_rack' })).body)
    .toEqual({ ok: false, error: 'not_owned' });
});

test('parallel purchases never overspend', async () => {
  const player = await playerWith(100, 5);
  const replies = await Promise.all([
    install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'adjustable_bench' }),
    install(player, { gymId: 'garage', slotId: 'garage.3', lineId: 'bench_press' }),
    install(player, { gymId: 'garage', slotId: 'garage.4', lineId: 'exercise_bike' }),
  ]);
  let spent = 0;
  for (const reply of replies) {
    expect(reply.status).toBe(200);
    if (reply.body.ok) spent -= reply.body.data.coinsDelta;
    else expect(reply.body.error).toBe('insufficient_coins');
  }
  expect(replies.some(r => r.body.ok)).toBe(true);
  const coins = await coinsOf(player.userId);
  expect(spent).toBeLessThanOrEqual(100);
  expect(coins).toBeGreaterThanOrEqual(0);
  expect(coins + spent).toBe(100);
  const [bought] = await admin()<{ n: number }[]>`select count(*)::int as n from public.user_machines
    where user_id = ${player.userId} and slot_id <> 'garage.1'`;
  expect(bought?.n).toBe(replies.filter(r => r.body.ok).length);
});

test('the same purchase sent twice succeeds once', async () => {
  const player = await novemberPlayer();
  const request: InstallRequest = { gymId: 'garage', slotId: 'garage.2', lineId: 'exercise_bike' };
  const replies = await Promise.all([install(player, request), install(player, request)]);
  const bodies = replies.map(r => r.body);
  expect(bodies).toContainEqual({ ok: true, data: { coinsDelta: -100 } });
  expect(bodies).toContainEqual({ ok: false, error: 'already_owned' });
  expect(await coinsOf(player.userId)).toBe(1338);
  expect(await ledgerOf(player.userId, 'install')).toHaveLength(1);
});

test('a bad request is refused and writes nothing', async () => {
  const player = await novemberPlayer();
  const bad: [string, unknown][] = [
    [FUNCTIONS.install, { gymId: 'garage', lineId: 'exercise_bike' }],
    [FUNCTIONS.install, { gymId: 'moon', slotId: 'moon.1', lineId: 'exercise_bike' }],
    [FUNCTIONS.install, { gymId: 'garage', slotId: 2, lineId: 'exercise_bike' }],
    [FUNCTIONS.install, ['garage', 'garage.2', 'exercise_bike']],
    [FUNCTIONS.upgrade, {}],
    [FUNCTIONS.swap, { gymId: 'garage', slotId: 'garage.1' }],
  ];
  for (const [fn, body] of bad) {
    const reply = await player.call<ActionResponse>(fn, body);
    expect(reply.status, JSON.stringify(body)).toBe(400);
    expect(reply.body).toMatchObject({ ok: false, error: 'bad_request' });
  }
  expect(await coinsOf(player.userId)).toBe(1438);
  expect(await ledgerOf(player.userId, 'install')).toEqual([]);
});

test('a user id in the body is ignored', async () => {
  const player = await novemberPlayer();
  const other = await novemberPlayer();
  coinsDelta(await player.call<ActionResponse>(FUNCTIONS.install,
    { gymId: 'garage', slotId: 'garage.2', lineId: 'exercise_bike', userId: other.userId }));
  expect(await coinsOf(player.userId)).toBe(1338);
  expect(await coinsOf(other.userId)).toBe(1438);
});

test('the ledger still adds up after purchases', async () => {
  const player = await novemberPlayer();
  coinsDelta(await install(player, { gymId: 'garage', slotId: 'garage.2', lineId: 'exercise_bike' }));
  coinsDelta(await install(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'adjustable_bench' }));
  coinsDelta(await swap(player, { gymId: 'garage', slotId: 'garage.1', lineId: 'dumbbell_rack' }));
  coinsDelta(await install(player, { gymId: 'garage', slotId: 'garage.3', lineId: 'squat_rack' }));
  const [sum] = await admin()<{ coins: number; xp: number }[]>`
    select coalesce(sum(coins_delta), 0)::int as coins, coalesce(sum(xp_delta), 0)::int as xp
    from public.ledger where user_id = ${player.userId}`;
  const [profile] = await admin()<{ coins: number; xp: number }[]>`
    select coins, xp from public.profiles where id = ${player.userId}`;
  expect(sum).toEqual(profile);
  expect(profile?.coins).toBe(1438 - 100 - 50 - 100);
});
