import { expect, test } from 'vitest';

import { isOffline, LoadError, shouldRetry } from '../src/server/loadError';

test('a failure already explained to the player is not retried', () => {
  expect(shouldRetry(0, new LoadError('No connection. Check your network and try again.'))).toBe(false);
});

test('an unexpected failure is retried once', () => {
  expect(shouldRetry(0, new Error('boom'))).toBe(true);
  expect(shouldRetry(1, new Error('boom'))).toBe(false);
});

test('only a read that got no answer counts as offline', () => {
  expect(isOffline(new LoadError('No connection.', true))).toBe(true);
  expect(isOffline(new LoadError('The server could not be reached.'))).toBe(false);
  expect(isOffline(new Error('boom'))).toBe(false);
  expect(isOffline(null)).toBe(false);
});
