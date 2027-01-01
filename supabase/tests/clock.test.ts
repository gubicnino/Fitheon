import { expect, test } from 'vitest';
import { pickNow } from '../functions/_shared/clock';

// Review focus 6: the hosted project ignores the client's clock unless FITHEON_DEV_CLOCK=1.

const SERVER = new Date('2026-12-12T10:00:00Z');
const DEV = '2026-11-09T08:00:00Z';

test('the developer clock is ignored unless the environment allows it', () => {
  expect(pickNow(SERVER, DEV, undefined)).toBe(SERVER.toISOString());
  expect(pickNow(SERVER, DEV, '0')).toBe(SERVER.toISOString());
  expect(pickNow(SERVER, DEV, 'true')).toBe(SERVER.toISOString());
});

test('with the flag on, a valid devNow is used', () => {
  expect(pickNow(SERVER, DEV, '1')).toBe('2026-11-09T08:00:00.000Z');
  expect(pickNow(SERVER, '2026-11-09T09:00:00+01:00', '1')).toBe('2026-11-09T08:00:00.000Z');
});

test('with the flag on, a missing or malformed devNow falls back to the server', () => {
  expect(pickNow(SERVER, undefined, '1')).toBe(SERVER.toISOString());
  expect(pickNow(SERVER, 'tomorrow', '1')).toBe(SERVER.toISOString());
  expect(pickNow(SERVER, '2026-11-09', '1')).toBe(SERVER.toISOString());
  expect(pickNow(SERVER, '2026-13-45T99:00:00Z', '1')).toBe(SERVER.toISOString());
});

test('with the flag on, a devNow at the edge of time falls back to the server', () => {
  for (const devNow of ['0000-01-01T00:00:00Z', '1999-12-31T23:59:59Z', '2100-01-01T00:00:00Z']) {
    expect(pickNow(SERVER, devNow, '1')).toBe(SERVER.toISOString());
  }
});
