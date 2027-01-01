import type { GymId, Style } from '@fitheon/catalog';

import type { Art, GymArt, Rect } from './art';

/** A square of the gym picture, in its pixels: the middle and the side. */
type Patch = { x: number; y: number; side: number };

// Read off the rendered layers: the right wall, which has no windows, between its trims. The gyms'
// walls differ in height. Check these after a render that changes a room's shape.
const WALL_PATCH: Record<GymId, Patch> = {
  garage: { x: 980, y: 356, side: 215 },
  neighbourhood: { x: 980, y: 323, side: 165 },
  commercial: { x: 980, y: 306, side: 130 },
  elite: { x: 980, y: 297, side: 110 },
};

/** The middle of the floor. Every room is rendered to the same width, with its floor at the bottom. */
function floorPatch(room: GymArt): Patch {
  return { x: room.width / 2, y: room.height - 388, side: 380 };
}

export type Swatch = { source: number; box: Rect };

/**
 * A close-up of a style for a square tile of `size` points: the style's gym picture and where to
 * put it in the tile, which must clip it. Null when the style has no picture.
 */
export function swatchFor(art: Art, gymId: GymId, style: Pick<Style, 'id' | 'kind'>, size: number): Swatch | null {
  const room = art.gyms[gymId];
  const source = room?.layers[style.id];
  if (!room || source === undefined) return null;
  const patch = style.kind === 'floor' ? floorPatch(room) : WALL_PATCH[gymId];
  const scale = size / patch.side;
  return {
    source,
    box: {
      left: size / 2 - patch.x * scale,
      top: size / 2 - patch.y * scale,
      width: room.width * scale,
      height: room.height * scale,
    },
  };
}
