import { expect, test } from 'vitest';

import { PROMPT_AFTER_MS, PROMPT_AGAIN_MS, shouldPromptLogin } from '../src/state/loginPrompt';

const STARTED = '2026-12-01T10:00:00.000Z';
const at = (ms: number) => new Date(Date.parse(STARTED) + ms).toISOString();
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const base = { isAnonymous: true, startedAt: STARTED, now: at(PROMPT_AFTER_MS), hiddenUntil: null, summaryOpen: false };

test('the waits are three and seven days', () => {
  expect(PROMPT_AFTER_MS).toBe(3 * DAY);
  expect(PROMPT_AGAIN_MS).toBe(7 * DAY);
});

test('one minute before three days it does not show', () => {
  expect(shouldPromptLogin({ ...base, now: at(PROMPT_AFTER_MS - MINUTE) })).toBe(false);
});

test('at exactly three days it shows', () => {
  expect(shouldPromptLogin(base)).toBe(true);
});

test('hidden until tomorrow it does not show', () => {
  expect(shouldPromptLogin({ ...base, hiddenUntil: at(PROMPT_AFTER_MS + DAY) })).toBe(false);
});

test('hidden until yesterday it shows', () => {
  expect(shouldPromptLogin({ ...base, hiddenUntil: at(PROMPT_AFTER_MS - DAY) })).toBe(true);
});

test('a player with an account never sees it', () => {
  expect(shouldPromptLogin({ ...base, isAnonymous: false, now: at(30 * DAY) })).toBe(false);
});

test('it never shows on top of the reward summary', () => {
  expect(shouldPromptLogin({ ...base, summaryOpen: true })).toBe(false);
});

test('a date that cannot be read hides it rather than showing it at the wrong time', () => {
  expect(shouldPromptLogin({ ...base, startedAt: 'not a date' })).toBe(false);
  expect(shouldPromptLogin({ ...base, hiddenUntil: 'not a date' })).toBe(false);
});
