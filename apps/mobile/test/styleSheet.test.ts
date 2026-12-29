import { getGym } from '@fitheon/catalog';
import { expect, test } from 'vitest';

import { act, initialAppState } from './localGame';
import type { AppState } from '../src/state/appState';
import { styleFailureReason, styleSheetView } from '../src/state/styleSheet';

const RUBBER_MAT = 'garage.floor.rubber_mat';
const withCoins = (coins: number): AppState => {
  const app = initialAppState();
  return { ...app, game: { ...app.game, coins } };
};

test('a new player owns and uses the two default styles', () => {
  const view = styleSheetView(initialAppState());
  expect(view.gymName).toBe('Garage');
  expect(view.floor.map(s => s.name)).toEqual(['Concrete', 'Rubber mat', 'Plywood']);
  expect(view.wall.map(s => s.name)).toEqual(['Bare block', 'Painted', 'Pegboard']);
  expect(view.floor[0]).toEqual({
    styleId: 'garage.floor.concrete', name: 'Concrete', price: 0, owned: true, active: true, blocked: null, reason: null,
  });
  expect(view.wall[0]).toMatchObject({ owned: true, active: true, blocked: null });
  expect([...view.floor, ...view.wall].filter(s => s.owned)).toHaveLength(2);
});

test('a style the player cannot pay for says how many coins are missing', () => {
  expect(styleSheetView(withCoins(0)).floor[1]).toMatchObject({
    owned: false, active: false, blocked: 'insufficient_coins', reason: 'Need 300 more coins',
  });
  expect(styleSheetView(withCoins(299)).floor[1]?.reason).toBe('Need 1 more coins');
  expect(styleSheetView(withCoins(300)).floor[1]).toMatchObject({ blocked: null, reason: null });
});

test('a bought style is owned and in use, and the default stays owned', () => {
  const { app } = act(withCoins(300), { type: 'buy_style', gymId: 'garage', styleId: RUBBER_MAT });
  const view = styleSheetView(app);
  expect(view.floor[0]).toMatchObject({ owned: true, active: false });
  expect(view.floor[1]).toMatchObject({ owned: true, active: true, blocked: null, reason: null });
  expect(view.wall[0]).toMatchObject({ active: true });
});

test('the sheet offers the styles of the gym that is open', () => {
  const app = initialAppState();
  const rich = { ...app, game: { ...app.game, coins: 5000, xp: 200 } };
  const moved = act(rich, { type: 'move_gym' }).app;
  const view = styleSheetView(moved);
  expect(view.gymName).toBe('Neighbourhood gym');
  expect([...view.floor, ...view.wall].map(s => s.styleId)).toEqual(getGym('neighbourhood')?.styles.map(s => s.id));
});

test('a refusal is worded for a style, not for a slot', () => {
  const app = withCoins(100);
  expect(styleFailureReason(app, RUBBER_MAT, 'insufficient_coins')).toBe('Need 200 more coins');
  expect(styleFailureReason(app, RUBBER_MAT, 'already_owned')).toBe('You already own this style');
  expect(styleFailureReason(app, RUBBER_MAT, 'not_owned')).toBe('You do not own this style yet');
  expect(styleFailureReason(app, RUBBER_MAT, 'unknown_style')).toBe('This style does not exist');
});
