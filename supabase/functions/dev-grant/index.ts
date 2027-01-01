// POST /functions/v1/dev-grant: for testing. Tops the player up to a lot of coins and to the level
// at which everything in the catalog is unlocked (`DevGrantRequest`, an empty body). Answers
// `{ coinsDelta }`. It works only where the environment sets FITHEON_DEV_GRANT=1; it must never be
// set on the hosted project, where any player could call it.
import { GYMS, MACHINE_LINES, QUALITIES } from '@fitheon/catalog';
import type { ActionResponse } from '@fitheon/contract';
import { totalXpForLevel } from '@fitheon/engine';
import { addRewards } from '@fitheon/game';
import { userIdOf } from '../_shared/auth.ts';
import { failure, handle, ok } from '../_shared/http.ts';
import { addLedger, saveGame, withPlayer } from '../_shared/player.ts';
import { emptyRequestSchema, parseRequest } from '../_shared/validate.ts';

const COINS = 1_000_000;
const LEVEL = Math.max(
  ...GYMS.map(g => g.levelGate),
  ...MACHINE_LINES.map(l => l.unlockLevel),
  ...Object.values(QUALITIES).map(q => q.playerLevel),
);

Deno.serve(handle(async req => {
  const userId = await userIdOf(req);
  if (!userId) return failure(401, 'unauthenticated');
  if (Deno.env.get('FITHEON_DEV_GRANT') !== '1') return failure(400, 'bad_request', 'dev-grant is off');
  const parsed = await parseRequest(req, emptyRequestSchema);
  if (!parsed.ok) return failure(400, 'bad_request', parsed.message);

  return ok(await withPlayer<ActionResponse>(userId, async (tx, { game }) => {
    const coinsDelta = Math.max(0, COINS - game.coins);
    const xpDelta = Math.max(0, totalXpForLevel(LEVEL) - game.xp);
    if (coinsDelta > 0 || xpDelta > 0) {
      await saveGame(tx, userId, game, addRewards(game, coinsDelta, xpDelta));
      // A gift from outside the game, like the starter state, so it needs no ledger kind of its own.
      await addLedger(tx, userId, { kind: 'starter', coinsDelta, xpDelta, ref: 'dev_grant' });
    }
    return { coinsDelta };
  }));
}));
