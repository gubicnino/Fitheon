"""Builds the four empty gyms and renders their floor and wall layers for the app.

  blender --background --python art/scripts/render_gyms.py              all gyms
  blender --background --python art/scripts/render_gyms.py -- garage    one gym

Writes art/scenes/<gymId>.blend, and floor.<style>.png, wall.<style>.png and
layout.json in apps/mobile/assets/sprites/gyms/<gymId>/.

Rooms use the machines' axes: X is width, Y points to the wall behind the
machines, Z is up. The two walls stand at the low X and the high Y side.
"""
import json
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import art_kit as kit  # noqa: E402
import gym_styles as styles  # noqa: E402
from gym_styles import grey, plain  # noqa: E402

OUT = os.path.join(kit.SPRITES, "gyms")
SCENES = os.path.join(kit.ART, "scenes")
WIDTH = 1300     # pixels, about a 3x iPhone's full width
MARGIN = 6
SAMPLES = 128
WALL = 0.16      # wall thickness, metres
SLAB = 0.22      # floor thickness
WALL_GAP = 0.2   # free floor between the wall and the first slot


def grid(columns, rows, cell, skip=()):
    """Slots on a grid of cells, numbered from the far corner towards the camera.

    skip lists the (column, row) cells left free as the entrance; row 0 is the back row.
    """
    cells = [(c, r) for c in range(columns) for r in range(rows) if (c, r) not in skip]
    cells.sort(key=lambda cr: (cr[0] + cr[1], cr[0]))
    size = (columns * cell[0] + WALL_GAP, rows * cell[1] + WALL_GAP)
    slots = [(round(WALL_GAP + (c + 0.5) * cell[0], 3), round((rows - r - 0.5) * cell[1], 3)) for c, r in cells]
    return dict(size=size, cell=cell, slots=slots)


# A cell holds the widest and the longest machine on the largest base the gym allows.
GYMS = {
    "garage": dict(
        grid(2, 3, (2.75, 2.2), skip=[(1, 2)]), wall_height=3.1,
        floors=["concrete", "rubber_mat", "plywood"], walls=["bare_block", "painted", "pegboard"],
        slab=grey(0.13), cap=grey(0.34)),
    "neighbourhood": dict(
        grid(3, 3, (2.7, 3.0)), wall_height=3.3,
        floors=["rubber", "wood", "checker_tile"], walls=["white", "brick", "mirror"],
        slab=(0.10, 0.12, 0.15), cap=(0.55, 0.55, 0.54), skirting=(0.07, 0.15, 0.32),
        windows=dict(count=2, width=1.9, low=1.45, high=2.75, frame=grey(0.60), glass=(0.45, 0.68, 0.86))),
    "commercial": dict(
        grid(4, 4, (3.05, 3.2), skip=[(3, 3)]), wall_height=3.9,
        floors=["grey_rubber", "oak", "turf"], walls=["light_grey", "brand_colour", "mirror_wall"],
        slab=grey(0.20), cap=grey(0.62), skirting=grey(0.07), border=(0.80, 0.19, 0.04),
        windows=dict(count=4, width=2.5, low=1.95, high=3.45, frame=grey(0.06), glass=(0.50, 0.74, 0.92))),
    "elite": dict(
        grid(5, 5, (3.3, 3.45), skip=[(4, 4), (3, 4), (4, 3)]), wall_height=4.7,
        floors=["dark_rubber", "walnut", "marble"], walls=["slat_panel", "black_glass", "neon"],
        slab=(0.045, 0.04, 0.06), cap=(0.50, 0.33, 0.12), skirting=(0.50, 0.33, 0.12), border=(0.50, 0.33, 0.12),
        cove=(0.62, 0.36, 1.0),
        windows=dict(count=4, width=2.9, low=0.55, high=4.1, frame=(0.50, 0.33, 0.12), glass=(0.11, 0.10, 0.30))),
}


def surface(scene, name, lo, hi, edge):
    """A box with UVs in metres: style in slot 0 on the faces towards the room, `edge` elsewhere."""
    lo, hi = Vector(lo), Vector(hi)
    v = [(x, y, z) for z in (lo.z, hi.z) for y in (lo.y, hi.y) for x in (lo.x, hi.x)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(v, [], faces)
    uv = mesh.uv_layers.new(name="UVMap").data
    mesh.materials.append(None)
    mesh.materials.append(edge)
    inner = {"Floor": 1, "WallLeft": 5, "WallRight": 2}.get(name)
    for i, poly in enumerate(mesh.polygons):
        poly.material_index = 0 if i == inner else 1
        axis = max(range(3), key=lambda k: abs(poly.normal[k]))
        for loop in poly.loop_indices:
            p = mesh.vertices[mesh.loops[loop].vertex_index].co
            uv[loop].uv = {0: (p.y, p.z), 1: (p.x, p.z), 2: (p.x, p.y)}[axis]
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    return ob


def block(scene, name, lo, hi, material):
    """A plain box from corner lo to corner hi."""
    ob = surface(scene, name, lo, hi, material)
    ob.data.materials[0] = material
    return ob


def wall_trims(scene, spec):
    """Skirting, windows and light coves: part of the wall layer in every wall style."""
    w, l = spec["size"]
    h = spec["wall_height"]
    out = []

    def along_both(name, low, high, depth, material):
        out.append(block(scene, name, (0, 0, low), (depth, l, high), material))
        out.append(block(scene, name, (0, l - depth, low), (w, l, high), material))

    if "skirting" in spec:
        along_both("Skirting", 0, 0.14, 0.03, plain("skirting", spec["skirting"]))
    if "cove" in spec:
        glow = plain("cove", spec["cove"], glow=1.0)
        along_both("CoveLow", 0.14, 0.2, 0.035, glow)
        along_both("CoveHigh", h - 0.22, h - 0.12, 0.05, glow)
    if "windows" in spec:
        win = spec["windows"]
        frame_mat, glass = plain("window_frame", win["frame"]), styles.Shader("window_glass")
        tint = win["glass"]
        glow = glass.sheen(tint, styles.shade(tint, 1.5), 1.9, 0.35, 0.55, 0.6)
        glass.glow(glow, 0.45)
        glass.colour(glow)
        step = l / win["count"]
        for i in range(win["count"]):
            y0, y1 = (i + 0.5) * step - win["width"] / 2, (i + 0.5) * step + win["width"] / 2
            low, high = win["low"], win["high"]
            out.append(block(scene, "Glass", (0, y0, low), (0.02, y1, high), glass.mat))
            mid = (y0 + y1) / 2
            for a, b in (((y0, low), (y1, low + 0.08)), ((y0, high - 0.08), (y1, high)), ((y0, low + 0.08), (y0 + 0.08, high - 0.08)),
                         ((y1 - 0.08, low + 0.08), (y1, high - 0.08)),
                         ((mid - 0.03, low + 0.08), (mid + 0.03, high - 0.08))):
                out.append(block(scene, "WindowFrame", (0, *a), (0.06, *b), frame_mat))
    return out


def floor_trims(scene, spec):
    """A thin inlaid line around the room, in the better gyms."""
    if "border" not in spec:
        return []
    w, l = spec["size"]
    material = plain("border", spec["border"])
    a, t, z = 0.07, 0.05, 0.004
    return [block(scene, "Border", lo, hi, material) for lo, hi in (
        ((a, a, 0), (w - a, a + t, z)), ((a, l - a - t, 0), (w - a, l - a, z)),
        ((a, a + t, 0), (a + t, l - a - t, z)), ((w - a - t, a + t, 0), (w - a, l - a - t, z)))]


def build(gym_id, spec):
    """Builds the room in an empty file. Returns (scene, floor, walls, floor trims, wall trims)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = gym_id
    w, l = spec["size"]
    h = spec["wall_height"]
    slab, cap = plain("floor_edge", spec["slab"]), plain("wall_edge", spec["cap"])
    floor = [surface(scene, "Floor", (-WALL, 0, -SLAB), (w, l + WALL, 0), slab)]
    walls = [surface(scene, "WallLeft", (-WALL, 0, 0), (0, l + WALL, h), cap),
             surface(scene, "WallRight", (0, l, 0), (w, l + WALL, h), cap)]
    for i, (x, y) in enumerate(spec["slots"], 1):
        ob = bpy.data.objects.new(f"{gym_id}.{i}", None)
        ob.location = (x, y, 0)
        ob.empty_display_size = 0.4
        scene.collection.objects.link(ob)
    kit.setup_render(scene, SAMPLES)
    kit.add_lights(scene)
    return scene, floor, walls, floor_trims(scene, spec), wall_trims(scene, spec)


def frame(spec):
    w, l = spec["size"]
    h = spec["wall_height"]
    points = [(x, y, z) for x in (-WALL, w) for y in (0, l + WALL) for z in (-SLAB, 0)]
    points += [(-WALL, 0, h), (-WALL, l + WALL, h), (w, l + WALL, h), (w, l, h)]
    unit = kit.Projection.fit(points, 1000, 0)
    ppm = round((WIDTH - 2 * MARGIN) / (unit.width / 1000), 2)
    return kit.Projection.fit(points, ppm, MARGIN)


def wear(objects, style):
    mat = bpy.data.materials.get(style) or {**styles.FLOORS, **styles.WALLS}[style](styles.Shader(style))
    mat.use_fake_user = True  # keeps every style in the saved scene
    for ob in objects:
        ob.data.materials[0] = mat


def render_layer(scene, shown, hidden, path):
    """Renders one layer. The other one still throws its light and shadow but is not drawn."""
    for ob in shown:
        ob.visible_camera = True
    for ob in hidden:
        ob.visible_camera = False
    kit.save_pixels(kit.render_pixels(scene, path), path)


def layout(gym_id, spec, projection):
    slots = {}
    for i, (x, y) in enumerate(spec["slots"], 1):
        px, py = projection.pixel((x, y, 0))
        slots[f"{gym_id}.{i}"] = {"x": round(100 * px / projection.width, 3),
                                  "y": round(100 * py / projection.height, 3),
                                  "depth": round(projection.depth((x, y, 0)), 3)}
    return {"width": projection.width, "height": projection.height, "pixelsPerMetre": projection.ppm, "slots": slots}


def render_gym(gym_id):
    spec = GYMS[gym_id]
    folder = os.path.join(OUT, gym_id)
    os.makedirs(folder, exist_ok=True)
    os.makedirs(SCENES, exist_ok=True)
    scene, floor, walls, on_floor, on_walls = build(gym_id, spec)
    floor_layer, wall_layer = floor + on_floor, walls + on_walls
    projection = frame(spec)
    projection.apply(scene)
    wear(floor, spec["floors"][0])
    for style in reversed(spec["walls"]):  # ends on the default, which lights the floors
        wear(walls, style)
        render_layer(scene, wall_layer, floor_layer, os.path.join(folder, f"wall.{style}.png"))
    for style in reversed(spec["floors"]):
        wear(floor, style)
        render_layer(scene, floor_layer, wall_layer, os.path.join(folder, f"floor.{style}.png"))
    for ob in floor_layer + wall_layer:
        ob.visible_camera = True
    scene.render.filepath = "//"
    with open(os.path.join(folder, "layout.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(layout(gym_id, spec, projection), f, indent=2)
        f.write("\n")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, gym_id + ".blend"), compress=True)
    print("rendered", gym_id, flush=True)


def main(wanted):
    unknown = set(wanted) - set(GYMS)
    if unknown:
        raise SystemExit(f"unknown gym: {', '.join(sorted(unknown))}. Known: {', '.join(GYMS)}")
    for gym_id in wanted or GYMS:
        render_gym(gym_id)


if __name__ == "__main__":
    main(kit.script_args())
