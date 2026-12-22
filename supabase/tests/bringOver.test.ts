import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse, Envelope, InstallRequest, SyncSummary } from '@fitheon/contract';
import { levelForXp } from '@fitheon/engine';
import { NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// install-machine with `fromSlotId`: a bring-over from the previous gym, against the local stack.
// Each player has moved to the Neighbourhood gym and keeps the starter Dumbbell rack in garage.1.

afterAll(closeAdmin);

type Reply = { status: number; body: Envelope<ActionResponse> };

const install = (p: Player, body: unknown): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.install, body);

const bring = (p: Player, slotId: string, fromSlotId: string): Promise<Reply> => {
  const body: InstallRequest = { gymId: 'neighbourhood', slotId, fromSlotId };
  return install(p, body);
};

/** A player in the Neighbourhood gym (level 6, 500 coins spent on the move, 100 left). */
async function movedPlayer(): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  await admin()`update public.profiles set coins = 600, xp = 200, level = ${levelForXp(200)}
    where id = ${player.userId}`;
  const moved = await player.call<ActionResponse>(FUNCTIONS.moveGym, {});
  if (!moved.body.ok) throw new Error(`move failed: ${moved.body.error}`);
  return player;
}

async function machinesIn(userId: string, gymId: string) {
  return admin()<{ id: string; slot_id: string; machine_id: string; quality: number; installed: boolean; brought_from: string | null }[]>`
    select id, slot_id, machine_id, quality, installed, brought_from from public.user_machines
    where user_id = ${userId} and gym_id = ${gymId} order by slot_id, machine_id`;
}

async function coinsOf(userId: string): Promise<number> {
  const [row] = await admin()<{ coins: number }[]>`select coins from public.profiles where id = ${userId}`;
  return row?.coins ?? -1;
}

async function installLedgerOf(userId: string) {
  return admin()<{ coins_delta: number }[]>`
    select coins_delta from public.ledger where user_id = ${userId} and kind = 'install'`;
}

test('bringing a machine over is free and keeps its quality', async () => {
  const player = await movedPlayer();
  const [source] = await machinesIn(player.userId, 'garage');

  expect(await bring(player, 'neighbourhood.1', 'garage.1'))
    .toEqual({ status: 200, body: { ok: true, data: { coinsDelta: 0 } } });

  const copies = await machinesIn(player.userId, 'neighbourhood');
  expect(copies).toHaveLength(1);
  expect(copies[0]).toMatchObject({
    slot_id: 'neighbourhood.1', machine_id: 'dumbbell_rack', quality: 1, installed: true, brought_from: source?.id,
  });
  expect(await coinsOf(player.userId)).toBe(100);
  expect(await installLedgerOf(player.userId)).toEqual([]);
});

test('the previous gym is unchanged', async () => {
  const player = await movedPlayer();
  const before = await machinesIn(player.userId, 'garage');
  await bring(player, 'neighbourhood.1', 'garage.1');
  expect(await machinesIn(player.userId, 'garage')).toEqual(before);
});

test('the same machine cannot be brought twice', async () => {
  const player = await movedPlayer();
  await bring(player, 'neighbourhood.1', 'garage.1');
  const garage = await machinesIn(player.userId, 'garage');
  expect(await bring(player, 'neighbourhood.1', 'garage.1'))
    .toEqual({ status: 200, body: { ok: false, error: 'already_brought' } });
  expect(await machinesIn(player.userId, 'garage')).toEqual(garage);
});

test('a machine brought into one slot cannot be brought into another', async () => {
  const player = await movedPlayer();
  await bring(player, 'neighbourhood.1', 'garage.1');
  expect(await bring(player, 'neighbourhood.2', 'garage.1'))
    .toEqual({ status: 200, body: { ok: false, error: 'already_brought' } });
  expect(await machinesIn(player.userId, 'neighbourhood')).toHaveLength(1);
});

test('two bring-overs at once bring one copy', async () => {
  const player = await movedPlayer();
  const bodies = (await Promise.all([
    bring(player, 'neighbourhood.1', 'garage.1'),
    bring(player, 'neighbourhood.2', 'garage.1'),
  ])).map(r => r.body);
  expect(bodies).toContainEqual({ ok: true, data: { coinsDelta: 0 } });
  expect(bodies).toContainEqual({ ok: false, error: 'already_brought' });
  expect(await machinesIn(player.userId, 'neighbourhood')).toHaveLength(1);
});

test('any slot of the new gym takes it', async () => {
  const player = await movedPlayer();
  expect((await bring(player, 'neighbourhood.9', 'garage.1')).body).toEqual({ ok: true, data: { coinsDelta: 0 } });
  expect((await machinesIn(player.userId, 'neighbourhood'))[0]?.slot_id).toBe('neighbourhood.9');
});

test('an empty source slot has nothing to bring', async () => {
  const player = await movedPlayer();
  expect(await bring(player, 'neighbourhood.1', 'garage.5'))
    .toEqual({ status: 200, body: { ok: false, error: 'nothing_to_bring' } });
  expect(await machinesIn(player.userId, 'neighbourhood')).toEqual([]);
});

test('a body with both a line and a source slot is a bad request', async () => {
  const player = await movedPlayer();
  const reply = await install(player, {
    gymId: 'neighbourhood', slotId: 'neighbourhood.1', lineId: 'dumbbell_rack', fromSlotId: 'garage.1',
  });
  expect(reply.status).toBe(400);
  expect(reply.body).toMatchObject({ ok: false, error: 'bad_request' });
  expect(await machinesIn(player.userId, 'neighbourhood')).toEqual([]);
});

test('a body with neither a line nor a source slot is a bad request', async () => {
  const player = await movedPlayer();
  const reply = await install(player, { gymId: 'neighbourhood', slotId: 'neighbourhood.1' });
  expect(reply.status).toBe(400);
  expect(reply.body).toMatchObject({ ok: false, error: 'bad_request' });
});
