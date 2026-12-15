import { getGym, GYMS } from '@fitheon/catalog';
import { expect, test } from 'vitest';

import { pinsFor } from '../src/gym/gymLayout';

// A 44-point touch target in percent of the narrowest picture: a 320-point phone less the margins.
const TARGET = (44 / 288) * 100;

test('every slot of every gym has a pin inside the picture', () => {
  for (const gym of GYMS) {
    const pins = pinsFor(gym);
    expect(Object.keys(pins).sort(), gym.id).toEqual(gym.slots.map(s => s.id).sort());
    for (const [slotId, { x, y }] of Object.entries(pins)) {
      for (const value of [x, y]) {
        expect(value, slotId).toBeGreaterThanOrEqual(8);
        expect(value, slotId).toBeLessThanOrEqual(92);
      }
    }
  }
});

test('no two pins of a gym overlap', () => {
  for (const gym of GYMS) {
    const pins = Object.entries(pinsFor(gym));
    pins.forEach(([a, p], i) => {
      for (const [b, q] of pins.slice(i + 1)) {
        expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)), `${a} and ${b}`).toBeGreaterThanOrEqual(TARGET);
      }
    });
  }
});

test('the Garage keeps its hand-placed pins', () => {
  expect(pinsFor(getGym('garage')!)['garage.1']).toEqual({ x: 30, y: 47 });
});

test('other gyms run in slot order, left to right and then down', () => {
  const pins = pinsFor(getGym('neighbourhood')!);
  const [one, two, four] = [pins['neighbourhood.1']!, pins['neighbourhood.2']!, pins['neighbourhood.4']!];
  expect(two.y).toBe(one.y);
  expect(two.x).toBeGreaterThan(one.x);
  expect(four.x).toBe(one.x);
  expect(four.y).toBeGreaterThan(one.y);
});
