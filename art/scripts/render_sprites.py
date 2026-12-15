"""Renders the machine sprites for the app.

  blender --background --python art/scripts/render_sprites.py                  all 60
  blender --background --python art/scripts/render_sprites.py -- treadmill     one machine

Writes apps/mobile/assets/sprites/machines/<lineId>.q<tier>.png and sprites.json.
Every sprite shares one camera, one light and one scale. All tiers of a machine
share one image size and one anchor (the centre of the footprint on the floor).
"""
import json
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_previews as previews  # noqa: E402
import art_kit as kit  # noqa: E402

OUT = os.path.join(kit.SPRITES, "machines")
PPM = 150          # pixels per metre
SHADOW = 54        # pixels kept around the machine for its soft floor shadow
FEATHER = 30       # the shadow fades out over this many pixels at the image's edge
MIN_ALPHA = 6 / 255  # fainter shadow than this is dropped
SAMPLES = 128


def lines():
    """{lineId: [(tier 1..4, assembly, palette tier 0..3 or None)]}"""
    out = {}
    for label, first, key, variants in previews.MACHINES:
        out[label.lower().replace(" ", "_")] = [(t + 1, variants.get(t, key), t) for t in range(first, 4)]
    for _, key in previews.DECOR:
        out[key] = [(1, key, None)]
    return out


def prepare(stage):
    """Turns the preview stage into the sprite studio."""
    for key in previews.ASSEMBLIES:
        stage.assembly(key)
    stage.remove_prints()
    soften_materials()
    scene = stage.scene
    kit.setup_render(scene, SAMPLES)
    kit.add_lights(scene)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    bpy.context.object.is_shadow_catcher = True


def soften_materials():
    """Gives pack and own models the same matt surface and exact palette colours."""
    for mat in bpy.data.materials:
        for node in mat.node_tree.nodes if mat.node_tree else ():
            if node.type == 'BSDF_PRINCIPLED':
                for name, value in (("Metallic", 0.0), ("Roughness", 0.7), ("Specular IOR Level", 0.25)):
                    for link in list(node.inputs[name].links):
                        mat.node_tree.links.remove(link)
                    node.inputs[name].default_value = value
            elif node.type == 'TEX_IMAGE' and node.image and tuple(node.image.size) == (12, 12):
                node.interpolation = 'Closest'


def extents(stage, projection, tiers):
    """How far the machine reaches from its anchor in any tier: left, right, up, down in pixels."""
    xs, ys = [], []
    for _, key, palette in tiers:
        root, base = stage.place(key, palette)
        for ob in list(root.children) + ([base] if base else []):
            for vertex in ob.data.vertices:
                x, y = projection.pixel(ob.matrix_world @ vertex.co)
                xs.append(x)
                ys.append(y)
        stage.clear(root, base)
    return [math.ceil(v) + SHADOW for v in (-min(xs), max(xs), -min(ys), max(ys))]


def fade_edges(px):
    """Drops the faintest shadow and fades the rest out before the image's edge."""
    h, w = px.shape[:2]
    ramp_x, ramp_y = (np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / FEATHER, 0, 1) for n in (w, h))
    out = px.copy()
    out[..., 3] = np.clip((px[..., 3] - MIN_ALPHA) / (1 - MIN_ALPHA), 0, 1) * np.minimum.outer(ramp_y, ramp_x)
    out[out[..., 3] < 1 / 255] = 0
    return out


def render_line(stage, line, tiers):
    """Renders all tiers of one machine in one shared window. Returns their sprites.json entries."""
    left, right, up, down = extents(stage, kit.Projection((0, 0, 0), 0, 0, PPM), tiers)
    width, height = left + right, up + down
    projection = kit.Projection((0, 0, 0), width, height, PPM)
    projection.centre = projection.right * ((right - left) / 2 / PPM) + projection.up * ((up - down) / 2 / PPM)
    projection.apply(stage.scene)
    entries = {}
    for tier, key, palette in tiers:
        root, base = stage.place(key, palette)
        name = f"{line}.q{tier}"
        path = os.path.join(OUT, name + ".png")
        kit.save_pixels(fade_edges(kit.render_pixels(stage.scene, path)), path)
        stage.clear(root, base)
        entries[name] = {"width": width, "height": height, "anchorX": left, "anchorY": up}
    return entries


def main(wanted):
    every = lines()
    unknown = set(wanted) - set(every)
    if unknown:
        raise SystemExit(f"unknown machine: {', '.join(sorted(unknown))}. Known: {', '.join(every)}")
    os.makedirs(OUT, exist_ok=True)
    index = os.path.join(OUT, "sprites.json")
    sprites = {}
    if wanted and os.path.exists(index):
        with open(index, encoding="utf-8") as f:
            sprites = json.load(f)["sprites"]
    stage = previews.Stage()
    prepare(stage)
    for line in wanted or every:
        sprites.update(render_line(stage, line, every[line]))
        print("rendered", line, flush=True)
    order = [f"{line}.q{tier}" for line, tiers in every.items() for tier, _, _ in tiers]
    with open(index, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"pixelsPerMetre": PPM, "sprites": {k: sprites[k] for k in order if k in sprites}}, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main(kit.script_args())
