"""Camera, light and image helpers shared by render_sprites.py and render_gyms.py.

Machines and rooms must line up when the app stacks them, so everything that
decides how a metre lands on screen lives here: the view direction, the
projection from metres to pixels, the lights and the render settings.
"""
import os
import struct
import sys
import zlib

import bpy
import numpy as np
from mathutils import Vector

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(os.path.dirname(ART), "apps", "mobile", "assets", "sprites")

VIEW = (1.0, -1.0, 1.0)  # from the scene towards the camera: true isometric
CAMERA_DISTANCE = 100
COLOUR_STEP = 3


def script_args():
    """Arguments after `--` on Blender's command line."""
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


class Projection:
    """Orthographic projection from metres to pixels, for a frame centred on `centre`."""

    def __init__(self, centre, width, height, ppm):
        self.centre, self.width, self.height, self.ppm = Vector(centre), width, height, ppm
        self.towards = Vector(VIEW).normalized()
        self.rotation = (-self.towards).to_track_quat('-Z', 'Y')
        self.right = self.rotation @ Vector((1, 0, 0))
        self.up = self.rotation @ Vector((0, 1, 0))

    @classmethod
    def fit(cls, points, ppm, margin):
        """The smallest frame that holds all points plus a margin in pixels."""
        probe = cls((0, 0, 0), 0, 0, ppm)
        xs = [probe.right.dot(Vector(p)) for p in points]
        ys = [probe.up.dot(Vector(p)) for p in points]
        centre = probe.right * (min(xs) + max(xs)) / 2 + probe.up * (min(ys) + max(ys)) / 2
        size = [2 * round(((max(v) - min(v)) * ppm + 2 * margin) / 2) for v in (xs, ys)]
        return cls(centre, *size, ppm)

    def pixel(self, point):
        """Pixel position of a point, from the image's top-left."""
        d = Vector(point) - self.centre
        return (self.width / 2 + self.right.dot(d) * self.ppm, self.height / 2 - self.up.dot(d) * self.ppm)

    def depth(self, point):
        """Larger is nearer to the camera."""
        return self.towards.dot(Vector(point))

    def apply(self, scene):
        cam = scene.camera
        if cam is None:
            cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
            scene.collection.objects.link(cam)
            scene.camera = cam
        cam.data.type, cam.data.clip_end = 'ORTHO', 2 * CAMERA_DISTANCE
        cam.data.ortho_scale = max(self.width, self.height) / self.ppm
        cam.rotation_mode = 'QUATERNION'
        cam.rotation_quaternion = self.rotation
        cam.location = self.centre + self.towards * CAMERA_DISTANCE
        scene.render.resolution_x, scene.render.resolution_y = self.width, self.height


def setup_render(scene, samples):
    """Cycles on the CPU with a transparent background, so every machine gives the same image."""
    r = scene.render
    r.engine = 'CYCLES'
    r.film_transparent = True
    r.resolution_percentage = 100
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
    r.image_settings.compression = 100
    c = scene.cycles
    c.device, c.samples, c.use_denoising, c.seed = 'CPU', samples, True, 0
    c.max_bounces = 4
    scene.view_settings.view_transform = 'Standard'  # AgX greys the tier colours


def add_lights(scene):
    """A soft sun from almost straight above, a shadowless fill and an even sky.

    The steep sun keeps every shadow close to its machine, so it neither
    climbs a wall nor leaves the floor, whatever slot the machine stands in.
    """
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.93, 0.96, 1.0, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
    scene.world = world
    for name, towards, strength, angle, shadow in (
            ("Key", (0.05, -0.3, 1.0), 1.5, 25, True),
            ("Fill", (0.35, -1.0, 0.35), 0.9, 10, False)):
        light = bpy.data.lights.new(name, 'SUN')
        light.energy, light.angle, light.use_shadow = strength, np.radians(angle), shadow
        ob = bpy.data.objects.new(name, light)
        ob.rotation_euler = Vector(towards).to_track_quat('Z', 'Y').to_euler()
        scene.collection.objects.link(ob)


def render_pixels(scene, path):
    """Renders to path and returns the pixels, top row first."""
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1]


def save_pixels(px, path):
    """Writes a small PNG.

    Colours are rounded to steps of COLOUR_STEP out of 255, which the eye does
    not see but which removes the render's last noise and about a third of the
    file. Each row takes the PNG filter that leaves the smallest values.
    """
    h, w = px.shape[:2]
    data = np.rint(px * 255).astype(np.int16)
    data[..., :3] = np.minimum((data[..., :3] + COLOUR_STEP // 2) // COLOUR_STEP * COLOUR_STEP, 255)
    data[data[..., 3] == 0] = 0
    left, above = np.zeros_like(data), np.zeros_like(data)
    left[:, 1:], above[1:] = data[:, :-1], data[:-1]
    corner = np.zeros_like(data)
    corner[1:, 1:] = data[:-1, :-1]
    guess = left + above - corner
    off_left, off_above, off_corner = abs(guess - left), abs(guess - above), abs(guess - corner)
    paeth = np.where((off_left <= off_above) & (off_left <= off_corner), left,
                     np.where(off_above <= off_corner, above, corner))
    filtered = np.stack([data - p for p in (0, left, above, (left + above) // 2, paeth)]).astype(np.uint8)
    cost = np.minimum(filtered, 256 - filtered.astype(np.int16)).sum(axis=(2, 3))
    best = cost.argmin(axis=0)
    rows = b"".join(bytes([best[y]]) + filtered[best[y], y].tobytes() for y in range(h))

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                + chunk(b"sRGB", b"\0") + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))
