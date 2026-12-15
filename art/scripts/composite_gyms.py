"""Checks the finished sprites and stacks them the way the app does.

  python art/scripts/composite_gyms.py

Plain Python with Pillow, no Blender: it reads only the PNG and JSON files, so
the pictures prove that anchors, scale and layout work. It fails if a file is
missing, empty, cropped or opaque, or if a JSON file is incomplete, and writes
to art/version1/previews/gyms/:

  <gymId>_empty.png, _mixed.png, _largest.png   the gym at full size
  <gymId>_styles.png                            the other floors and walls
  sprites.png                                   all machine sprites
"""
import json
import os

from PIL import Image, ImageDraw

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(os.path.dirname(ART), "apps", "mobile", "assets", "sprites")
OUT = os.path.join(ART, "version1", "previews", "gyms")
MAX_BYTES = 15_000_000
BACKGROUND = (20, 22, 26, 255)  # close to the app's dark screen

LINES = {1: ["dumbbell_rack", "adjustable_bench", "bench_press", "exercise_bike", "squat_rack", "calisthenics_bar"],
         2: ["treadmill", "leg_extension", "leg_curl", "pec_deck", "rowing_machine", "cable_machine", "leg_press",
             "smith_machine", "hack_squat"],
         3: ["stair_master", "pendulum_squat"]}
DECOR = ["plant", "wall_tv", "sofa", "lockers", "reception_desk"]

# gym: (slots, highest tier, floors, walls, the machines with the largest footprints at that tier)
GYMS = {
    "garage": (5, 1, ["concrete", "rubber_mat", "plywood"], ["bare_block", "painted", "pegboard"],
               ["bench_press", "calisthenics_bar", "squat_rack"]),
    "neighbourhood": (9, 2, ["rubber", "wood", "checker_tile"], ["white", "brick", "mirror"],
                      ["leg_press", "smith_machine", "calisthenics_bar"]),
    "commercial": (15, 3, ["grey_rubber", "oak", "turf"], ["light_grey", "brand_colour", "mirror_wall"],
                   ["calisthenics_bar", "leg_press", "pendulum_squat"]),
    "elite": (22, 4, ["dark_rubber", "walnut", "marble"], ["slat_panel", "black_glass", "neon"],
              ["calisthenics_bar"]),
}


def load_json(*path):
    with open(os.path.join(*path), encoding="utf-8") as f:
        return json.load(f)


def composite(sprites_dir, gym_id, placed, floor, wall, background=BACKGROUND):
    """placed is {slot id: sprite name}. Returns the stacked picture at the layers' full size."""
    folder = os.path.join(sprites_dir, "gyms", gym_id)
    room = load_json(folder, "layout.json")
    index = load_json(sprites_dir, "machines", "sprites.json")
    out = Image.new("RGBA", (room["width"], room["height"]), background)
    for layer in (f"floor.{floor}.png", f"wall.{wall}.png"):
        out.alpha_composite(Image.open(os.path.join(folder, layer)).convert("RGBA"))
    scale = room["pixelsPerMetre"] / index["pixelsPerMetre"]
    for slot_id in sorted(placed, key=lambda s: room["slots"][s]["depth"]):
        slot, sprite = room["slots"][slot_id], index["sprites"][placed[slot_id]]
        img = Image.open(os.path.join(sprites_dir, "machines", placed[slot_id] + ".png")).convert("RGBA")
        img = img.resize((round(sprite["width"] * scale), round(sprite["height"] * scale)), Image.LANCZOS)
        x = slot["x"] / 100 * room["width"] - sprite["anchorX"] * scale
        y = slot["y"] / 100 * room["height"] - sprite["anchorY"] * scale
        layer = Image.new("RGBA", out.size)
        layer.paste(img, (round(x), round(y)))
        out.alpha_composite(layer)
    return out


def sprite_names():
    names = [f"{line}.q{t}" for first, lines in LINES.items() for line in lines for t in range(first, 5)]
    return names + [f"{line}.q1" for line in DECOR]


def check_image(path, size, problems):
    img = Image.open(path)
    if img.size != size:
        problems.append(f"{path}: {img.size}, expected {size}")
    if img.mode != "RGBA":
        problems.append(f"{path}: no transparency")
        return
    alpha = img.getchannel("A")
    box = alpha.getbbox()
    if box is None or alpha.getextrema()[1] < 255:
        problems.append(f"{path}: empty")
    elif box[0] == 0 or box[1] == 0 or box[2] == img.width or box[3] == img.height:
        problems.append(f"{path}: touches the image's edge")


def check_names(folder, expected, problems):
    found = set(os.listdir(folder))
    for name in sorted(found ^ set(expected)):
        problems.append(f"{folder}: {'unexpected' if name in found else 'missing'} {name}")
    return found


def check():
    """Returns a list of problems with the files the app gets."""
    problems = []
    machines = os.path.join(SPRITES, "machines")
    index = load_json(machines, "sprites.json")["sprites"]
    names = sprite_names()
    if sorted(index) != sorted(names):
        problems.append("sprites.json does not list exactly the expected sprites")
    found = check_names(machines, [n + ".png" for n in names] + ["sprites.json"], problems)
    for name in names:
        if name + ".png" in found and name in index:
            check_image(os.path.join(machines, name + ".png"), (index[name]["width"], index[name]["height"]), problems)
        line = name.split(".")[0]
        if len({tuple(v.values()) for k, v in index.items() if k.split(".")[0] == line}) > 1:
            problems.append(f"{line}: tiers differ in size or anchor")
    for gym_id, (count, _, floors, walls, _) in GYMS.items():
        folder = os.path.join(SPRITES, "gyms", gym_id)
        room = load_json(folder, "layout.json")
        if list(room["slots"]) != [f"{gym_id}.{i + 1}" for i in range(count)]:
            problems.append(f"{gym_id}: wrong slots in layout.json")
        layers = [f"floor.{f}.png" for f in floors] + [f"wall.{w}.png" for w in walls]
        found = check_names(folder, layers + ["layout.json"], problems)
        for layer in found & set(layers):
            check_image(os.path.join(folder, layer), (room["width"], room["height"]), problems)
    total = sum(os.path.getsize(os.path.join(d, f)) for d, _, files in os.walk(SPRITES) for f in files)
    print(f"{len(names)} sprites, {total / 1e6:.1f} MB in assets/sprites")
    if total > MAX_BYTES:
        problems.append(f"assets/sprites is {total / 1e6:.1f} MB")
    return problems


def mixed(count, tier):
    """One of everything the gym allows, with some decor in between."""
    machines = [f"{line}.q{tier}" for first, lines in LINES.items() if first <= tier for line in lines]
    decor = ["wall_tv", "sofa", "plant", "reception_desk", "lockers"][:{1: 1, 2: 2, 3: 4, 4: 5}[tier]]
    out = machines[:count - len(decor)]
    for i, name in enumerate(decor):
        out.insert(min(len(out), i * max(1, count // len(decor)) + 1), name + ".q1")
    return out


def contact_sheet():
    index = load_json(SPRITES, "machines", "sprites.json")["sprites"]
    lines = [(line, first) for first, group in LINES.items() for line in group]
    cell, label, per_row = 220, 18, 2
    rows = -(-len(lines) // per_row) + 1
    sheet = Image.new("RGBA", (per_row * 4 * cell, rows * (cell + label)), (58, 62, 70, 255))
    draw = ImageDraw.Draw(sheet)
    cells = [(i // per_row, i % per_row * 4 + t - 1, f"{line}.q{t}")
             for i, (line, first) in enumerate(lines) for t in range(first, 5)]
    start = len(lines) % per_row * 4
    cells += [((len(lines) * 4 + i) // (per_row * 4), (start + i) % (per_row * 4), f"{line}.q1")
              for i, line in enumerate(DECOR)]
    for row, column, name in cells:
        img = Image.open(os.path.join(SPRITES, "machines", name + ".png")).convert("RGBA")
        scale = min(1, (cell - 8) / max(index[name]["width"], index[name]["height"]))
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
        x, y = column * cell, row * (cell + label)
        sheet.alpha_composite(img, (x + (cell - img.width) // 2, y + (cell - img.height) // 2))
        draw.text((x + 6, y + cell), name, fill="white")
    return sheet


def save(img, name):
    """Saves a preview with 256 colours, which keeps the repo small. The app does not use these."""
    img.convert("RGB").quantize(256).save(os.path.join(OUT, name), optimize=True)


def main():
    problems = check()
    if problems:
        raise SystemExit("\n".join(problems))
    os.makedirs(OUT, exist_ok=True)
    for gym_id, (count, tier, floors, walls, largest) in GYMS.items():
        slots = [f"{gym_id}.{i + 1}" for i in range(count)]
        mix = dict(zip(slots, mixed(count, tier)))
        big = {slot: f"{largest[i % len(largest)]}.q{tier}" for i, slot in enumerate(slots)}
        for name, placed in (("empty", {}), ("mixed", mix), ("largest", big)):
            save(composite(SPRITES, gym_id, placed, floors[0], walls[0]), f"{gym_id}_{name}.png")
        others = [composite(SPRITES, gym_id, placed, f, w) for placed in ({}, mix)
                  for f, w in zip(floors[1:], walls[1:])]
        w, h = others[0].width // 2, others[0].height // 2
        sheet = Image.new("RGBA", (2 * w, 2 * h), BACKGROUND)
        for i, img in enumerate(others):
            sheet.paste(img.resize((w, h), Image.LANCZOS), (i % 2 * w, i // 2 * h))
        save(sheet, f"{gym_id}_styles.png")
    save(contact_sheet(), "sprites.png")


if __name__ == "__main__":
    main()
