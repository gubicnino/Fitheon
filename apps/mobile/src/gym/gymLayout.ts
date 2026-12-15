import type { Gym } from '@fitheon/catalog';

export type Pins = Record<string, { x: number; y: number }>;

/**
 * Where each Garage slot's pin sits on the gym picture, in percent of the
 * picture's width (x) and height (y). Positions from the design; they belong to
 * the placeholder picture and change with the real art in milestone 5.
 */
const GARAGE_PINS: Pins = {
  'garage.1': { x: 30, y: 47 },
  'garage.2': { x: 34, y: 67 },
  'garage.3': { x: 50, y: 53 },
  'garage.4': { x: 67, y: 43 },
  'garage.5': { x: 64, y: 69 },
};

/** Pins stay this far from the picture's edges, in percent. */
const EDGE = 8;

/** The middle of cell `index` when the space between the edges is split into `count` cells. */
function middle(index: number, count: number): number {
  return EDGE + ((100 - 2 * EDGE) * (index + 0.5)) / count;
}

/**
 * One pin per slot, in percent of the picture. The Garage's are placed by hand; every other gym
 * gets an even grid in slot order until it has a picture.
 */
export function pinsFor(gym: Gym): Pins {
  if (gym.id === 'garage') return GARAGE_PINS;
  const columns = Math.ceil(Math.sqrt(gym.slots.length));
  const rows = Math.ceil(gym.slots.length / columns);
  return Object.fromEntries(
    gym.slots.map((slot, i) => [
      slot.id,
      { x: middle(i % columns, columns), y: middle(Math.floor(i / columns), rows) },
    ]),
  );
}
