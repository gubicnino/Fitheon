// POST /functions/v1/delete-account: deletes the caller's account (`DeleteAccountRequest`, an empty
// body). Answers `{ deleted: true }`. The auth user is deleted with the admin API; the
// `on delete cascade` keys remove the profile and every row that belongs to it.
import { createClient } from '@supabase/supabase-js';
import type { DeleteAccountResponse } from '@fitheon/contract';
import { userIdOf } from '../_shared/auth.ts';
import { failure, handle, ok } from '../_shared/http.ts';
import { emptyRequestSchema, parseRequest } from '../_shared/validate.ts';

/** The secret key: the new `default` secret key where the project has one, else the legacy service_role key. */
function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const value: unknown = JSON.parse(keys)?.default;
      if (typeof value === 'string') return value;
    } catch {
      console.warn('SUPABASE_SECRET_KEYS is not JSON; using SUPABASE_SERVICE_ROLE_KEY');
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth.admin;

// Not run in `withPlayer`: Auth's cascade has to lock the profile row, which that transaction
// would hold while waiting for Auth. A game call already running finishes first; the delete waits
// for its lock. Calls after the delete are answered 401 (`UserGone`).
Deno.serve(handle(async req => {
  const userId = await userIdOf(req);
  if (!userId) return failure(401, 'unauthenticated');
  const parsed = await parseRequest(req, emptyRequestSchema);
  if (!parsed.ok) return failure(400, 'bad_request', parsed.message);

  const { error } = await admin.deleteUser(userId);
  if (error) {
    // Already deleted by an earlier call whose token is still valid.
    if (error.status === 404) return failure(401, 'unauthenticated');
    throw error;
  }
  const data: DeleteAccountResponse = { deleted: true };
  return ok(data);
}));
