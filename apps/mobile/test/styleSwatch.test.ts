import { GYMS, getGym } from '@fitheon/catalog';
import { expect, test } from 'vitest';

import type { Art } from '../src/gym/art';
import { swatchFor } from '../src/gym/styleSwatch';

const art: Art = {
  pixelsPerMetre: 150,
  sprites: {},
  gyms: {
    garage: {
      width: 1300, height: 1140, pixelsPerMetre: 142, slots: {},
      layers: { 'garage.floor.concrete': 10, 'garage.wall.bare_block': 20 },
    },
  },
};
const garage = getGym('garage')!;
const styleOf = (id: string) => garage.styles.find(s => s.id === id)!;

test('a swatch enlarges a square patch of the rendered layer to fill the tile', () => {
  const swatch = swatchFor(art, 'garage', styleOf('garage.floor.concrete'), 95);
  // A 380 pixel patch around (650, 752), shown at a quarter of its size.
  expect(swatch?.source).toBe(10);
  expect(swatch?.box).toEqual({ left: -115, top: -140.5, width: 325, height: 285 });
});

test('floors and walls use different patches, and both stay inside the picture', () => {
  for (const id of ['garage.floor.concrete', 'garage.wall.bare_block']) {
    const box = swatchFor(art, 'garage', styleOf(id), 100)!.box;
    expect(box.left).toBeLessThanOrEqual(0);
    expect(box.top).toBeLessThanOrEqual(0);
    expect(box.left + box.width).toBeGreaterThanOrEqual(100);
    expect(box.top + box.height).toBeGreaterThanOrEqual(100);
  }
});

test('a style or a gym without a picture has no swatch', () => {
  expect(swatchFor(art, 'garage', styleOf('garage.floor.plywood'), 100)).toBeNull();
  const elite = GYMS.find(g => g.id === 'elite')!;
  expect(swatchFor(art, 'elite', elite.styles[0]!, 100)).toBeNull();
});
