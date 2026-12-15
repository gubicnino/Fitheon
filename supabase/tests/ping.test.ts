import { expect, test } from 'vitest';
import { anonymousClient } from './helpers';

// The keep-awake workflow calls `ping` by GET, with the publishable key and no session.
test('ping answers the database time without a session', async () => {
  const { data, error } = await anonymousClient().rpc('ping', {}, { get: true });
  expect(error).toBeNull();
  expect(Date.parse(String(data))).not.toBeNaN();
});
