"""Floor and wall surfaces of the four gyms, as shader materials.

Every style is a function that takes a Shader and colours it. Coordinates are
metres on the surface: u runs along it, v runs up a wall or back along a floor.
Colours are linear values, not sRGB.
"""
import bpy


class Shader:
    """Short names for the shader nodes the styles use."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.bsdf = self.tree.nodes["Principled BSDF"]
        self.bsdf.inputs["Roughness"].default_value = 0.8
        self.bsdf.inputs["Specular IOR Level"].default_value = 0.2
        self.uv = self.node("ShaderNodeUVMap").outputs["UV"]
        axes = self.node("ShaderNodeSeparateXYZ", Vector=self.uv).outputs
        self.u, self.v = axes["X"], axes["Y"]

    def node(self, kind, **inputs):
        n = self.tree.nodes.new(kind)
        for key, value in inputs.items():
            self.set(n.inputs[key.replace("_", " ")], value)
        return n

    def set(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = (*value, 1) if isinstance(value, tuple) and len(value) == 3 else value

    def math(self, operation, *values):
        n = self.tree.nodes.new("ShaderNodeMath")
        n.operation = operation
        for socket, value in zip(n.inputs, values):
            self.set(socket, value)
        return n.outputs[0]

    def mix(self, factor, a, b):
        """a where factor is 0, b where it is 1."""
        n = self.tree.nodes.new("ShaderNodeMix")
        n.data_type = 'RGBA'
        sockets = {s.identifier: s for s in n.inputs}
        for key, value in (("Factor_Float", factor), ("A_Color", a), ("B_Color", b)):
            self.set(sockets[key], value)
        return next(s for s in n.outputs if s.identifier == "Result_Color")

    def stretched(self, su, sv):
        """The coordinates scaled per axis, for grain that runs one way."""
        n = self.node("ShaderNodeCombineXYZ", X=self.math('MULTIPLY', self.u, su), Y=self.math('MULTIPLY', self.v, sv))
        return n.outputs[0]

    def noise(self, low, high, scale, detail=2.0, vector=None, at=(0.35, 0.65)):
        n = self.node("ShaderNodeTexNoise", Vector=vector or self.uv, Scale=scale, Detail=detail)
        ramp = self.node("ShaderNodeValToRGB", Fac=n.outputs[0])
        for stop, position, col in zip(ramp.color_ramp.elements, at, (low, high)):
            stop.position, stop.color = position, (*col, 1)
        return ramp.outputs["Color"]

    def bricks(self, a, b, joint, width, height, gap, offset=0.5):
        n = self.node("ShaderNodeTexBrick", Vector=self.uv, Color1=a, Color2=b, Mortar=joint, Scale=1.0,
                      Mortar_Size=gap, Mortar_Smooth=0.1, Brick_Width=width, Row_Height=height)
        n.offset = offset
        return n.outputs["Color"]

    def band(self, value, low, high):
        """1 where low < value < high."""
        return self.math('MULTIPLY', self.math('GREATER_THAN', value, low), self.math('LESS_THAN', value, high))

    def repeat(self, value, period):
        """The position inside a repeating period, 0 to 1."""
        return self.math('FRACT', self.math('DIVIDE', value, period))

    def sheen(self, base, light, period, low, high, strength):
        """A diagonal highlight across glass and mirrors."""
        slant = self.repeat(self.math('ADD', self.u, self.math('MULTIPLY', self.v, 0.6)), period)
        wide = self.math('MULTIPLY', self.band(slant, low, high), strength)
        thin = self.math('MULTIPLY', self.band(slant, high + 0.04, high + 0.08), strength)
        return self.mix(self.math('ADD', wide, thin), base, light)

    def glow(self, colour, strength):
        self.set(self.bsdf.inputs["Emission Color"], colour)
        self.bsdf.inputs["Emission Strength"].default_value = strength

    def colour(self, value):
        self.set(self.bsdf.inputs["Base Color"], value)
        return self.mat


def grey(v):
    return (v, v, v * 1.04)


def shade(colour, factor):
    return tuple(c * factor for c in colour)


def flecked(s, base, fleck, scale=14, amount=0.68):
    return s.noise(base, fleck, scale, 0.0, at=(amount, amount + 0.03))


def planks(s, light, dark, joint, length=1.8, width=0.2, gap=0.006):
    boards = s.bricks(light, dark, joint, length, width, gap, offset=0.37)
    grain = s.noise((0.78, 0.78, 0.78), (1.0, 1.0, 1.0), 2.0, 3.0, s.stretched(0.8, 9.0), (0.3, 0.7))
    return s.colour(product(s, boards, grain))


def product(s, a, b):
    n = s.tree.nodes.new("ShaderNodeVectorMath")
    n.operation = 'MULTIPLY'
    s.set(n.inputs[0], a)
    s.set(n.inputs[1], b)
    return n.outputs[0]


# --- floors ---

def concrete(s):
    slab = s.noise(grey(0.185), grey(0.225), 1.3)
    return s.colour(s.bricks(slab, slab, grey(0.12), 3.0, 3.45, 0.012, offset=0.0))


def rubber_mat(s):
    tile = flecked(s, grey(0.085), grey(0.15))
    return s.colour(s.bricks(tile, tile, grey(0.035), 1.0, 1.0, 0.014, offset=0.0))


def plywood(s):
    a, b = (0.46, 0.29, 0.15), (0.39, 0.24, 0.12)
    sheets = s.bricks(a, b, (0.13, 0.075, 0.035), 2.0, 1.15, 0.01)
    grain = s.noise((0.80, 0.78, 0.74), (1.0, 1.0, 1.0), 1.5, 4.0, s.stretched(0.7, 5.0), (0.3, 0.7))
    return s.colour(product(s, sheets, grain))


def rubber(s):
    tile = flecked(s, (0.095, 0.11, 0.135), (0.16, 0.24, 0.40))
    return s.colour(s.bricks(tile, tile, (0.05, 0.058, 0.07), 1.0, 1.0, 0.01, offset=0.0))


def wood(s):
    return planks(s, (0.44, 0.23, 0.10), (0.35, 0.17, 0.07), (0.12, 0.055, 0.02))


def checker_tile(s):
    n = s.node("ShaderNodeTexChecker", Vector=s.uv, Color1=(0.60, 0.61, 0.60), Color2=(0.10, 0.13, 0.17), Scale=1 / 0.6)
    return s.colour(n.outputs["Color"])


def grey_rubber(s):
    tile = flecked(s, grey(0.17), grey(0.30), 12)
    return s.colour(s.bricks(tile, tile, grey(0.10), 2.0, 2.0, 0.012, offset=0.0))


def oak(s):
    return planks(s, (0.60, 0.42, 0.25), (0.50, 0.34, 0.19), (0.25, 0.15, 0.08), 2.2, 0.26)


def turf(s):
    blades = s.noise((0.065, 0.20, 0.05), (0.10, 0.28, 0.07), 16, 2.0)
    dark = s.math('GREATER_THAN', s.repeat(s.u, 3.2), 0.5)
    return s.colour(product(s, blades, s.mix(dark, (1.0, 1.0, 1.0), (0.74, 0.78, 0.74))))


def dark_rubber(s):
    tile = flecked(s, (0.055, 0.055, 0.068), (0.20, 0.15, 0.30), 10, 0.70)
    return s.colour(s.bricks(tile, tile, (0.022, 0.022, 0.028), 2.4, 2.4, 0.016, offset=0.0))


def walnut(s):
    return planks(s, (0.20, 0.095, 0.045), (0.135, 0.06, 0.028), (0.04, 0.018, 0.008), 2.6, 0.3)


def marble(s):
    n = s.node("ShaderNodeTexNoise", Vector=s.uv, Scale=0.32, Detail=4.0, Distortion=0.35)
    vein = s.math('ABSOLUTE', s.math('SUBTRACT', n.outputs[0], 0.5))
    thin = s.math('SUBTRACT', 1.0, s.math('MINIMUM', s.math('MULTIPLY', vein, 30.0), 1.0))
    stone = s.mix(s.math('MULTIPLY', thin, 0.5), (0.60, 0.59, 0.59), (0.30, 0.29, 0.32))
    return s.colour(s.bricks(stone, stone, (0.50, 0.33, 0.12), 2.4, 2.4, 0.016, offset=0.0))


# --- walls ---

def bare_block(s):
    return s.colour(s.bricks(grey(0.20), grey(0.25), grey(0.145), 0.6, 0.31, 0.012))


def painted(s):
    low, high = (0.07, 0.19, 0.22), (0.50, 0.48, 0.42)
    blocks = s.bricks((1.0, 1.0, 1.0), (0.94, 0.94, 0.94), (0.78, 0.78, 0.78), 0.6, 0.31, 0.012)
    paint = s.mix(s.math('GREATER_THAN', s.v, 1.24), low, high)
    return s.colour(product(s, blocks, paint))


def pegboard(s):
    pitch = 0.16
    du = s.math('SUBTRACT', s.repeat(s.u, pitch), 0.5)
    dv = s.math('SUBTRACT', s.repeat(s.v, pitch), 0.5)
    r2 = s.math('ADD', s.math('MULTIPLY', du, du), s.math('MULTIPLY', dv, dv))
    board = s.bricks((0.36, 0.22, 0.115), (0.33, 0.20, 0.10), (0.12, 0.07, 0.03), 1.6, 1.6, 0.014, offset=0.0)
    return s.colour(s.mix(s.math('LESS_THAN', r2, 0.026), board, (0.07, 0.04, 0.02)))


def white(s):
    return s.colour(s.noise((0.60, 0.60, 0.585), (0.64, 0.64, 0.625), 0.8))


def brick(s):
    return s.colour(s.bricks((0.36, 0.115, 0.065), (0.25, 0.075, 0.045), (0.40, 0.33, 0.28), 0.42, 0.15, 0.011))


def glass_panels(s, base, light, joint, width, height, period, strength):
    shine = s.sheen(base, light, period, 0.30, 0.46, strength)
    s.bsdf.inputs["Roughness"].default_value = 0.45
    return s.colour(s.bricks(shine, shine, joint, width, height, 0.018, offset=0.0))


def mirror(s):
    return glass_panels(s, (0.30, 0.43, 0.50), (0.66, 0.78, 0.84), (0.10, 0.13, 0.15), 1.6, 3.4, 2.6, 0.75)


def light_grey(s):
    return s.colour(s.bricks(grey(0.46), grey(0.43), grey(0.25), 2.6, 1.3, 0.012, offset=0.0))


def brand_colour(s):
    stripe = s.band(s.v, 1.72, 1.86)
    paint = s.mix(s.math('GREATER_THAN', s.v, 1.6), (0.78, 0.17, 0.035), grey(0.46))
    return s.colour(s.mix(stripe, paint, (0.78, 0.17, 0.035)))


def mirror_wall(s):
    return glass_panels(s, (0.34, 0.46, 0.53), (0.72, 0.83, 0.88), (0.55, 0.57, 0.60), 2.6, 4.0, 4.2, 0.8)


def slat_panel(s):
    slat = s.repeat(s.u, 0.3)
    tone = s.bricks((0.25, 0.125, 0.06), (0.19, 0.09, 0.042), (0.19, 0.09, 0.042), 0.3, 9.0, 0.0, offset=0.0)
    return s.colour(s.mix(s.band(slat, 0.72, 1.01), tone, (0.028, 0.016, 0.012)))


def black_glass(s):
    return glass_panels(s, (0.018, 0.019, 0.026), (0.085, 0.09, 0.12), (0.30, 0.20, 0.08), 3.0, 5.0, 6.0, 0.8)


def neon(s):
    """Pairs of purple and cyan tubes that run along a dark wall."""
    tubes = (0, 0, 0)
    for low, colour in ((1.45, (0.50, 0.12, 1.0)), (1.75, (0.04, 0.62, 0.95)),
                        (3.15, (0.04, 0.62, 0.95)), (3.45, (0.50, 0.12, 1.0))):
        tubes = s.mix(s.band(s.v, low, low + 0.09), tubes, colour)
    s.glow(tubes, 1.0)
    return s.colour(s.bricks((0.032, 0.026, 0.055), (0.028, 0.022, 0.048), (0.014, 0.011, 0.024), 2.4, 2.4, 0.016, offset=0.0))


def plain(name, colour, glow=0.0):
    """A single colour, for trims and frames."""
    s = Shader(name)
    if glow:
        s.glow(colour, glow)
    return s.colour(colour)


FLOORS = {f.__name__: f for f in (concrete, rubber_mat, plywood, rubber, wood, checker_tile, grey_rubber, oak, turf,
                                  dark_rubber, walnut, marble)}
WALLS = {f.__name__: f for f in (bare_block, painted, pegboard, white, brick, mirror, light_grey, brand_colour,
                                 mirror_wall, slat_panel, black_glass, neon)}
