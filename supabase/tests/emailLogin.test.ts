import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { anonymousClient, codeFor, emailFor, loginWithEmail, newPlayer, playerWithEmail } from './helpers';

// How Supabase Auth behaves for email login, against the local stack. The design rests on these:
// attaching an email keeps the player id, and an email in use is refused with `email_exists`.

const randomEmail = () => `p-${randomUUID()}@example.com`;

test('attaching an email keeps the player id and ends anonymity', async () => {
  const player = await newPlayer();
  const email = randomEmail();

  const { error: updateError } = await player.client.auth.updateUser({ email });
  expect(updateError).toBeNull();
  const { data, error } = await player.client.auth.verifyOtp({ email, token: await codeFor(email), type: 'email_change' });

  expect(error).toBeNull();
  expect(data.user?.id).toBe(player.userId);
  expect(data.user?.is_anonymous).toBe(false);
  expect(data.user?.email).toBe(email);
});

test('the email carries the code and no link', async () => {
  const player = await newPlayer();
  const email = randomEmail();
  await player.client.auth.updateUser({ email });

  const message = await emailFor(email);

  expect(message.subject).toBe('Your Fitheon code');
  expect(message.code).toMatch(/^\d{6}$/);
  expect(message.html).not.toMatch(/href=|https?:\/\//);
});

test('an email in use is refused with email_exists', async () => {
  const email = randomEmail();
  await playerWithEmail(email);
  const other = await newPlayer();

  const { error } = await other.client.auth.updateUser({ email });

  expect(error?.code).toBe('email_exists');
});

test('a known email logs in to the same player', async () => {
  const email = randomEmail();
  const saved = await playerWithEmail(email);

  const again = await loginWithEmail(email);

  expect(again.userId).toBe(saved.userId);
});

test('a known email with other capitals logs in to the same player', async () => {
  const email = randomEmail();
  const saved = await playerWithEmail(email);

  const again = await loginWithEmail(email.toUpperCase());

  expect(again.userId).toBe(saved.userId);
});

test('an unknown email gets no login code and no account', async () => {
  const client = anonymousClient();

  const { error } = await client.auth.signInWithOtp({ email: randomEmail(), options: { shouldCreateUser: false } });

  expect(error).not.toBeNull();
});

test('a wrong code is refused and the player stays anonymous', async () => {
  const player = await newPlayer();
  const email = randomEmail();
  await player.client.auth.updateUser({ email });
  const code = await codeFor(email);
  const wrong = code === '000000' ? '111111' : '000000';

  const { error } = await player.client.auth.verifyOtp({ email, token: wrong, type: 'email_change' });

  expect(error).not.toBeNull();
  const { data } = await player.client.auth.getUser();
  expect(data.user?.is_anonymous).toBe(true);
});
