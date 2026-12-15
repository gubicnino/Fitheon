import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getGym, GYMS, MACHINE_LINES } from '@fitheon/catalog';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { artModule, artProblems, gymLayerKeys, machineSpriteKeys, visiblePart } from '../src/artFiles';

const garage = getGym('garage')!;
let root: string;

/**
 * A picture with a solid block from (5, 10) to (14, 24) and a faint shadow everywhere else.
 * Colour type 6 is RGB with alpha, 2 is RGB without.
 */
function png(width: number, height: number, colorType: 2 | 6 = 6): Buffer {
  const picture = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      picture.data[(y * width + x) * 4 + 3] = x >= 5 && x < 15 && y >= 10 && y < 25 ? 255 : 60;
    }
  }
  return PNG.sync.write(picture, { colorType });
}

const spriteInfo = { width: 20, height: 30, anchorX: 10, anchorY: 25 };

function writeSprites(sprites: Record<string, typeof spriteInfo>): void {
  writeFileSync(join(root, 'machines', 'sprites.json'), JSON.stringify({ pixelsPerMetre: 100, sprites }));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fitheon-art-'));
  mkdirSync(join(root, 'machines'));
  for (const key of machineSpriteKeys()) writeFileSync(join(root, 'machines', `${key}.png`), png(20, 30));
  writeSprites(Object.fromEntries(machineSpriteKeys().map(key => [key, spriteInfo])));

  const dir = join(root, 'gyms', 'garage');
  mkdirSync(dir, { recursive: true });
  for (const key of gymLayerKeys(garage)) writeFileSync(join(dir, `${key}.png`), png(120, 100));
  const slots = Object.fromEntries(garage.slots.map((s, i) => [s.id, { x: 20 + i * 10, y: 50, depth: i }]));
  writeFileSync(
    join(dir, 'layout.json'),
    JSON.stringify({ width: 120, height: 100, pixelsPerMetre: 150, slots }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('the catalog needs 60 sprites, from each starting tier to Elite and one per decor item', () => {
  const keys = machineSpriteKeys();
  const of = (lineId: string) => keys.filter(k => k.startsWith(`${lineId}.`));
  expect(keys).toHaveLength(60);
  expect(of('dumbbell_rack')).toEqual(['dumbbell_rack.q1', 'dumbbell_rack.q2', 'dumbbell_rack.q3', 'dumbbell_rack.q4']);
  expect(of('treadmill')).toEqual(['treadmill.q2', 'treadmill.q3', 'treadmill.q4']);
  expect(of('stair_master')).toEqual(['stair_master.q3', 'stair_master.q4']);
  expect(of('plant')).toEqual(['plant.q1']);
  expect(MACHINE_LINES.every(l => of(l.id).length > 0)).toBe(true);
});

test('a gym needs a layer per style', () => {
  expect(gymLayerKeys(garage)).toEqual([
    'floor.concrete', 'floor.rubber_mat', 'floor.plywood', 'wall.bare_block', 'wall.painted', 'wall.pegboard',
  ]);
});

test('complete art has no problems, and neither has no art at all', () => {
  expect(artProblems(root)).toEqual([]);
  expect(artProblems(join(root, 'nothing'))).toEqual([]);
});

test('a missing and a misnamed sprite are named', () => {
  rmSync(join(root, 'machines', 'treadmill.q3.png'));
  writeFileSync(join(root, 'machines', 'kettlebell.q1.png'), png(20, 30));
  expect(artProblems(root)).toEqual([
    'machines: treadmill.q3 is missing',
    'machines: kettlebell.q1 is not in the catalog',
  ]);
});

test('a wrong size, a solid background and a moving frame are found', () => {
  writeFileSync(join(root, 'machines', 'plant.q1.png'), png(10, 10));
  writeFileSync(join(root, 'machines', 'sofa.q1.png'), png(20, 30, 2));
  writeSprites({
    ...Object.fromEntries(machineSpriteKeys().map(key => [key, spriteInfo])),
    'treadmill.q4': { ...spriteInfo, anchorY: 20 },
  });
  expect(artProblems(root)).toEqual([
    'plant.q1: is 10x10, its JSON says 20x30',
    'sofa.q1: has no transparency',
    "treadmill.q4: its frame differs from the line's other tiers",
  ]);
});

test('a missing floor layer is named', () => {
  rmSync(join(root, 'gyms', 'garage', 'floor.plywood.png'));
  expect(artProblems(root)).toEqual(['garage: floor.plywood is missing']);
});

test('the module requires each file by its literal path', () => {
  const source = artModule(root);
  expect(source).toContain("source: require('../../assets/sprites/machines/treadmill.q2.png')");
  expect(source).toContain('visible: { left: 5, top: 10, width: 10, height: 15 }');
  expect(source).toContain("'garage.floor.plywood': require('../../assets/sprites/gyms/garage/floor.plywood.png')");
  expect(source).toContain("'garage.1': { x: 20, y: 50, depth: 0 }");
  expect(source).not.toContain('neighbourhood');
});

test('the visible part leaves out the margins and the shadow', () => {
  expect(visiblePart(join(root, 'machines', 'plant.q1.png'))).toEqual({ left: 5, top: 10, width: 10, height: 15 });
  const empty = join(root, 'empty.png');
  writeFileSync(empty, PNG.sync.write(new PNG({ width: 4, height: 4 })));
  expect(visiblePart(empty)).toBeNull();
});

const app = new URL('../../../apps/mobile/', import.meta.url);
const appSprites = fileURLToPath(new URL('assets/sprites', app));

test('the app has every machine in every tier and every style of every gym, under 15 MB', () => {
  for (const dir of ['machines', ...GYMS.map(g => `gyms/${g.id}`)]) {
    expect(existsSync(join(appSprites, dir)), dir).toBe(true);
  }
  expect(artProblems(appSprites)).toEqual([]);
});

test("the app's generated module is up to date (npm run art:map)", () => {
  const committed = readFileSync(new URL('src/gym/art.generated.ts', app), 'utf8').replaceAll('\r\n', '\n');
  expect(committed).toBe(artModule(appSprites));
});
