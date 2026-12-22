// Logging in with an email and a 6-digit code, written against the few auth calls it needs so
// tests can pass a fake. A new email is attached to the phone's anonymous player, so the player id
// and the gym stay the same. A known email logs in on a second, temporary client (the account
// client), so the phone's own session is untouched until the player has chosen a gym.
import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

export type LoginError = 'invalid_email' | 'wrong_code' | 'too_many' | 'network' | 'auth';
/** 'new_email' was attached to the phone's player; 'known_email' logs in to an existing account. */
export type CodeKind = 'new_email' | 'known_email';

/** The part of `supabase.auth` a login needs. */
export type LoginAuth = {
  updateUser(attributes: { email: string }): Promise<{ error: Error | null }>;
  signInWithOtp(credentials: { email: string; options: { shouldCreateUser: boolean } }): Promise<{ error: Error | null }>;
  verifyOtp(params: { email: string; token: string; type: 'email_change' | 'email' }): Promise<{ error: Error | null }>;
};

const CODE_LENGTH = 6;

// One @, no spaces, a dot in the domain. The server checks the address properly.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The address trimmed and in lower case, or null when it is not an email address. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return EMAIL.test(email) ? email : null;
}

function codeOf(error: unknown): string | undefined {
  return isAuthApiError(error) ? error.code : undefined;
}

function loginError(error: unknown): LoginError {
  if (isAuthRetryableFetchError(error)) return 'network';
  switch (codeOf(error)) {
    case 'otp_expired':
      return 'wrong_code';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'too_many';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid_email';
    default:
      return 'auth';
  }
}

type Outcome<T> = ({ ok: true } & T) | { ok: false; error: LoginError };

/** Runs one auth call; a thrown error is turned into a LoginError like a returned one. */
async function attempt(run: () => Promise<{ error: Error | null }>): Promise<Error | null> {
  try {
    return (await run()).error;
  } catch (error) {
    console.warn('Fitheon: an auth call failed', error);
    return error instanceof Error ? error : new Error(String(error));
  }
}

/**
 * Sends a code to `email`. It is first attached to the phone's player; when another account
 * already has it, a login code is sent on the account client instead.
 */
export async function requestCode(
  phone: LoginAuth,
  account: LoginAuth,
  input: string,
): Promise<Outcome<{ kind: CodeKind }>> {
  const email = normalizeEmail(input);
  if (!email) return { ok: false, error: 'invalid_email' };

  const attached = await attempt(() => phone.updateUser({ email }));
  if (!attached) return { ok: true, kind: 'new_email' };
  if (codeOf(attached) !== 'email_exists') return { ok: false, error: loginError(attached) };

  const sent = await attempt(() => account.signInWithOtp({ email, options: { shouldCreateUser: false } }));
  if (sent) return { ok: false, error: loginError(sent) };
  return { ok: true, kind: 'known_email' };
}

/**
 * Confirms the code. A new email is confirmed on the phone's client and ends its anonymity; a known
 * email signs the account client in. Spaces in the code are ignored.
 */
export async function confirmCode(
  auth: LoginAuth,
  kind: CodeKind,
  input: string,
  code: string,
): Promise<Outcome<object>> {
  const email = normalizeEmail(input);
  if (!email) return { ok: false, error: 'invalid_email' };
  const token = code.replace(/\s/g, '');
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(token)) return { ok: false, error: 'wrong_code' };

  const type = kind === 'new_email' ? 'email_change' : 'email';
  const error = await attempt(() => auth.verifyOtp({ email, token, type }));
  if (error) return { ok: false, error: loginError(error) };
  return { ok: true };
}

const MESSAGES: Record<LoginError, string> = {
  invalid_email: 'Enter a valid email address.',
  wrong_code: 'That code is wrong or has expired. Check it, or send a new code.',
  too_many: 'Wait a moment before asking for another code.',
  network: 'No connection. Nothing was changed.',
  auth: 'Something went wrong. Try again.',
};

export function loginErrorMessage(error: LoginError): string {
  return MESSAGES[error];
}
