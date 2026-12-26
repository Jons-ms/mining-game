"""The chip machine and the new places of the storage and the multi-machine (the owner's decision of 24.12.2026).

    python3 docs/lab/mockups/chip/chip.py          (Pillow, numpy and git with the commit BEFORE)

From the pictures of the commit BEFORE it makes
  assets/lab/building.png, building-f1..f3.png  workshop: ... firmware, CHIP, multi-machine, table; basement: ... vault, STORAGE, lift
  assets/lab/multi.png, store.png, fund.png, meter.png, vault.png   the layers of what has moved, cut anew (PLACES)
  assets/lab/chip.png, chip-multi.png           the layer of the chip machine at work (CHIP); without it the machine stands switched off
and beside this file on.png: the machine at work, as the owner chose it.
"""
import io
import math
import os
import subprocess
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', '..', '..', '..', 'assets', 'lab', '')
BEFORE = 'f3d8f0548af296db9978523cff344460e021887b'
# The layers of BEFORE: x, y, w, h of a tile. A strip is the base picture and what moves in 3 frames.
LAYERS = {'multi': (410, 531, 190, 134), 'store': (600, 545, 169, 120), 'fund': (377, 665, 93, 150), 'meter': (470, 665, 120, 143), 'vault': (590, 665, 167, 125)}
FRAMES = (0, 1, 2, 3)

# The same layers now (the tiles of assets/lab/layout.json and lab.js).
PLACES = {'multi': (502, 531, 190, 134), 'store': (661, 698, 92, 86), 'fund': (287, 665, 93, 150), 'meter': (380, 665, 120, 143), 'vault': (500, 665, 167, 125)}

CHIP = (414, 544, 214, 124)   # the chip machine and its light
CUT, BAY = 476, 92              # the bay of the chip machine opens at CUT; the multi-machine and the table move right by BAY
TOP, HIGH = 536, 136            # the workshop in the picture
CELLAR, DEEP_TO = 655, 800      # the basement in the picture
SHIFT, SHELF_X = 90, 662        # bare wall that leaves the basement between the barrels and the generator; the bay of the storage
SHELF = (668, 577, 76, 76)      # the shelf in BEFORE; in the basement it stands at (669, 706)


def before(name):
    data = subprocess.run(['git', 'show', f'{BEFORE}:assets/lab/{name}.png'], cwd=HERE, stdout=subprocess.PIPE, check=True).stdout
    return Image.open(io.BytesIO(data)).convert('RGBA')


BUILDING = [before('building')] + [before(f'building-f{f}') for f in FRAMES[1:]]
STRIPS = {name: before(name) for name in LAYERS}


def old(on=(), f=0):
    """The building of BEFORE as the game showed it: with the layers `on`, in frame f."""
    image = BUILDING[0].copy()
    if f:
        image.alpha_composite(BUILDING[f])
    for name in on:
        x, y, w, h = LAYERS[name]
        for tile in sorted({0, f}):
            image.alpha_composite(STRIPS[name].crop((tile * w, 0, tile * w + w, h)), (x, y))
    return np.asarray(image.convert('RGB')).astype(float)


EMPTY = old()
A = EMPTY[TOP:TOP + HIGH]


def blur(a, size):
    bands = [Image.fromarray(np.clip(a[..., c], 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(size)) for c in range(3)]
    return np.stack([np.asarray(band).astype(float) for band in bands], -1)


def screen(a, b):
    return 255 - (255 - np.clip(a, 0, 255)) * (255 - np.clip(b, 0, 255)) / 255


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ---- The workshop: what the lamps on the ceiling do to the wall (fitted to the old picture) ----

LAMPS = np.array([62, 154, 246, 338, 430, 522, 614, 706], float)
COLOURS = np.array([A[14, int(x)] for x in LAMPS]) / 255
WHITE = np.array([236, 231, 255]) / 255


def light(xs, lamps, colours):
    y = np.arange(HIGH)[:, None, None]
    d = np.abs(np.asarray(xs, float)[None, :, None] - np.asarray(lamps, float)[None, None])
    fall = np.exp(-np.power(np.maximum(d / (51.986 - .13 * y), 1e-9), 2.308)) * (1 + .261 * y / 100)
    return np.array([8.11, 1.372, 67.037]) * (1 - .164 * y / 100) + (fall @ np.asarray(colours)) * np.array([100.82, 88.21, 131.343])


def bay_of(lamp):
    """What the new bay changes in the workshop: the light on the old columns and the bare wall of the bay. `lamp`: 0 to 1."""
    lamps = np.concatenate([LAMPS[:5], [522], LAMPS[5:7] + BAY])
    colours = np.concatenate([COLOURS[:5], [WHITE * lamp], COLOURS[5:7]])
    xs = np.arange(16, 752)
    now = light(xs, lamps, colours)
    was = light(np.where(xs < CUT, xs, xs - BAY), LAMPS, COLOURS)
    ratio = np.clip(now / was, .6, 1.6)
    rows = np.mean([A[:, x] / light([x], LAMPS, COLOURS)[:, 0] for x in (478, 479, 384)], 0)  # the lines of the wall, from clean columns
    wall = (now * rows[:, None])[:, CUT - 16:CUT - 16 + BAY]

    def seam(x, y0, y1, dark, bright):
        wall[y0:y1, x - CUT] *= dark
        wall[y0:y1, x - CUT + 1] *= bright
    for x in (508, 549):
        seam(x, 21, 98, (.62, .58, .77), (1.25, 1.28, 1.14))
    seam(552, 21, 51, (.51, .46, .66), (1.16, 1.2, 1.06))
    for x, y in ((502, 28), (502, 74), (513, 28), (544, 28), (544, 74), (555, 28), (513, 74)):
        wall[y, x - CUT] *= (1.5, 1.55, 1.3)
    # The ceiling and the slab under the floor keep the light of their own.
    t = ((np.arange(BAY) + .5) / BAY)[None, :, None]
    between = A[:, CUT - 1][:, None] * (1 - t) + A[:, CUT][:, None] * t
    wall[:12] = between[:12]
    for x in (490, 514, 538):
        between[117:123, x - CUT] *= .66
    wall[117:] = between[117:]
    spill = 1 + lamp * np.array([.42, .40, .24]) * np.exp(-((xs - 522) / 34) ** 2)[:, None]
    ratio[:12], ratio[117:] = 1, spill
    wall[117:] *= spill[CUT - 16:CUT - 16 + BAY]
    # No edge where the new wall meets the old one.
    left, right = (A[:, CUT - 3:CUT] * ratio[:, CUT - 19:CUT - 16]).mean(1), (A[:, CUT:CUT + 3] * ratio[:, CUT - 16 + BAY:CUT - 13 + BAY]).mean(1)

    def smooth(q):
        return np.stack([np.convolve(np.pad(q[:, c], 4, mode='edge'), np.ones(9) / 9, 'valid') for c in range(3)], 1)
    for edge, meet, step in ((left, wall[:, :3].mean(1), 1), (right, wall[:, -3:].mean(1), -1)):
        q = smooth(np.clip(edge[12:117] / meet[12:117], .8, 1.25))
        for n in range(24):
            wall[12:117, n if step > 0 else BAY - 1 - n] *= 1 + (q - 1) * ease(1 - (n + .5) / 24)
    tube, holder = np.array([70, 62, 128]) * (1 - lamp) + np.array([244, 240, 255]) * lamp, (46, 38, 98)
    glow = np.zeros((HIGH, 736, 3))
    glow[14:16, 494 - 16:550 - 16] = np.array([210, 200, 255]) * lamp

    def lamps_on(workshop):
        workshop = screen(workshop, blur(glow, 2.2) * .9)
        workshop[12:14, 492 - 16:552 - 16], workshop[14:16, 494 - 16:550 - 16] = holder, tube
        return workshop
    return ratio, wall, lamps_on


# ---- The machine: 84 x 78 pixels on a sheet with 10 pixels around ----

LINE = '#140E39'
PALE, DEEP = ('#7468BE', '#A79BE2', '#D8D0FA', '#FFFFFF'), ('#2F246B', '#423686', '#5B4DB0', '#8373E4')
STOPS = ('#FF4FA8', '#B46CFF', '#5B8CFF', '#3FE0FF', '#4ADE80', '#FFD24A', '#FF7E5C', '#FF4FA8')
CX, CY, RX, RY = 36, 43, 22, 7  # the plate
STEPS = 14                      # frames of one turn of the rainbow


def rgb(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float) if isinstance(c, str) else np.array(c, float)


def mix(a, b, t):
    return rgb(a) * (1 - t) + rgb(b) * t


def rainbow(t):
    t = (t % 1) * (len(STOPS) - 1)
    return mix(STOPS[int(t)], STOPS[int(t) + 1], t - int(t))


class Pic:
    """A picture, its mask and the light it gives (`lit`)."""
    def __init__(self, w=104, h=100):
        self.a, self.m = np.zeros((h, w, 3)), np.zeros((h, w))
        self.light, self.shines = np.zeros((h, w, 3)), np.zeros((h, w), bool)

    def p(self, x, y, c, a=1., lit=0.):
        x, y, c = x + 10, y + 10, rgb(c)
        self.a[y, x] = self.a[y, x] * (1 - a) + c * a if self.m[y, x] else c
        self.m[y, x] = max(self.m[y, x], a)
        if lit:
            self.light[y, x], self.shines[y, x] = c * lit, True
        elif a >= 1:
            self.light[y, x], self.shines[y, x] = 0, False

    def r(self, x, y, w, h, c, a=1., lit=0.):
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.p(i, j, c, a, lit)

    def box(self, x, y, w, h, face, high, low):
        self.r(x, y, w, h, LINE)
        self.r(x + 1, y + 1, w - 2, h - 2, face)
        self.r(x + 1, y + 1, w - 2, 1, high)
        self.r(x + 1, y + 1, 1, h - 2, high)
        self.r(x + w - 2, y + 2, 1, h - 3, low)
        self.r(x + 2, y + h - 2, w - 3, 1, low)

    def tube(self, x, y, w, h, shades):
        """A round body, the light comes from the left."""
        self.r(x, y, w, h, LINE)
        for i in range(w - 2):
            t = i / (w - 3)
            tone = [v for start, v in ((0, 1), (.12, 2), (.3, 3), (.45, 2), (.7, 1), (.88, 0)) if t >= start][-1]
            self.r(x + 1 + i, y + 1, 1, h - 2, shades[tone])


def chip(g, x, y, ready):
    for i in range(3):
        for dx, dy in ((-1, 1 + i * 3), (9, 1 + i * 3), (1 + i * 3, -1), (1 + i * 3, 9)):
            g.p(x + dx, y + dy, '#FFD752')
    g.r(x, y, 9, 8, '#4C457E')
    g.r(x, y, 9, 1, '#7D74C0')
    g.r(x, y + 8, 9, 1, '#332F56')
    g.r(x + 2, y + 2, 5, 5, '#120D33')
    g.r(x + 3, y + 3, 3, 3, '#FFFFFF' if ready else '#3A336A', lit=.9 * ready)


def machine(f=0, work=True):
    """The machine in step f of STEPS. Without `work` there are no sparks and no beam."""
    g, u = Pic(), f / STEPS
    # The base, the belt with chips behind glass, a drawer.
    g.box(2, 57, 80, 19, DEEP[1], DEEP[2], DEEP[0])
    g.r(1, 55, 82, 3, LINE)
    g.r(2, 55, 80, 1, '#FFFFFF', lit=.35)
    g.r(2, 56, 80, 1, PALE[1])
    for i in range(78):
        g.p(3 + i, 58, rainbow(i / 78 - u), lit=.55)
    g.r(6, 61, 50, 13, LINE)
    g.r(7, 62, 48, 11, '#0C0826')
    g.r(7, 71, 48, 2, '#3F3191')
    for i in range(48):
        if (i - f) % 4 == 0:
            g.p(7 + i, 71, PALE[1])
    sheets = (g.a, g.m, g.light, g.shines)
    kept = [sheet.copy() for sheet in sheets]
    for n in range(-1, 4):
        chip(g, 9 + n * 14 + f, 62, 9 + n * 14 + f >= 20)
    for sheet, was in zip(sheets, kept):  # nothing leaves the window
        sheet[:, :17], sheet[:, 65:] = was[:, :17], was[:, 65:]
    g.r(6, 61, 50, 1, LINE)
    g.r(7, 60, 48, 1, DEEP[2])
    g.box(59, 61, 20, 12, DEEP[0], '#5B4DB0', '#201750')
    g.r(65, 65, 8, 1, PALE[1])
    g.r(63, 69, 2, 1, '#4ADE80', lit=.6)
    g.r(67, 69, 2, 1, '#4ADE80' if f % 4 < 2 else '#1C5B40', lit=.5)
    # Blank plates in the cassette.
    g.box(4, 18, 7, 4, PALE[1], PALE[2], PALE[0])
    g.box(0, 21, 15, 35, DEEP[2], DEEP[3], DEEP[1])
    g.r(2, 24, 11, 29, LINE)
    g.r(3, 25, 9, 27, '#0D0A2B')
    for i in range(9):
        for x in range(9):
            g.p(3 + x, 26 + i * 3, rainbow(x / 14 + i * .09 - u), lit=.4)
        g.r(3, 27 + i * 3, 9, 1, '#2F246B')
    g.r(3, 25, 1, 27, '#FFFFFF', .3)
    # The tower: the plate on its screen, the progress, five lamps in the colours of the other machines.
    g.box(62, 3, 20, 53, PALE[1], PALE[3], PALE[0])
    g.r(64, 8, 16, 16, LINE)
    g.r(65, 9, 14, 14, '#0A1030')
    for y in range(-6, 7):
        for x in range(-6, 7):
            q = math.hypot(x, y)
            if q < 6.3:
                g.p(72 + x, 16 + y, '#15305E')
            if q < 5.4 and x % 2 == 0 and y % 2 == 0:
                ready = (y + 6) / 2 * 7 + (x + 6) / 2 < 27 + f // 2
                g.p(72 + x, 16 + y, '#7CF4FF' if ready else '#2B5C92', lit=.55 * ready)
    g.r(65, 26, 14, 3, LINE)
    for i in range(12):
        ready = i < 5 + f // 2
        g.p(66 + i, 27, rainbow(i / 13) if ready else '#2F246B', lit=.5 * ready)
    for i, colour in enumerate(('#FF4FA8', '#3FE0FF', '#FBBF24', '#4ADE80', '#8B6CFF')):
        g.r(65 + i * 3, 32, 2, 2, colour, lit=.55)
        g.r(65 + i * 3, 34, 2, 1, PALE[0])
    for i in range(4):
        g.r(65, 39 + i * 3, 14, 1, PALE[0])
        g.r(65, 40 + i * 3, 14, 1, PALE[2])
    # The arm, the cooling pipe, the optics.
    g.box(47, 2, 16, 9, PALE[1], PALE[2], PALE[0])
    g.r(51, 5, 9, 1, PALE[0])
    g.r(51, 7, 9, 1, PALE[0])
    g.r(46, 14, 17, 3, LINE)
    g.r(46, 15, 17, 1, '#3FE0FF', lit=.3)
    g.r(52, 14, 3, 3, LINE)
    g.r(53, 14, 1, 3, PALE[1])
    g.tube(CX - 6, -3, 13, 4, DEEP)
    g.tube(CX - 12, 0, 25, 14, PALE)
    for y in range(-5, 6):
        for x in range(-5, 6):
            q = math.hypot(x, y)
            if q < 2.9:
                g.p(CX + x, 6 + y, '#FFFFFF', lit=1)
            elif q < 4.4:
                g.p(CX + x, 6 + y, rainbow(math.atan2(y, x) / 2 / math.pi + u), lit=.8)
            elif q < 5.4:
                g.p(CX + x, 6 + y, LINE)
    for y in (3, 5, 7, 9):
        g.r(CX - 10, y, 3, 1, PALE[0])
        g.r(CX + 8, y, 3, 1, DEEP[2])
    g.tube(CX - 10, 13, 21, 4, DEEP)
    g.tube(CX - 8, 16, 17, 5, PALE)
    g.r(CX - 7, 18, 15, 1, '#3FE0FF', .6, lit=.25)
    g.tube(CX - 10, 20, 21, 4, DEEP)
    for j, w in enumerate((15, 15, 13, 11, 9)):
        g.r(CX - w // 2, 24 + j, w, 1, LINE)
        for i in range(w - 2):
            t = i / (w - 3)
            g.p(CX - w // 2 + 1 + i, 24 + j, PALE[1 if t < .18 else 3 if .3 < t < .46 else 2 if t < .66 else 0])
    g.r(CX - 3, 29, 7, 2, LINE)
    g.r(CX - 2, 29, 5, 1, '#FFFFFF', lit=1)
    # The table and the plate on it: the far rows are printed already.
    g.box(19, 53, 35, 4, DEEP[1], DEEP[3], DEEP[0])
    g.r(26, 50, 21, 4, LINE)
    g.r(27, 50, 19, 3, DEEP[2])
    g.r(27, 52, 19, 1, DEEP[3])
    for y in range(-RY - 1, RY + 4):
        for x in range(-RX - 1, RX + 2):
            def oval(down, more):
                return math.hypot(x / (RX + more), (y - down) / (RY + more))
            at, colour = (CX + x, CY + y), rainbow(x / 52 + y / 26 + .62 - u)
            row, gap = divmod(y + RY, 3)
            column, line = divmod(x + RX, 4)
            if oval(0, .4) <= 1:
                printed = row < 2 or (row == 2 and column < 5)
                if math.hypot(x / (RX - 1.1), y / (RY - .3)) > 1:
                    g.p(*at, mix(colour, '#FFFFFF', .6), lit=.3)
                elif line == 0 or gap == 2:
                    g.p(*at, mix(colour, '#22184F', .55))
                elif printed:
                    g.p(*at, mix(colour, '#FFFFFF', .34 if gap == 0 else .12), lit=.42)
                else:
                    g.p(*at, mix(colour, '#1A1246', .40), lit=.08)
            elif min(oval(1, .4), oval(2, .4)) <= 1:
                g.p(*at, '#EFEAFF' if x < -8 else '#B9ADF2' if x < 9 else '#8373E4')
            elif min(oval(0, 1.4), oval(2, 1.4)) <= 1:
                g.p(*at, LINE)
    g.r(13, 41, 3, 3, LINE)
    g.r(13, 42, 2, 1, '#FFFFFF')
    if work:
        for sparks in (((-5, -4), (4, -6), (6, -2), (-3, -8), (-7, -1), (2, -3), (5, -9)), ((-4, -6), (6, -5), (3, -9), (-6, -3), (5, -3), (-3, -3), (4, -7))):
            x, y = sparks[f % 7]
            g.p(CX + x, CY + y, '#FFFFFF', lit=1)
    return g


def stand(workshop, f, work):
    """The machine on the floor of its bay. At work it shines; switched off it is grey and only its shape is seen."""
    g, out = machine(f, work), workshop.copy()
    h, w = g.m.shape
    place = (slice(31, 31 + h), slice(522 - 16 - 52, 522 - 16 - 52 + w))
    down = (np.clip(np.arange(h) - 10, 0, 76) / 76)[:, None, None]
    body, mask = g.a * np.array([.93, .89, 1.]) * (1.03 - .30 * down), np.zeros(out.shape[:2] + (1,))
    if work:
        body = np.where(g.shines[..., None], g.a, body)
    else:
        grey = g.a.mean(-1, keepdims=True)
        dull = (grey + (g.a - grey) * .55) * .34 + np.array([14, 10, 36])
        body = np.where(g.shines[..., None], dull, body * np.array([.50, .49, .60]) + np.array([6, 4, 18]))
    mask[place] = g.m[..., None]
    shade = blur(np.repeat(mask, 3, 2) * 255, 2.5)[..., :1] / 255
    whole = np.zeros_like(out)
    whole[place] = body
    out = out * (1 - .38 * shade) * (1 - mask) + whole * mask
    if not work:
        return out
    beam, pulse = np.zeros_like(out), .82 + .18 * math.cos(4 * math.pi * f / STEPS)
    for y in range(30, CY + 1):
        t = (y - 30) / (CY - 30)
        half = 2.3 * (1 - t) + 3.7 * t
        for x in range(-6, 7):
            q = abs(x) / half
            if q <= 1:
                colour = mix('#FF6FC0', '#6FEBFF', (x / half + 1) / 2) * (1 - q) ** .6 * (.55 + .2 * t) + 255 * max(0, 1 - q * 2.6)
                beam[41 + y, 522 - 16 - 42 + CX + x] = np.clip(colour, 0, 255) * pulse
    out = screen(out, beam)
    glow = np.zeros_like(out)
    glow[place] = g.light
    glow = np.maximum(glow, beam * .8)
    return screen(out, blur(glow, 1.4) * .55 + blur(glow, 4) * .75 + blur(glow, 10) * .75)


# ---- The basement ----

def storage_bay():
    """The wall for the storage: the bricks of the wall that has left, under a violet lamp."""
    wall = EMPTY[CELLAR:DEEP_TO, 162:162 + SHIFT]

    def smooth(a, s):
        k = np.exp(-np.arange(-3 * s, 3 * s + 1) ** 2 / (2 * s * s))
        a = np.pad(a, ((3 * s, 3 * s), (3 * s, 3 * s), (0, 0)), mode='edge')
        for axis in (0, 1):
            a = np.apply_along_axis(lambda v: np.convolve(v, k / k.sum(), 'valid'), axis, a)
        return a
    bricks = wall[17:127] / np.maximum(smooth(wall[17:127], 9), 4)
    violet = np.median(EMPTY[CELLAR + 17:CELLAR + 127, 257:345], 1)
    violet[62:] = violet[61] * (1 - .0055 * np.arange(1, 49))[:, None]
    violet = smooth(violet[:, None], 8)
    warm = smooth(EMPTY[CELLAR + 17:CELLAR + 127, 736:751], 8).mean(1)[:, None]
    x = (np.arange(SHIFT) - 45) / 45
    bell, left = np.exp(-(x / .95) ** 2)[None, :, None], np.clip((-.35 - x) / .65, 0, 1)[None, :, None] ** 1.2
    bay = np.repeat(EMPTY[CELLAR:DEEP_TO, 745:751].mean(1)[:, None], SHIFT, 1)
    bay[17:127] = bricks * (violet * (.42 + .58 * bell) * (1 - left) + warm * left)
    slab = EMPTY[CELLAR + 128:CELLAR + 135, 740:750].mean((0, 1)) * np.array([.95, .85, 1.35])
    bay[128:135] = wall[128:135] / wall[128:135].mean((0, 1)) * slab
    bay[127] = np.array([84, 66, 170]) * (.75 + .25 * bell[0])
    glow, tube = np.zeros_like(bay), (180, 152, 250)
    glow[19:21, 14:76] = tube
    bay[17:19, 12:78] = (30, 20, 70)
    bay = screen(bay, blur(glow, 2.2) * .8)
    bay[19:21, 14:76] = tube
    # No edge towards the vault.
    for a, b in ((17, 127), (127, 135)):
        edge, meet = EMPTY[CELLAR + a:CELLAR + b, 746:752].mean(1)[:, None], bay[a:b, :6].mean(1)[:, None]
        if b - a > 20:
            edge, meet = smooth(edge, 5), smooth(meet, 5)
        fade = ease(1 - (np.arange(34) + .5) / 34)[None, :, None]
        bay[a:b, :34] *= 1 + (np.clip(edge / np.maximum(meet, 1), .4, 2.5) - 1) * fade
    bay[:17] = EMPTY[CELLAR:CELLAR + 17, 745][:, None]
    return bay


STORAGE = storage_bay()


# ---- The whole building ----

def floors(on=(), f=0, work=False, lamp=.16, bays={}):
    """The new building with the layers `on` of the old one, in frame f. The machine is switched off unless it is at `work`."""
    if lamp not in bays:
        bays[lamp] = bay_of(lamp)
    ratio, wall, lamps_on = bays[lamp]
    was, out = old(on, f), old((), f)
    # The workshop: the bay of the chip machine, then the multi-machine and the table.
    bare, shop = out[TOP:TOP + HIGH].copy(), old([name for name in on if name == 'multi'], f)[TOP:TOP + HIGH]
    new = np.concatenate([bare[:, 16:CUT], wall, shop[:, CUT:752 - BAY]], 1) * ratio
    new[:, CUT - 16:CUT - 16 + BAY] = wall + shop[:, CUT - BAY:CUT] - bare[:, CUT - BAY:CUT]  # with the light of the multi-machine
    new = stand(lamps_on(new), f, work)
    side = ease((np.arange(16, 752) - 640) / 80)[None, :, None]  # under the floor the light from outside stays at the outer wall
    new[124:132] = new[124:132] * (1 - side) + bare[124:132, 16:752] * side
    out[TOP + 8:TOP + 132, 16:752] = new[8:132]
    # The small box on the wall no longer fits beside the lift.
    box = slice(598, 620)
    out[box, 745:752] = out[box, 744:745] * (out[590:596, 745:752].mean(0) / out[590:596, 744:745].mean(0))
    # The basement: the bare wall leaves, everything up to the vault moves left by SHIFT.
    start = CELLAR + 13
    for x in range(134, SHELF_X):
        stays, comes = was[start:DEEP_TO, x], was[start:DEEP_TO, x + SHIFT]
        t = ease((x - 134) / 30)
        out[start:DEEP_TO, x] = stays * (1 - t) + comes * t
        out[start + 4:start + 8, x] = (stays if x < 148 else comes)[4:8]
    out[start:CELLAR + 135, SHELF_X:752] = STORAGE[13:135]
    for rows in (slice(TOP + 12, TOP + 124), slice(start, CELLAR + 135)):  # the last columns before the lift
        out[rows, 752:754] = out[rows, 751:752]
    if 'vault' in on:
        out[start:CELLAR + 135, SHELF_X:SHELF_X + 5] += (was - EMPTY)[start:CELLAR + 135, SHELF_X + SHIFT:SHELF_X + SHIFT + 5]
    # The storage beside the lift, with a soft shadow on the bricks.
    x, y, w, h = SHELF
    mask = np.zeros(out.shape)
    mask[706:706 + h, 669:669 + w] = 255
    room = (slice(CELLAR + 17, 782), slice(655, 752))
    out[room] *= 1 - .35 * blur(mask, 3)[room] / 255
    if 'store' in on:
        glow = (old(['store'], f) - old([], f))[y - 8:y + h, 660:752]
        out[698:706 + h, 661:753] += glow
    out[706:706 + h, 669:669 + w] = was[y:y + h, x:x + w]
    return np.clip(out, 0, 255).round().astype('uint8')


def moves(a, b):
    """What differs in b, on nothing."""
    seen = (a != b).any(2)[..., None]
    return Image.fromarray(np.dstack([b * seen, seen * 255]).astype('uint8'))


def save():
    rest = floors()
    Image.fromarray(rest).save(ART + 'building.png', optimize=True)
    for f in FRAMES[1:]:
        moves(rest, floors((), f)).save(f'{ART}building-f{f}.png', optimize=True)
    for name, (x, y, w, h) in PLACES.items():
        strip, shown = Image.new('RGBA', (w * 4, h)), floors((name,))
        for f in FRAMES:
            # On the page the first tile stays under the others and covers what moves in the building behind it.
            under = np.where((shown != rest).any(2)[..., None], shown, floors((), f)) if f else rest
            tile = moves(under, floors((name,), f))
            strip.paste(tile.crop((x, y, x + w, y + h)), (f * w, 0))
        strip.save(f'{ART}{name}.png', optimize=True)
    # The chip machine at work: chip.png, and chip-multi.png for a workshop with the multi-machine, whose light reaches it.
    x, y, w, h = CHIP
    for on, file in (((), 'chip'), (('multi',), 'chip-multi')):
        strip, dark = Image.new('RGBA', (w * 4, h)), floors(on)
        works = floors(on, 0, work=True, lamp=1)
        for f in FRAMES:
            under = np.where((works != dark).any(2)[..., None], works, floors(on, f)) if f else dark
            strip.paste(moves(under, floors(on, f, work=True, lamp=1)).crop((x, y, x + w, y + h)), (f * w, 0))
        strip.save(f'{ART}{file}.png', optimize=True)
    Image.fromarray(floors(LAYERS, 0, work=True, lamp=1)[542:666, 434:610]).save(os.path.join(HERE, 'on.png'), optimize=True)


if __name__ == '__main__':
    save()
