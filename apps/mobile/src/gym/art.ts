import type { GymId, Quality } from '@fitheon/catalog';

/** A bundled image, as `require` returns it. */
type Picture = number;

export type Rect = { left: number; top: number; width: number; height: number };

/** A machine on its tier's base. All numbers are pixels from the top left. */
export type Sprite = {
  source: Picture;
  width: number;
  height: number;
  /** The middle of the footprint. */
  anchorX: number;
  anchorY: number;
  /** The part the machine fills, without the margins and the shadow. */
  visible: Rect;
};

export type GymArt = {
  width: number;
  height: number;
  pixelsPerMetre: number;
  /** Floor and wall pictures by style id, all of the gym's size. */
  layers: Record<string, Picture>;
  /** Where each slot's anchor stands, in percent of the picture; a larger depth is nearer the viewer. */
  slots: Record<string, { x: number; y: number; depth: number }>;
};

/** The rendered art; `art.generated.ts` holds the real one. Any part may be missing. */
export type Art = {
  /** The scale of the machine sprites. */
  pixelsPerMetre: number;
  /** By `<lineId>.q<quality>`. */
  sprites: Record<string, Sprite>;
  gyms: Partial<Record<GymId, GymArt>>;
};

/** Where to put the whole sprite so that its machine fills a square of `size`, keeping a small margin. */
export function cropTo(sprite: Sprite, size: number): Rect {
  const { visible } = sprite;
  const scale = (size * 0.88) / Math.max(visible.width, visible.height);
  return {
    left: size / 2 - (visible.left + visible.width / 2) * scale,
    top: size / 2 - (visible.top + visible.height / 2) * scale,
    width: sprite.width * scale,
    height: sprite.height * scale,
  };
}

/** The sprite of a machine, or of its nearest lower tier; null when there is none. */
export function spriteFor(art: Art, lineId: string, quality: Quality): Sprite | null {
  for (let q: number = quality; q >= 1; q--) {
    const sprite = art.sprites[`${lineId}.q${q}`];
    if (sprite) return sprite;
  }
  return null;
}
