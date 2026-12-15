import type { Gym, StyleKind } from '@fitheon/catalog';

import type { GymView, SlotRow } from '../state/selectors';
import { spriteFor, type Art, type GymArt, type Rect, type Sprite } from './art';

export type SceneItem = {
  slot: SlotRow;
  /** Where the slot stands, in percent of the picture. */
  x: number;
  y: number;
  /** The machine's picture and place; null for an empty slot or a machine without art. */
  drawn: {
    source: Sprite['source'];
    /** The whole picture, in percent of the gym picture. */
    box: Rect;
    /** The part of it the machine fills. */
    visible: Rect;
  } | null;
};

export type Scene = {
  /** Width divided by height. */
  aspect: number;
  floor: number | null;
  wall: number | null;
  /** The size of an empty slot's marker, in points. */
  markerSize: number;
  /** Back to front. */
  items: SceneItem[];
};

/** Markers shrink in the larger gyms, where machines are drawn smaller, but stay readable. */
function markerSize(room: GymArt): number {
  return Math.min(36, Math.max(24, Math.round((460 * room.pixelsPerMetre) / room.width)));
}

/** The picture of the chosen style, or of the gym's default one. */
function layer(art: GymArt, gym: Gym, kind: StyleKind, styleId: string): number | null {
  const fallback = gym.styles.find(s => s.kind === kind);
  return art.layers[styleId] ?? (fallback ? art.layers[fallback.id] : undefined) ?? null;
}

/** What to draw for a gym, or null when the gym has no art. */
export function sceneFor(gym: Gym, view: GymView, art: Art): Scene | null {
  const room = art.gyms[gym.id];
  if (!room) return null;
  const scale = room.pixelsPerMetre / art.pixelsPerMetre;
  const across = (pixels: number) => (pixels * scale * 100) / room.width;
  const down = (pixels: number) => (pixels * scale * 100) / room.height;

  const placed = view.slots.flatMap(slot => {
    const place = room.slots[slot.slotId];
    if (!place) return [];
    const { x, y, depth } = place;
    const sprite =
      slot.lineId !== null && slot.quality !== null ? spriteFor(art, slot.lineId, slot.quality) : null;
    const drawn = sprite && {
      source: sprite.source,
      box: {
        left: x - across(sprite.anchorX),
        top: y - down(sprite.anchorY),
        width: across(sprite.width),
        height: down(sprite.height),
      },
      visible: {
        left: x + across(sprite.visible.left - sprite.anchorX),
        top: y + down(sprite.visible.top - sprite.anchorY),
        width: across(sprite.visible.width),
        height: down(sprite.visible.height),
      },
    };
    const item: SceneItem = { slot, x, y, drawn };
    return [{ depth, item }];
  });

  return {
    aspect: room.width / room.height,
    floor: layer(room, gym, 'floor', view.floorStyleId),
    wall: layer(room, gym, 'wall', view.wallStyleId),
    markerSize: markerSize(room),
    items: placed.sort((a, b) => a.depth - b.depth).map(p => p.item),
  };
}

/** A tap this far from every slot, in points, opens none. */
const TAP_REACH = 22;

/**
 * The slot a tap means, or null. Neighbouring slots can stand closer together than a finger is
 * wide, so they have no tap areas of their own: the nearest machine or marker wins, and among
 * overlapping ones the one whose middle is nearest. `tap` and `width`, the gym picture's shown
 * width, are in points.
 */
export function slotAt(scene: Scene, tap: { x: number; y: number }, width: number): SlotRow | null {
  const height = width / scene.aspect;
  let best: { slot: SlotRow; outside: number; toMiddle: number } | null = null;
  for (const { slot, x, y, drawn } of scene.items) {
    const halfWidth = drawn ? (drawn.visible.width * width) / 200 : scene.markerSize / 2;
    const halfHeight = drawn ? (drawn.visible.height * height) / 200 : scene.markerSize / 2;
    const middleX = ((drawn ? drawn.visible.left + drawn.visible.width / 2 : x) * width) / 100;
    const middleY = ((drawn ? drawn.visible.top + drawn.visible.height / 2 : y) * height) / 100;
    const dx = Math.abs(tap.x - middleX);
    const dy = Math.abs(tap.y - middleY);
    const outside = Math.hypot(Math.max(dx - halfWidth, 0), Math.max(dy - halfHeight, 0));
    const toMiddle = Math.hypot(dx, dy);
    // Written so that a tap without a position (NaN) reaches nothing.
    if (!(outside <= TAP_REACH)) continue;
    if (!best || outside < best.outside || (outside === best.outside && toMiddle < best.toMiddle)) {
      best = { slot, outside, toMiddle };
    }
  }
  return best?.slot ?? null;
}
