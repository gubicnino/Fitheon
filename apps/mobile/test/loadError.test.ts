import { expect, test } from 'vitest';

import { LoadError, shouldRetry } from '../src/server/loadError';

test('a failure already explained to the player is not retried', () => {
  expect(shouldRetry(0, new LoadError('No connection. Check your network and try again.'))).toBe(false);
});

test('an unexpected failure is retried once', () => {
  expect(shouldRetry(0, new Error('boom'))).toBe(true);
  expect(shouldRetry(1, new Error('boom'))).toBe(false);
});
