// POST /functions/v1/resolve-login: ends a login to an account that already exists, from a phone
// with an anonymous player (`ResolveLoginRequest`). The `Authorization` header carries the
// account's token, `phoneToken` the phone player's; both are verified, so nobody can move or delete
// a game they are not signed in to. Answers `{ changed }`.
//
// keep 'phone':   the account's game is replaced by the phone's, then the phone player is removed.
// keep 'account': the phone player and its game are removed.
//
// Everything runs in one transaction. A repeated call (its first answer lost on the way) finds the
// phone player gone and changes nothing, so it can never delete the game that was kept.
import type { ResolveLoginResponse } from '@fitheon/contract';
import { userIdFromToken, userIdOf } from '../_shared/auth.ts';
import { sql } from '../_shared/db.ts';
import { failure, handle, jsonBody, ok } from '../_shared/http.ts';
import { removePlayer, replaceGame } from '../_shared/login.ts';
import { parseBody, resolveLoginRequestSchema } from '../_shared/validate.ts';

type Outcome = { ok: true; changed: boolean } | { ok: false; message: string };

Deno.serve(handle(async req => {
  const accountId = await userIdOf(req);
  if (!accountId) return failure(401, 'unauthenticated');
  const parsed = parseBody(resolveLoginRequestSchema, await jsonBody(req));
  if (!parsed.ok) return failure(400, 'bad_request', parsed.message);
  const { phoneToken, keep } = parsed.value;
  const phoneId = await userIdFromToken(phoneToken);
  if (!phoneId) return failure(401, 'unauthenticated');
  if (phoneId === accountId) return failure(400, 'bad_request', 'the account and the phone are the same player');

  const outcome = await sql.begin(async (tx): Promise<Outcome> => {
    // Whether a player is anonymous is read here, not from the tokens: a token stays valid for up
    // to an hour after its player attached an email. Locked in id order, as everywhere both are locked.
    const users = await tx<{ id: string; is_anonymous: boolean }[]>`
      select id, is_anonymous from auth.users where id in (${accountId}, ${phoneId}) order by id for update`;
    const account = users.find(u => u.id === accountId);
    const phone = users.find(u => u.id === phoneId);
    if (!account || account.is_anonymous) return { ok: false, message: 'the account is not a saved account' };
    if (!phone) return { ok: true, changed: false };
    if (!phone.is_anonymous) return { ok: false, message: 'the phone player is a saved account' };

    // A game call of either player that is still running finishes first.
    const profiles = await tx<{ id: string }[]>`
      select id from public.profiles where id in (${accountId}, ${phoneId}) order by id for update`;
    const phoneHasGame = profiles.some(p => p.id === phoneId);
    if (keep === 'phone' && phoneHasGame) await replaceGame(tx, phoneId, accountId);
    await removePlayer(tx, phoneId);
    return { ok: true, changed: true };
  });

  if (!outcome.ok) return failure(400, 'bad_request', outcome.message);
  const data: ResolveLoginResponse = { changed: outcome.changed };
  return ok(data);
}));
