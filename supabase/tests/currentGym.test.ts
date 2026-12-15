import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse, Envelope, SyncSummary } from '@fitheon/contract';
import { levelForXp } from '@fitheon/engine';
import { admin, closeAdmin, newPlayer } from './helpers';
import type { Player } from './helpers';

// set-current-gym against the local stack: which unlocked gym is open. It is free.

afterAll(closeAdmin);

type Reply = { status: number; body: Envelope<ActionResponse> };

const open = (p: Player, gymId: unknown): Promise<Reply> => p.call<ActionResponse>(FUNCTIONS.setCurrentGym, { gymId });

/** A started player in the Garage, with enough coins and XP for one move. */
async function startedPlayer(): Promise<Player> {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: 'Europe/Ljubljana' });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  await admin()`update public.profiles set coins = 600, xp = 200, level = ${levelForXp(200)} where id = ${player.userId}`;
  return player;
}

/** The same player after the move: the Neighbourhood gym is open and 100 coins are left. */
async function movedPlayer(): Promise<Player> {
  const player = await startedPlayer();
  const res = await player.call<ActionResponse>(FUNCTIONS.moveGym, {});
  if (!res.body.ok) throw new Error(`the move failed: ${res.body.error}`);
  return player;
}

/** Everything the player owns, apart from which gym is open. */
async function belongingsOf(userId: string) {
  const sql = admin();
  return {
    profile: await sql`select coins, xp, level from public.profiles where id = ${userId}`,
    gyms: await sql`select * from public.user_gyms where user_id = ${userId} order by gym_id`,
    machines: await sql`select * from public.user_machines where user_id = ${userId} order by id`,
    ledger: await sql`select * from public.ledger where user_id = ${userId} order by id`,
  };
}

async function currentGymOf(userId: string): Promise<string | undefined> {
  const [row] = await admin()<{ current_gym: string }[]>`select current_gym from public.profiles where id = ${userId}`;
  return row?.current_gym;
}

test('switching to an owned gym changes the current gym only', async () => {
  const player = await movedPlayer();
  const before = await belongingsOf(player.userId);
  expect(await currentGymOf(player.userId)).toBe('neighbourhood');

  expect(await open(player, 'garage')).toEqual({ status: 200, body: { ok: true, data: { coinsDelta: 0 } } });
  expect(await currentGymOf(player.userId)).toBe('garage');
  expect(await belongingsOf(player.userId)).toEqual(before);

  expect((await open(player, 'neighbourhood')).body).toEqual({ ok: true, data: { coinsDelta: 0 } });
  expect(await currentGymOf(player.userId)).toBe('neighbourhood');
  expect(await belongingsOf(player.userId)).toEqual(before);
});

test('switching to a locked gym is refused', async () => {
  const player = await startedPlayer();
  for (const gymId of ['neighbourhood', 'elite']) {
    expect(await open(player, gymId)).toEqual({ status: 200, body: { ok: false, error: 'gym_locked' } });
  }
  expect(await currentGymOf(player.userId)).toBe('garage');
});

test('an unknown gym id is a bad request', async () => {
  const player = await startedPlayer();
  for (const gymId of ['moon', 'constructor', undefined, 1]) {
    const reply = await open(player, gymId);
    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ ok: false, error: 'bad_request' });
  }
  expect(await currentGymOf(player.userId)).toBe('garage');
});
