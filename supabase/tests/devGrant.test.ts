import { afterAll, expect, test } from 'vitest';
import { GYMS } from '@fitheon/catalog';
import { FUNCTIONS } from '@fitheon/contract';
import type { ActionResponse } from '@fitheon/contract';
import { totalXpForLevel } from '@fitheon/engine';
import { admin, closeAdmin, newPlayer } from './helpers';

// dev-grant against the local stack, which serves the functions with FITHEON_DEV_GRANT=1
// (supabase/functions/.env.example).

afterAll(closeAdmin);

async function profileOf(userId: string) {
  const [row] = await admin()<{ coins: number; xp: number; level: number; current_gym: string }[]>`
    select coins, xp, level, current_gym from public.profiles where id = ${userId}`;
  return row;
}

// Level 32 unlocks the last thing in the catalog: the Elite quality.
test('a grant is enough to move all the way to the Elite club', async () => {
  const player = await newPlayer();
  const grant = await player.call<ActionResponse>(FUNCTIONS.devGrant, {});
  expect(grant).toEqual({ status: 200, body: { ok: true, data: { coinsDelta: 1_000_000 } } });
  expect(await profileOf(player.userId)).toEqual({
    coins: 1_000_000, xp: totalXpForLevel(32), level: 32, current_gym: 'garage',
  });

  for (const gym of GYMS.slice(1)) {
    const move = await player.call<ActionResponse>(FUNCTIONS.moveGym, {});
    expect(move.body, gym.id).toEqual({ ok: true, data: { coinsDelta: -gym.moveCost } });
  }
  expect((await profileOf(player.userId))?.current_gym).toBe('elite');
});

test('a second grant only tops the coins up again, and the ledger adds up', async () => {
  const player = await newPlayer();
  await player.call<ActionResponse>(FUNCTIONS.devGrant, {});
  await player.call<ActionResponse>(FUNCTIONS.moveGym, {});
  const again = await player.call<ActionResponse>(FUNCTIONS.devGrant, {});
  expect(again.body).toEqual({ ok: true, data: { coinsDelta: 500 } });

  const [sums] = await admin()<{ coins: number; xp: number }[]>`
    select sum(coins_delta)::int as coins, sum(xp_delta)::int as xp from public.ledger
    where user_id = ${player.userId}`;
  expect(sums).toEqual({ coins: 1_000_000, xp: totalXpForLevel(32) });
});
