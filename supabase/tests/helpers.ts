import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import type { Sql } from 'postgres';
import type { Envelope } from '@fitheon/contract';

// The backend tests run against the local stack (`npm run db:start`). They read its URL and keys
// from SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_DB_URL when all three are set (CI),
// otherwise from `supabase status`. ANON_KEY (the legacy anon JWT) is optional. Emails land in the
// stack's Mailpit (MAILPIT_URL).

type Local = { url: string; publishableKey: string; dbUrl: string; anonKey: string | undefined; mailpitUrl: string };

const DEFAULT_MAILPIT_URL = 'http://127.0.0.1:54324';

let local: Local | undefined;

function parseEnv(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Z_][A-Z0-9_]*)="?(.*?)"?$/.exec(line.trim());
    if (match) vars[match[1]!] = match[2]!;
  }
  return vars;
}

export function stack(): Local {
  if (local) return local;
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_DB_URL } = process.env;
  if (SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && SUPABASE_DB_URL) {
    local = {
      url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY, dbUrl: SUPABASE_DB_URL, anonKey: process.env.ANON_KEY,
      mailpitUrl: process.env.MAILPIT_URL ?? DEFAULT_MAILPIT_URL,
    };
    return local;
  }
  let out: string;
  try {
    out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    throw new Error('the local Supabase stack is not running: start it with `npm run db:start`');
  }
  const vars = parseEnv(out);
  const url = vars.API_URL, publishableKey = vars.PUBLISHABLE_KEY, dbUrl = vars.DB_URL;
  if (!url || !publishableKey || !dbUrl) throw new Error('`supabase status` did not print API_URL, PUBLISHABLE_KEY and DB_URL');
  local = { url, publishableKey, dbUrl, anonKey: vars.ANON_KEY, mailpitUrl: vars.MAILPIT_URL ?? DEFAULT_MAILPIT_URL };
  return local;
}

/** A client with the publishable key and no session, as the app has before signing in. */
export function anonymousClient(): SupabaseClient {
  const { url, publishableKey } = stack();
  return createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Player = {
  userId: string;
  client: SupabaseClient;
  /** The access token of the session the player was created with. */
  token: string;
  call<T>(fn: string, body: unknown): Promise<{ status: number; body: Envelope<T> }>;
};

function playerOf(client: SupabaseClient, userId: string, token: string): Player {
  const { url, publishableKey } = stack();
  return {
    userId,
    client,
    token,
    async call<T>(fn: string, body: unknown) {
      const res = await fetch(`${url}/functions/v1/${fn}`, {
        method: 'POST',
        headers: { apikey: publishableKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() as Envelope<T> };
    },
  };
}

/** Signs in a new anonymous player. No profile exists yet: the first function call creates it. */
export async function newPlayer(): Promise<Player> {
  const client = anonymousClient();
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user || !data.session) throw new Error(`anonymous sign-in failed: ${error?.message}`);
  return playerOf(client, data.user.id, data.session.access_token);
}

export type Email = { subject: string; html: string; code: string };

type MailpitSearch = { messages: { ID: string; Subject: string }[] };
type MailpitMessage = { Subject: string; Text: string; HTML: string };

/**
 * The newest email to `email` in Mailpit, polled for up to 10 s. Every email to that address is then
 * deleted, so the next call waits for a new one.
 */
export async function emailFor(email: string): Promise<Email> {
  const base = stack().mailpitUrl;
  const query = encodeURIComponent(`to:"${email.toLowerCase()}"`);
  const deadline = Date.now() + 10_000;
  for (;;) {
    const search = await (await fetch(`${base}/api/v1/search?query=${query}`)).json() as MailpitSearch;
    const newest = search.messages[0];
    if (newest) {
      const message = await (await fetch(`${base}/api/v1/message/${newest.ID}`)).json() as MailpitMessage;
      await fetch(`${base}/api/v1/search?query=${query}`, { method: 'DELETE' });
      const code = /\b(\d{6})\b/.exec(message.Text)?.[1];
      if (!code) throw new Error(`no 6-digit code in the email to ${email}: ${message.Text}`);
      return { subject: message.Subject, html: message.HTML, code };
    }
    if (Date.now() > deadline) throw new Error(`no email to ${email} within 10 s`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}

export async function codeFor(email: string): Promise<string> {
  return (await emailFor(email)).code;
}

/** A new anonymous player who then attaches `email` and confirms it with the code. */
export async function playerWithEmail(email: string): Promise<Player> {
  const player = await newPlayer();
  const { error: updateError } = await player.client.auth.updateUser({ email });
  if (updateError) throw new Error(`attaching ${email} failed: ${updateError.message}`);
  const { data, error } = await player.client.auth.verifyOtp({ email, token: await codeFor(email), type: 'email_change' });
  if (error || !data.session) throw new Error(`confirming ${email} failed: ${error?.message}`);
  return playerOf(player.client, player.userId, data.session.access_token);
}

/** Logs in to the account of a known `email` on a fresh client, as a second phone would. */
export async function loginWithEmail(email: string): Promise<Player> {
  const client = anonymousClient();
  const { error: otpError } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (otpError) throw new Error(`login code for ${email} failed: ${otpError.message}`);
  const { data, error } = await client.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' });
  if (error || !data.user || !data.session) throw new Error(`login for ${email} failed: ${error?.message}`);
  return playerOf(client, data.user.id, data.session.access_token);
}

/** A function call with only the publishable key and whatever else the test sends. */
export async function rawCall(fn: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const { url, publishableKey } = stack();
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: 'POST',
    ...init,
    headers: { apikey: publishableKey, ...(init.headers as Record<string, string> | undefined) },
  });
  const text = await res.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* not JSON: keep the text for the assertion message */ }
  return { status: res.status, body };
}

let adminSql: Sql | undefined;

/** A direct connection as `postgres`, which bypasses row-level security. For setup and assertions only. */
export function admin(): Sql {
  adminSql ??= postgres(stack().dbUrl, { max: 2, onnotice: () => {} });
  return adminSql;
}

export async function closeAdmin(): Promise<void> {
  await adminSql?.end();
  adminSql = undefined;
}

export async function seedProfile(userId: string, coins: number, xp: number): Promise<void> {
  await admin()`insert into public.profiles (id, coins, xp) values (${userId}, ${coins}, ${xp})`;
}
