// Who is calling. `verify_jwt` lets a request with only the publishable key through (see
// supabase/README.md), so every function verifies the user token itself.
import { createClient } from '@supabase/supabase-js';

function publishableKey(): string {
  const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (keys) {
    try {
      const value: unknown = JSON.parse(keys)?.default;
      if (typeof value === 'string') return value;
    } catch {
      console.warn('SUPABASE_PUBLISHABLE_KEYS is not JSON; using SUPABASE_ANON_KEY');
    }
  }
  return Deno.env.get('SUPABASE_ANON_KEY') ?? '';
}

const auth = createClient(Deno.env.get('SUPABASE_URL') ?? '', publishableKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth;

const BEARER = /^Bearer\s+(\S+)$/i;

/** The signed-in user's id from the request's bearer token, or null when there is no valid user session. */
export async function userIdOf(req: Request): Promise<string | null> {
  const token = BEARER.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!token) return null;
  return await userIdFromToken(token);
}

/** The user's id from a verified access token, or null when it is not a valid user session. */
export async function userIdFromToken(token: string): Promise<string | null> {
  const { data, error } = await auth.getClaims(token);
  if (error || !data) {
    console.warn('token rejected', error?.message);
    return null;
  }
  const { sub, role } = data.claims;
  // The legacy anon key is a valid JWT too, but its role is 'anon' and it has no user.
  if (role !== 'authenticated' || typeof sub !== 'string' || sub === '') return null;
  return sub;
}
