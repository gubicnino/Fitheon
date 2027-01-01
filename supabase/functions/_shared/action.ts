// One handler for every slot, style and gym action. A function only says how its request becomes an `Action`
// and which ledger kind a purchase is; whether the action is allowed and what it costs is
// `applyAction`'s call, never this file's.
import type { ActionResponse, LedgerKind } from '@fitheon/contract';
import { applyAction } from '@fitheon/game';
import type { Action, ActionError, GameState } from '@fitheon/game';
import type { ZodType } from 'zod';
import { userIdOf } from './auth.ts';
import { failure, handle, jsonBody, ok, refused } from './http.ts';
import { addLedger, saveGame, withPlayer } from './player.ts';
import { parseBody } from './validate.ts';

/** How an action that costs coins is written in the ledger. `state` is the game after the action. */
type Ledger<A extends Action> = {
  kind: Extract<LedgerKind, 'install' | 'upgrade' | 'style' | 'move_gym'>;
  ref: (action: A, state: GameState) => string;
};

/** `<gymId>/<slotId>`, for the actions that work on one slot. */
export function slotRef(action: Extract<Action, { slotId: string }>): string {
  return `${action.gymId}/${action.slotId}`;
}

type Outcome = { ok: true; data: ActionResponse } | { ok: false; error: ActionError };

/**
 * parse -> withPlayer -> applyAction. On success the game is stored and, when coins moved, a
 * ledger row is added. A refusal writes nothing and answers the typed error with HTTP 200
 * (decision D5). `ledger` is null for an action that is always free.
 */
export function actionHandler<T, A extends Action>(
  schema: ZodType<T>,
  toAction: (body: T) => A,
  ledger: Ledger<A> | null,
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
      await saveGame(tx, userId, player.game, result.state);
      if (ledger !== null && result.coinsDelta !== 0) {
        await addLedger(tx, userId, {
          kind: ledger.kind, coinsDelta: result.coinsDelta, xpDelta: 0, ref: ledger.ref(action, result.state),
        });
      }
      return { ok: true, data: { coinsDelta: result.coinsDelta } };
    });
    return outcome.ok ? ok(outcome.data) : refused(outcome.error);
  });
}
