import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { GYMS, MACHINE_LINES } from '@fitheon/catalog';
import type { Gym } from '@fitheon/catalog';
import { PNG } from 'pngjs';

/** Everything rendered for the app, together. */
export const MAX_TOTAL_BYTES = 15 * 1024 * 1024;

type SpriteInfo = { width: number; height: number; anchorX: number; anchorY: number };
type SpritesFile = { pixelsPerMetre: number; sprites: Record<string, SpriteInfo> };
type LayoutFile = {
  width: number;
  height: number;
  pixelsPerMetre: number;
  slots: Record<string, { x: number; y: number; depth: number }>;
};

/** One sprite per line and tier, `<lineId>.q<tier>`; decor has only its one quality. */
export function machineSpriteKeys(): string[] {
  return MACHINE_LINES.flatMap(line => {
    const last = line.flatPrice === null ? 4 : line.startQuality;
    const keys: string[] = [];
    for (let q: number = line.startQuality; q <= last; q++) keys.push(`${line.id}.q${q}`);
    return keys;
  });
}

/** The layers a gym needs, `floor.<style>` and `wall.<style>`, the default style of each kind first. */
export function gymLayerKeys(gym: Gym): string[] {
  return gym.styles.map(style => style.id.slice(gym.id.length + 1));
}

function pngNames(dir: string): string[] {
  return readdirSync(dir).filter(f => f.endsWith('.png')).map(f => f.slice(0, -'.png'.length)).sort();
}

/** Size and transparency from the PNG header; null when the file is not a PNG. */
function pngHeader(path: string): { width: number; height: number; transparent: boolean } | null {
  const data = readFileSync(path);
  if (data.length < 26 || data.toString('latin1', 1, 4) !== 'PNG') return null;
  // Colour types 0 and 2 have no alpha channel; 3 is a palette, which can have one.
  const colourType = data[25];
  return {
    width: data.readUInt32BE(16),
    height: data.readUInt32BE(20),
    transparent: colourType !== 0 && colourType !== 2,
  };
}

/** Alpha from which a pixel is part of the machine. The soft floor shadow stays below it. */
const SOLID_ALPHA = 160;

type Rect = { left: number; top: number; width: number; height: number };

/** The part of a sprite the machine fills, in pixels; null when the picture is empty. */
export function visiblePart(path: string): Rect | null {
  const { width, height, data } = PNG.sync.read(readFileSync(path));
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! < SOLID_ALPHA) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

function compare(where: string, expected: string[], found: string[]): string[] {
  return [
    ...expected.filter(k => !found.includes(k)).map(k => `${where}: ${k} is missing`),
    ...found.filter(k => !expected.includes(k)).map(k => `${where}: ${k} is not in the catalog`),
  ];
}

function checkPng(path: string, name: string, width: number, height: number): string[] {
  const png = pngHeader(path);
  if (!png) return [`${name}: not a PNG`];
  const problems: string[] = [];
  if (png.width !== width || png.height !== height) {
    problems.push(`${name}: is ${png.width}x${png.height}, its JSON says ${width}x${height}`);
  }
  if (!png.transparent) problems.push(`${name}: has no transparency`);
  return problems;
}

const within = (value: unknown, max: number) => typeof value === 'number' && value >= 0 && value <= max;
const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;

function machineProblems(dir: string): string[] {
  const file = readJson<SpritesFile>(join(dir, 'sprites.json'));
  if (!file?.sprites || !positive(file.pixelsPerMetre)) {
    return ['machines: sprites.json is missing or has no pixelsPerMetre and sprites'];
  }
  const expected = machineSpriteKeys();
  const files = pngNames(dir);
  const problems = [
    ...compare('machines', expected, files),
    ...compare('machines/sprites.json', expected, Object.keys(file.sprites)),
  ];
  const frames = new Map<string, string>();
  for (const key of files) {
    const info = file.sprites[key];
    if (!info) continue;
    problems.push(...checkPng(join(dir, `${key}.png`), key, info.width, info.height));
    if (!within(info.anchorX, info.width) || !within(info.anchorY, info.height)) {
      problems.push(`${key}: the anchor is outside the picture`);
    }
    // An upgrade must not move the machine, so a line's tiers share one frame.
    const line = key.slice(0, key.lastIndexOf('.'));
    const frame = [info.width, info.height, info.anchorX, info.anchorY].join();
    const first = frames.get(line);
    if (first === undefined) frames.set(line, frame);
    else if (first !== frame) problems.push(`${key}: its frame differs from the line's other tiers`);
  }
  return problems;
}

function gymProblems(dir: string, gym: Gym): string[] {
  const layout = readJson<LayoutFile>(join(dir, 'layout.json'));
  if (!layout?.slots || ![layout.width, layout.height, layout.pixelsPerMetre].every(positive)) {
    return [`${gym.id}: layout.json is missing or incomplete`];
  }
  const files = pngNames(dir);
  const problems = [
    ...compare(gym.id, gymLayerKeys(gym), files),
    ...compare(`${gym.id}/layout.json`, gym.slots.map(s => s.id), Object.keys(layout.slots)),
  ];
  for (const key of files) {
    problems.push(...checkPng(join(dir, `${key}.png`), `${gym.id}/${key}`, layout.width, layout.height));
  }
  for (const [slotId, slot] of Object.entries(layout.slots)) {
    if (!within(slot.x, 100) || !within(slot.y, 100) || !Number.isFinite(slot.depth)) {
      problems.push(`${slotId}: x and y must be 0 to 100 and depth a number`);
    }
  }
  return problems;
}

function totalBytes(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const path = join(dir, entry.name);
    return sum + (entry.isDirectory() ? totalBytes(path) : statSync(path).size);
  }, 0);
}

const machinesDir = (root: string) => join(root, 'machines');
const gymDir = (root: string, gym: Gym) => join(root, 'gyms', gym.id);

/**
 * What is wrong with the rendered art in `root`; empty when all is well. The machines, or a gym,
 * may be absent as a whole, since the app falls back; what is there must be complete.
 */
export function artProblems(root: string): string[] {
  if (!existsSync(root)) return [];
  const problems: string[] = [];
  if (existsSync(machinesDir(root))) problems.push(...machineProblems(machinesDir(root)));
  if (existsSync(join(root, 'gyms'))) {
    const known: string[] = GYMS.map(g => g.id);
    for (const name of readdirSync(join(root, 'gyms'))) {
      if (!known.includes(name)) problems.push(`gyms: ${name} is not in the catalog`);
    }
  }
  for (const gym of GYMS) {
    if (existsSync(gymDir(root, gym))) problems.push(...gymProblems(gymDir(root, gym), gym));
  }
  const bytes = totalBytes(root);
  if (bytes > MAX_TOTAL_BYTES) problems.push(`the art is ${(bytes / 1024 / 1024).toFixed(1)} MB, over 15 MB`);
  return problems;
}

/** The source of the app's `art.generated.ts`. React Native can only `require` literal paths. */
export function artModule(root: string): string {
  const image = (path: string) => `require('../../assets/sprites/${path}')`;
  const lines = [
    '// Generated by `npm run art:map` from assets/sprites/. Do not edit.',
    "import type { Art } from './art';",
    '',
    'export const ART: Art = {',
  ];

  const machines = readJson<SpritesFile>(join(machinesDir(root), 'sprites.json'));
  lines.push(`  pixelsPerMetre: ${machines?.pixelsPerMetre ?? 1},`, '  sprites: {');
  for (const key of machines ? machineSpriteKeys() : []) {
    const info = machines?.sprites[key];
    if (!info) continue;
    const { width, height, anchorX, anchorY } = info;
    const visible = visiblePart(join(machinesDir(root), `${key}.png`));
    if (!visible) throw new Error(`${key}: the picture is empty`);
    lines.push(
      `    '${key}': {`,
      `      source: ${image(`machines/${key}.png`)},`,
      `      width: ${width}, height: ${height}, anchorX: ${anchorX}, anchorY: ${anchorY},`,
      `      visible: { left: ${visible.left}, top: ${visible.top}, width: ${visible.width}, height: ${visible.height} },`,
      '    },',
    );
  }
  lines.push('  },', '  gyms: {');

  for (const gym of GYMS) {
    const layout = readJson<LayoutFile>(join(gymDir(root, gym), 'layout.json'));
    if (!layout) continue;
    lines.push(
      `    ${gym.id}: {`,
      `      width: ${layout.width},`,
      `      height: ${layout.height},`,
      `      pixelsPerMetre: ${layout.pixelsPerMetre},`,
      '      layers: {',
      ...gymLayerKeys(gym).map(key => `        '${gym.id}.${key}': ${image(`gyms/${gym.id}/${key}.png`)},`),
      '      },',
      '      slots: {',
    );
    for (const { id } of gym.slots) {
      const slot = layout.slots[id];
      if (slot) lines.push(`        '${id}': { x: ${slot.x}, y: ${slot.y}, depth: ${slot.depth} },`);
    }
    lines.push('      },', '    },');
  }
  lines.push('  },', '};', '');
  return lines.join('\n');
}
