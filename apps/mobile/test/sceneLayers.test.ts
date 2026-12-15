import { getGym } from '@fitheon/catalog';
import { expect, test } from 'vitest';

import { cropTo, spriteFor, type Art } from '../src/gym/art';
import { sceneFor, slotAt } from '../src/gym/sceneLayers';
import type { GymView } from '../src/state/selectors';

const garage = getGym('garage')!;

const sprite = (source: number) => ({
  source, width: 200, height: 300, anchorX: 100, anchorY: 250,
  visible: { left: 50, top: 100, width: 100, height: 160 },
});
const ART: Art = {
  pixelsPerMetre: 100,
  sprites: { 'bench_press.q1': sprite(1), 'bench_press.q2': sprite(2), 'treadmill.q2': sprite(3) },
  gyms: {
    garage: {
      width: 1000,
      height: 500,
      pixelsPerMetre: 50,
      layers: { 'garage.floor.concrete': 10, 'garage.floor.rubber_mat': 11, 'garage.wall.bare_block': 20 },
      slots: {
        'garage.1': { x: 50, y: 80, depth: 9 },
        'garage.2': { x: 30, y: 40, depth: 1 },
        'garage.3': { x: 70, y: 40, depth: 2 },
        'garage.4': { x: 40, y: 60, depth: 4 },
        'garage.5': { x: 60, y: 60, depth: 5 },
      },
    },
  },
};

/** The Garage with Basic machines in the named slots. */
function view(machines: Record<string, string>, styles: Partial<GymView> = {}): GymView {
  return {
    gymId: 'garage',
    name: 'Garage',
    qualityCapName: 'Basic',
    filled: Object.keys(machines).length,
    floorStyleId: 'garage.floor.concrete',
    wallStyleId: 'garage.wall.bare_block',
    slots: garage.slots.map((s, i) => {
      const lineId = machines[s.id] ?? null;
      return { slotId: s.id, slotNumber: i + 1, lineId, machineName: lineId, quality: lineId ? 1 : null };
    }),
    ...styles,
  };
}

test('a missing tier shows the nearest lower one; below the first tier there is nothing', () => {
  expect(spriteFor(ART, 'bench_press', 4)?.source).toBe(2);
  expect(spriteFor(ART, 'treadmill', 1)).toBeNull();
  expect(spriteFor(ART, 'kettlebell_rack', 1)).toBeNull();
});

test('every slot is in the scene, back to front', () => {
  const scene = sceneFor(garage, view({}), ART)!;
  expect(scene.items.map(i => i.slot.slotNumber)).toEqual([2, 3, 4, 5, 1]);
  expect(scene.items.every(i => i.drawn === null)).toBe(true);
  expect(scene.aspect).toBe(2);
});

test('a machine is scaled to the room with its anchor on the slot', () => {
  const scene = sceneFor(garage, view({ 'garage.1': 'bench_press' }), ART)!;
  // Half scale: 100 x 150 pixels, anchored at 50, 125, in a 1000 x 500 picture.
  expect(scene.items.at(-1)!.drawn).toEqual({
    source: 1,
    box: { left: 45, top: 55, width: 10, height: 30 },
    visible: { left: 47.5, top: 65, width: 5, height: 16 },
  });
});

test('the same machine in two slots is drawn twice', () => {
  const scene = sceneFor(garage, view({ 'garage.2': 'bench_press', 'garage.3': 'bench_press' }), ART)!;
  expect(scene.items.filter(i => i.drawn?.source === 1).map(i => i.x)).toEqual([30, 70]);
});

test('a machine without a sprite keeps its place', () => {
  const scene = sceneFor(garage, view({ 'garage.2': 'kettlebell_rack' }), ART)!;
  expect(scene.items[0]).toMatchObject({ x: 30, y: 40, drawn: null, slot: { lineId: 'kettlebell_rack' } });
});

test('the chosen styles pick the layers, and an unknown style shows the default', () => {
  const rubber = sceneFor(garage, view({}, { floorStyleId: 'garage.floor.rubber_mat' }), ART)!;
  expect([rubber.floor, rubber.wall]).toEqual([11, 20]);
  const unknown = sceneFor(garage, view({}, { floorStyleId: 'garage.floor.gold', wallStyleId: '' }), ART)!;
  expect([unknown.floor, unknown.wall]).toEqual([10, 20]);
});

test('a tap opens the nearest slot, at any width', () => {
  const scene = sceneFor(garage, view({ 'garage.2': 'bench_press' }), ART)!;
  for (const width of [320, 390, 460]) {
    const at = (x: number, y: number) =>
      slotAt(scene, { x: (x / 100) * width, y: ((y / 100) * width) / scene.aspect }, width)?.slotNumber;
    expect(at(50, 80), 'an empty slot').toBe(1);
    expect(at(30, 30), 'the body of a machine').toBe(2);
    expect(at(43, 60), 'a little to the right of a slot').toBe(4);
    expect(at(57, 60), 'a little to the left of a slot').toBe(5);
    expect(at(5, 5), 'the wall').toBeUndefined();
  }
  expect(slotAt(scene, { x: NaN, y: NaN }, 390)).toBeNull();
});

test('every slot of a crowded gym can be opened with a tap on its anchor', () => {
  const elite = getGym('elite')!;
  // 22 slots, 43 points apart on a 390-point screen.
  const slots = Object.fromEntries(
    elite.slots.map((s, i) => [s.id, { x: 10 + (i % 6) * 11, y: 20 + Math.floor(i / 6) * 22, depth: i }]),
  );
  const room = { width: 1000, height: 500, pixelsPerMetre: 50, layers: {}, slots };
  const rows = elite.slots.map((s, i) => ({
    slotId: s.id, slotNumber: i + 1, lineId: null, machineName: null, quality: null,
  }));
  const scene = sceneFor(elite, { ...view({}), gymId: 'elite', slots: rows }, { ...ART, gyms: { elite: room } })!;
  for (const item of scene.items) {
    expect(slotAt(scene, { x: item.x * 3.9, y: (item.y * 3.9) / 2 }, 390)).toBe(item.slot);
  }
});

test('a thumbnail is cropped to the machine', () => {
  // The machine's longer side, 160 pixels, fills 88 of 100 points and is centred.
  const rect = cropTo(sprite(1), 100);
  expect(rect.width).toBeCloseTo(110);
  expect(rect.height).toBeCloseTo(165);
  expect(rect.left + 100 * 0.55).toBeCloseTo(50);
  expect(rect.top + 180 * 0.55).toBeCloseTo(50);
});

test('a gym without art has no scene', () => {
  expect(sceneFor(getGym('elite')!, view({}), ART)).toBeNull();
});
