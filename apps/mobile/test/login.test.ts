import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { expect, test } from 'vitest';

import { confirmCode, loginErrorMessage, normalizeEmail, requestCode } from '../src/server/login';
import type { LoginAuth, LoginError } from '../src/server/login';

type Call = { method: string; args: unknown };

type FakeOptions = {
  updateError?: Error;
  otpError?: Error;
  verifyError?: Error;
};

/** A LoginAuth that answers with the given errors (or success) and records each call. */
function fakeLoginAuth(options: FakeOptions = {}): LoginAuth & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async updateUser(attributes) {
      calls.push({ method: 'updateUser', args: attributes });
      return { error: options.updateError ?? null };
    },
    async signInWithOtp(credentials) {
      calls.push({ method: 'signInWithOtp', args: credentials });
      return { error: options.otpError ?? null };
    },
    async verifyOtp(params) {
      calls.push({ method: 'verifyOtp', args: params });
      return { error: options.verifyError ?? null };
    },
  };
}

const emailExists = () => new AuthApiError('A user with this email address has already been registered', 422, 'email_exists');

test('a new email is attached to the current player', async () => {
  const phone = fakeLoginAuth();
  const account = fakeLoginAuth();

  expect(await requestCode(phone, account, 'player@example.com')).toEqual({ ok: true, kind: 'new_email' });

  expect(phone.calls).toEqual([{ method: 'updateUser', args: { email: 'player@example.com' } }]);
  expect(account.calls).toEqual([]);
});

test('a known email gets a login code on the account client', async () => {
  const phone = fakeLoginAuth({ updateError: emailExists() });
  const account = fakeLoginAuth();

  expect(await requestCode(phone, account, 'player@example.com')).toEqual({ ok: true, kind: 'known_email' });

  expect(account.calls).toEqual([
    { method: 'signInWithOtp', args: { email: 'player@example.com', options: { shouldCreateUser: false } } },
  ]);
});

test('" Player@Example.com " is sent as player@example.com', async () => {
  const phone = fakeLoginAuth();

  await requestCode(phone, fakeLoginAuth(), ' Player@Example.com ');

  expect(phone.calls).toEqual([{ method: 'updateUser', args: { email: 'player@example.com' } }]);
  expect(normalizeEmail(' Player@Example.com ')).toBe('player@example.com');
});

test('text that is not an email is refused without a call', async () => {
  for (const input of ['', '   ', 'player', 'player@', '@example.com', 'player@example', 'pla yer@example.com', 'a@b@example.com']) {
    const phone = fakeLoginAuth();
    expect(normalizeEmail(input), input).toBeNull();
    expect(await requestCode(phone, fakeLoginAuth(), input), input).toEqual({ ok: false, error: 'invalid_email' });
    expect(phone.calls, input).toEqual([]);
  }
});

test('each kind verifies with its own type', async () => {
  const phone = fakeLoginAuth();
  const account = fakeLoginAuth();

  expect(await confirmCode(phone, 'new_email', 'player@example.com', '482913')).toEqual({ ok: true });
  expect(await confirmCode(account, 'known_email', 'player@example.com', ' 482 913 ')).toEqual({ ok: true });

  expect(phone.calls).toEqual([
    { method: 'verifyOtp', args: { email: 'player@example.com', token: '482913', type: 'email_change' } },
  ]);
  expect(account.calls).toEqual([
    { method: 'verifyOtp', args: { email: 'player@example.com', token: '482913', type: 'email' } },
  ]);
});

test('a code that is not six digits is refused without a call', async () => {
  for (const code of ['', '12345', '1234567', 'abcdef']) {
    const auth = fakeLoginAuth();
    expect(await confirmCode(auth, 'new_email', 'player@example.com', code), code).toEqual({ ok: false, error: 'wrong_code' });
    expect(auth.calls, code).toEqual([]);
  }
});

test('a wrong or expired code, a rate limit and a lost connection give their own error', async () => {
  const cases: [Error, LoginError][] = [
    [new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'), 'wrong_code'],
    [new AuthApiError('Email rate limit exceeded', 429, 'over_email_send_rate_limit'), 'too_many'],
    [new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit'), 'too_many'],
    [new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    [new AuthApiError('Something else', 500, 'unexpected_failure'), 'auth'],
  ];
  for (const [error, expected] of cases) {
    const verify = await confirmCode(fakeLoginAuth({ verifyError: error }), 'new_email', 'player@example.com', '482913');
    expect(verify, error.message).toEqual({ ok: false, error: expected });
    const request = await requestCode(fakeLoginAuth({ updateError: error }), fakeLoginAuth(), 'player@example.com');
    expect(request, error.message).toEqual({ ok: false, error: expected });
    const login = await requestCode(fakeLoginAuth({ updateError: emailExists() }), fakeLoginAuth({ otpError: error }), 'player@example.com');
    expect(login, error.message).toEqual({ ok: false, error: expected });
  }
});

test('an address the server calls invalid is an invalid email', async () => {
  const invalid = new AuthApiError('Unable to validate email address: invalid format', 400, 'email_address_invalid');

  expect(await requestCode(fakeLoginAuth({ updateError: invalid }), fakeLoginAuth(), 'player@example.com'))
    .toEqual({ ok: false, error: 'invalid_email' });
});

test('a thrown call is an error, never a crash', async () => {
  const phone = fakeLoginAuth();
  phone.updateUser = async () => { throw new TypeError('boom'); };

  expect(await requestCode(phone, fakeLoginAuth(), 'player@example.com')).toEqual({ ok: false, error: 'auth' });
});

test('every error has a sentence', () => {
  for (const error of ['invalid_email', 'wrong_code', 'too_many', 'network', 'auth'] as const) {
    expect(loginErrorMessage(error)).toMatch(/\w/);
  }
  expect(loginErrorMessage('too_many')).toBe('Wait a moment before asking for another code.');
});
