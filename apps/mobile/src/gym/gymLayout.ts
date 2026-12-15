import type { Gym } from '@fitheon/catalog';

export type Pins = Record<string, { x: number; y: number }>;

/** Pins stay this far from the panel's edges, in percent. */
const EDGE = 8;

/** The middle of cell `index` when the space between the edges is split into `count` cells. */
function middle(index: number, count: number): number {
  return EDGE + ((100 - 2 * EDGE) * (index + 0.5)) / count;
}

/** One pin per slot for a gym without art: an even grid in slot order, in percent of the panel. */
export function pinsFor(gym: Gym): Pins {
  const columns = Math.ceil(Math.sqrt(gym.slots.length));
  const rows = Math.ceil(gym.slots.length / columns);
  return Object.fromEntries(
    gym.slots.map((slot, i) => [
      slot.id,
      { x: middle(i % columns, columns), y: middle(Math.floor(i / columns), rows) },
    ]),
  );
}
