// One handler for every slot action. A function only says how its request becomes an `Action`
// and which ledger kind a purchase is; whether the action is allowed and what it costs is
// `applyAction`'s call, never this file's.
import type { ActionResponse, LedgerKind } from '@fitheon/contract';
import { applyAction } from '@fitheon/game';
import type { Action, ActionError } from '@fitheon/game';
import type { ZodType } from 'zod';
import { userIdOf } from './auth.ts';
import { failure, handle, jsonBody, ok, refused } from './http.ts';
import { addLedger, saveGame, withPlayer } from './player.ts';
import { parseBody } from './validate.ts';

/** The actions that work on one slot, so the ledger can say which. */
type SlotAction = Extract<Action, { slotId: string }>;

type Outcome = { ok: true; data: ActionResponse } | { ok: false; error: ActionError };

/**
 * parse -> withPlayer -> applyAction. On success the game is stored and, when coins moved, a
 * ledger row is added (ref `<gymId>/<slotId>`). A refusal writes nothing and answers the
 * typed error with HTTP 200 (decision D5).
 */
export function actionHandler<T>(
  schema: ZodType<T>,
  toAction: (body: T) => SlotAction,
  ledgerKind: Extract<LedgerKind, 'install' | 'upgrade'> | null,
): (req: Request) => Promise<Response> {
  return handle(async req => {
    const userId = await userIdOf(req);
    if (!userId) return failure(401, 'unauthenticated');

    const body = await jsonBody(req);
    if (body === undefined) return failure(400, 'bad_request', 'body is not JSON');
    const parsed = parseBody(schema, body);
    if (!parsed.ok) return failure(400, 'bad_request', parsed.message);

    const action = toAction(parsed.value);
    const outcome = await withPlayer<Outcome>(userId, async (tx, player) => {
      const result = applyAction(player.game, action);
      if (!result.ok) return { ok: false, error: result.error };
      await saveGame(tx, userId, result.state);
      if (ledgerKind !== null && result.coinsDelta !== 0) {
        await addLedger(tx, userId, {
          kind: ledgerKind, coinsDelta: result.coinsDelta, xpDelta: 0, ref: `${action.gymId}/${action.slotId}`,
        });
      }
      return { ok: true, data: { coinsDelta: result.coinsDelta } };
    });
    return outcome.ok ? ok(outcome.data) : refused(outcome.error);
  });
}
