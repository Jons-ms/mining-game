"""Draws the three servers of the laboratory: assets/lab/server-1.png ... server-3.png and the server in sprites.png,
puts the card on the multi-machine (multi.png and sprites.png) and turns the fans of the big card (card-fans.png).

Run from anywhere: python3 docs/lab/mockups/servers/servers.py (needs Pillow). It reads building.png and never changes it.

A sheet, in native pixels (the game shows them at x2):
  the first 94 rows: the rack, 5 tiles of 106 x 94 - at rest, then the 4 steps of the movement (only what moves) - and the light
  that runs over this server, 15 x 15;
  then 6 rows of 45, one for each slot, 21 tiles of 62 x 45: closed, empty, worn, CRYP, Blue, Bitc (step 0),
  CRYP, Blue, Bitc of steps 1, 2 and 3 (only what moves), CRYP, Blue, Bitc at their brightest (only the light),
  the sparks of a worn card in 3 steps.
"""
import math
import os
from multiprocessing import Pool
from PIL import Image, ImageChops, ImageFilter

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..', 'assets', 'lab', '')
W, H, PAD = 90, 86, 16              # a rack and the free space around it while drawing
RACK_M, SLOT_M = 8, 10              # the glow around a rack (left, right, top) and around a slot
SLOT_W, SLOT_H = 42 + 2 * SLOT_M, 25 + 2 * SLOT_M
STEPS, COLUMNS, RUN = 4, 21, 15
RACKS = ((649, 451), (433, 451), (187, 451))
COIN = {  # main, light, dark, deep
    'cryp': ('#FF4FA8', '#FFB3DA', '#B8237A', '#4A1048'),
    'blue': ('#3FE0FF', '#C2F7FF', '#1689B8', '#0A3566'),
    'bitc': ('#FFAD3D', '#FFE3A1', '#C2701A', '#4A2A28'),
    'worn': ('#77738C', '#A5A1B8', '#4E4B60', '#24223A'),
}
CHIPS = ('cryp', 'blue', 'bitc')
KINDS = ('shut', '', 'worn') + CHIPS


def rgb(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def mix(a, b, t):
    return '#%02X%02X%02X' % tuple(round(x + (y - x) * t) for x, y in zip(rgb(a), rgb(b)))


class Pic:
    """A picture and, beside it, the light it gives (blurred later into a glow)."""
    def __init__(self):
        self.im = Image.new('RGBA', (W + PAD * 2, H + PAD * 2))
        self.li = Image.new('RGB', self.im.size)

    def p(self, x, y, c, a=1.0, lit=0.0):
        at = (x + PAD, y + PAD)
        c, old = rgb(c), self.im.getpixel(at)
        if a >= 1:
            self.im.putpixel(at, c + (255,))
        elif old[3]:
            self.im.putpixel(at, tuple(round(p + (q - p) * a) for p, q in zip(old, c)) + (old[3],))
        else:
            self.im.putpixel(at, c + (round(255 * a),))
        if lit:
            self.li.putpixel(at, tuple(round(v * lit) for v in c))
        elif a >= 1:
            self.li.putpixel(at, (0, 0, 0))

    def r(self, x, y, w, h, c, a=1.0, lit=0.0):
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.p(i, j, c, a, lit)


def fan(g, cx, cy, d, ring, blade, hub, back='#0D0A2B', turn=0.0, lit=0.5, wide=0.4):
    """A round fan with four bent blades; cx, cy is its centre pixel, d is odd."""
    size = d // 2
    for y in range(-size, size + 1):
        for x in range(-size, size + 1):
            q = math.hypot(x, y)
            if q > size + 0.35:
                continue
            if q > size - 0.65:
                g.p(cx + x, cy + y, ring, lit=lit)
            elif q < 1.2:
                g.p(cx + x, cy + y, hub, lit=lit)
            else:
                t = (math.atan2(y, x) / (2 * math.pi) * 4 + q * 0.18 + turn) % 1
                g.p(cx + x, cy + y, blade if t < wide else back)


WRENCH = ['...oo.....', '...oYo....', '....oYYo.oo', '....oYYooYo', '....oYYYYYo', '...oYYYYYo.', '..oYYYooo..', '.oYYYo.....', 'oYYYo......', 'oYYo.......', '.oo........']


def wrench(g, x, y):
    for j, line in enumerate(WRENCH):
        for i, c in enumerate(line):
            if c == 'Y':
                g.p(x + i, y + j, '#FBBF24', lit=.25)
            elif c == 'o':
                g.p(x + i, y + j, '#2A1503')


def plus(g, cx, cy):
    g.r(cx - 3, cy, 7, 1, '#A5F3FC', lit=.55)
    g.r(cx, cy - 3, 1, 7, '#A5F3FC', lit=.55)


def lock(g, cx, cy, c, hole):
    g.r(cx - 2, cy - 3, 5, 1, c)
    g.r(cx - 2, cy - 2, 1, 2, c)
    g.r(cx + 2, cy - 2, 1, 2, c)
    g.r(cx - 3, cy, 7, 5, c)
    g.r(cx, cy + 1, 1, 2, hole)


# ---- Every rack: state = what stands in the 6 slots (None: only the rack), f = the step, on = something works ----

def frame_card(g, x, y, kind, f):
    m, l, _, _ = COIN[kind]
    on = kind != 'worn'
    body, top, low, edge = ('#2B2A4E', '#5A5C94', '#1B1A38', '#0A0824') if on else ('#3A384C', '#5F5C74', '#2A2838', '#0E0C1E')
    g.r(x + 2, y, 35, 16, edge)
    g.r(x + 2, y + 1, 34, 14, body)
    g.r(x + 2, y + 1, 34, 1, top)
    g.r(x + 2, y + 14, 34, 1, low)
    g.r(x + 18, y + 3, 1, 10, m, lit=.6 * on)
    g.r(x + 18, y + 3, 1, 2, l, lit=.6 * on)
    for q in (2, 13):
        g.p(x + 3, y + q, top)
        g.p(x + 34, y + q, top)
    for cx in (x + 10, x + 27):
        fan(g, cx, y + 8, 13, m, mix('#8E9BD8', l, .35) if on else m, l if on else '#8C889F', turn=f / STEPS if on else .1, lit=.5 * on)
    g.r(x, y, 2, 18, '#C9D6FF' if on else '#8E93AE')
    g.r(x, y + 4, 1, 3, '#1B2560')
    g.r(x, y + 9, 1, 3, '#1B2560')
    for i in range(8):
        g.r(x + 8 + i * 2, y + 16, 1, 2, '#FFD752' if on else '#8A8060')


def open_frame(state, f, on):
    """Server 1: an open mining frame, the wall is seen through it."""
    g = Pic()
    light, mid, dark, line = '#86A8F5', '#4C6CC8', '#2C4596', '#0A0F3C'

    def beam(x, y, w, h):
        g.r(x, y, w, h, line)
        g.r(x + 1, y + 1, w - 2, h - 2, mid)
        if w > h:
            g.r(x + 1, y + 1, w - 2, 1, light)
        else:
            g.r(x + 1, y + 1, 1, h - 2, light)
            g.r(x + w - 2, y + 1, 1, h - 2, dark)
    g.r(4, 4, 83, 76, '#060A34', a=.34)
    for x in (0, 42, 84):
        beam(x, 0, 6, 82)
        g.r(x + 1, 82, 4, 4, line)
        g.r(x + 2, 83, 2, 2, '#7C92D8')
    for y in (0, 25, 50, 76):
        beam(0, y, 90, 5)
        for x in (2, 44, 86):
            g.r(x, y + 2, 2, 1, '#DCE8FF')
    for s, k in enumerate(state):
        if k is None:
            continue
        x, y, shelf = 5 + s // 3 * 42, 5 + s % 3 * 25, (27, 52, 78)[s % 3]
        if k == 'shut':
            for i in range(0, 32, 4):
                g.r(x + 4 + i, y + 1, 2, 1, '#4FA7B8')
                g.r(x + 4 + i, y + 18, 2, 1, '#4FA7B8')
            for j in range(0, 18, 4):
                g.r(x + 3, y + 1 + j, 1, 2, '#4FA7B8')
                g.r(x + 35, y + 1 + j, 1, 2, '#4FA7B8')
            lock(g, x + 19, y + 9, '#6F8FE0', '#101A50')
            continue
        # the riser: a small green board
        g.r(x + 6, y + 19, 20, 1, '#1FA06B' if k != 'worn' else '#3F5A50')
        if k == '':
            g.r(x + 6, y + 17, 20, 1, '#17805A')
            for i in range(10):
                g.p(x + 7 + i * 2, y + 18, '#0A3C38')
            plus(g, x + 19, y + 8)
            continue
        frame_card(g, x, y, k, f)
        if k == 'worn':
            wrench(g, x + 27, y + 7)
            g.r(x + 29, shelf, 3, 1, '#FBBF24', lit=.7)
            continue
        g.r(x + 18, shelf, 14, 1, COIN[k][0], lit=.7)
        for i in range(3):
            g.p(x + 5 + i * 3, shelf, ('#4ADE80', '#3FE0FF', '#FF4FA8', '#2A3F8C')[(i + f) % 4], lit=.4)
    return g


def cabinet(state, f, on):
    """Server 2: a closed cabinet, every card is a drawer with three fans. The lamps of the slots are lit by lab.js."""
    g = Pic()
    line, s0, s1, s2, s3 = '#080A2C', '#151C55', '#23307E', '#3B50B4', '#6F8CF0'
    g.r(0, 0, W, H, line)
    g.r(1, 1, 88, 84, s1)
    g.r(1, 1, 88, 1, s3)
    g.r(1, 2, 1, 82, s2)
    g.r(88, 2, 1, 82, s0)
    g.r(3, 3, 84, 7, s0)
    g.r(4, 4, 26, 5, '#06182E')
    for i in range(24):
        h = (1, 1, 2, 3, 2, 1, 1, 2, 4, 3, 2, 2)[(i + f * 3) % 12] if on else 1
        g.p(5 + i, 8 - h, '#4AF0C0' if on else '#2A8C86', lit=.5 * on)
        for j in range(9 - h, 9):
            g.p(5 + i, j, '#0E4A55')
    for i in range(12):
        g.r(34 + i * 3, 4, 2, 5, line)
        g.r(34 + i * 3, 4, 2, 1, '#0F1444')
    for i in range(6):
        g.r(73 + i % 3 * 4, 4 + i // 3 * 3, 3, 2, '#2A3784')
    for s, k in enumerate(state):
        x, y = 3 + s // 3 * 42, 11 + s % 3 * 23
        g.r(x, y, 42, 22, line)
        if k is None:
            continue
        if k == 'shut':
            g.r(x + 1, y + 1, 40, 20, '#1C2768')
            g.r(x + 1, y + 1, 40, 1, '#33449C')
            g.r(x + 1, y + 20, 40, 1, '#121A4C')
            for j in range(4):
                for p in (x + 4, x + 28):
                    g.r(p, y + 5 + j * 3, 10, 1, '#0C1140')
                    g.r(p, y + 6 + j * 3, 10, 1, '#2A3988')
            lock(g, x + 20, y + 9, '#5468C4', '#0C1140')
            for p, q in ((2, 2), (39, 2), (2, 19), (39, 19)):
                g.p(x + p, y + q, '#6F8CF0')
            continue
        if k == '':
            g.r(x + 1, y + 1, 40, 20, '#0A0E38')
            g.r(x + 1, y + 1, 40, 2, '#060824')
            g.r(x + 1, y + 20, 40, 1, '#2C3C96')
            for p in (x + 1, x + 38):
                g.r(p, y + 3, 3, 17, '#1B2566')
                g.r(p + 1, y + 5, 1, 13, '#3B50B4')
            g.r(x + 9, y + 18, 24, 1, '#7A6A32')
            plus(g, x + 20, y + 10)
            continue
        m, l, _, _ = COIN[k]
        hot = k != 'worn'
        g.r(x + 1, y + 1, 40, 20, '#2E3F9E' if hot else '#35364F')
        g.r(x + 1, y + 1, 40, 1, '#8FA8FF' if hot else '#5D5E78')
        g.r(x + 1, y + 20, 40, 1, s0)
        for p, q in ((x + 1, x + 1), (x + 39, x + 40)):
            g.r(p, y + 2, 2, 18, '#4A62C8' if hot else '#4A4B66')
            g.r(q, y + 6, 1, 10, line)
            g.p(q, y + 3, '#C9D6FF')
            g.p(q, y + 18, '#C9D6FF')
        g.r(x + 3, y + 3, 36, 13, '#0A0828')
        for i in range(3):
            fan(g, x + 8 + i * 12, y + 9, 11, m, mix('#8E9BD8', l, .3) if hot else '#625F76', l if hot else '#6F6C84', turn=f / STEPS if hot else 0, lit=.45 * hot)
        g.r(x + 3, y + 16, 36, 3, '#0E1240')
        if hot:
            g.r(x + 18, y + 17, 18, 1, m, lit=.9)
            for i in range(4):
                g.p(x + 6 + i * 3, y + 17, ('#4ADE80', '#3FE0FF', '#4ADE80', '#1C3A5A')[(i + f) % 4], lit=.4)
        else:
            g.r(x + 6, y + 17, 2, 1, '#FBBF24', lit=.7)
            wrench(g, x + 28, y + 8)
    g.r(3, 80, 84, 4, s0)
    for i in range(14):
        g.r(5 + i * 6, 81, 4, 1, line)
        g.r(5 + i * 6, 82, 4, 1, s2)
    return g


def glass_card(g, x, y, kind, f):
    m = COIN[kind][0]
    on = kind != 'worn'
    body, top, low, dark = ('#6554C5', '#DBCAFF', '#9B78FF', '#423196') if on else ('#5E5B72', '#8F8BA4', '#6E6A82', '#3E3B50')
    g.r(x + 1, y, 35, 15, '#140E39')
    g.r(x + 2, y, 33, 14, dark)
    g.r(x + 2, y, 32, 13, body)
    g.r(x + 3, y + 1, 31, 1, top)
    g.r(x + 3, y + 12, 31, 1, low)
    for cx in (x + 10, x + 26):
        fan(g, cx, y + 7, 13, '#120D33', '#120D33', '#120D33', back='#120D33', lit=0)
        fan(g, cx, y + 7, 11, m, '#DCD6FF' if on else '#8A869E', m, back='#201750' if on else '#2A2838', turn=f / STEPS if on else .15, lit=.55 * on, wide=.42)
    g.r(x, y - 1, 2, 17, '#E1DBFF' if on else '#9A96AC')
    g.r(x, y + 3, 1, 3, '#201750')
    g.r(x, y + 8, 1, 3, '#201750')
    for i in range(10):
        g.r(x + 7 + i * 2, y + 15, 1, 2, '#FFD752' if on else '#8A8060')


def glass(state, f, on):
    """Server 3: a glass case in neon tubes, pink above and cyan below."""
    g = Pic()
    line, pink, cyan = '#0A0628', '#FF6FC0', '#4FE6FF'
    g.r(0, 0, W, H, line)
    g.r(1, 1, 88, 84, '#2A1E78')
    g.r(3, 3, 84, 76, '#0B0A34')
    g.r(2, 2, 86, 1, pink, lit=.9)
    g.r(2, 79, 86, 1, cyan, lit=.9)
    for y in range(3, 79):
        t = round((y - 3) / 75 * 9) / 9
        c = mix(pink, cyan, t) if t < .4 or t > .6 else mix('#C79BFF', '#8FC0FF', t)
        g.p(2, y, c, lit=.7)
        g.p(87, y, c, lit=.7)
    w, h = 40, 22
    for s, k in enumerate(state):
        if k is None:
            continue
        x, y = 4 + s // 3 * 42, 4 + s % 3 * 25
        if k in CHIPS:
            for j in range(h):
                for i in range(w):
                    q = 1 - math.hypot((i - 19.5) / 24, (j - 10) / 13)
                    g.p(x + i, y + j, mix('#0D0B3A', COIN[k][2], (0, .22, .38, .5)[max(0, min(3, int(q * 4 + (i + j) % 2 * .5)))]))
        elif k == 'shut':
            g.r(x, y, w, h, '#0D0B30')
        else:
            g.r(x, y, w, h, '#100E40')
            g.r(x, y + h - 6, w, 6, '#15124E')
        shelf = COIN[k][1] if k in CHIPS else {'worn': '#FBBF24', '': '#5B4BC0', 'shut': '#2A2270'}[k]
        g.r(x, y + h, w, 1, shelf, lit=.75 if k in CHIPS else 0)
        g.r(x, y + h + 1, w, 1, '#1C1560')
        if k == 'shut':
            lock(g, x + 19, y + 9, '#4C40A8', '#0D0B30')
            continue
        if k == '':
            plus(g, x + 19, y + 10)
            for i in range(10):
                g.p(x + 9 + i * 2, y + h - 1, '#8A7638')
        else:
            glass_card(g, x + 2, y + 4, k, f)
            if k == 'worn':
                wrench(g, x + 28, y + 10)
        for j in range(h):  # light on the glass
            for i in (30, 31, 32, 33, 36):
                if i - j // 2 < w:
                    g.p(x + i - j // 2, y + j, '#DDE6FF', a=.13 if k == '' else .07)
    g.r(44, 3, 2, 76, '#2A1E78')
    g.r(44, 3, 1, 76, '#5B45C8')
    g.r(1, 80, 88, 5, '#1B1358')
    g.r(1, 80, 88, 1, '#5B45C8')
    for i in range(3):
        g.r(6 + i * 3, 82, 2, 1, ('#4ADE80', pink, cyan, '#3B2F86')[(i + f) % 4] if on else '#3B2F86', lit=.4 * on)
    for i in range(12):
        g.r(46 + i * 3, 82, 2, 1, line)
    return g


# ---- Light and sheets ----

def lit(g):
    """The picture under the lamps of the ceiling, and the glow of everything that shines."""
    im = g.im.copy()
    for y in range(im.height):
        for x in range(im.width):
            r, gr, b, a = im.getpixel((x, y))
            if a:
                k, e = 1.04 - .20 * max(0, min(1, (y - PAD) / H)), max(g.li.getpixel((x, y))) / 255
                k += (1 - k) * min(1, e * 1.5)
                im.putpixel((x, y), (min(255, round(r * k * (.95 + .05 * e))), min(255, round(gr * k)), min(255, round(b * min(1.06, k * 1.05))), a))
    return im, ImageChops.add(g.li.filter(ImageFilter.GaussianBlur(2.2)), g.li.filter(ImageFilter.GaussianBlur(6)), scale=1.5)


def fade(glow, box, sides='lrtb'):
    """The glow goes out towards the edges of the tile `box`, so that no edge is seen."""
    out = Image.new('RGB', glow.size)
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        for x in range(x0, x1):
            near = min([5] + [d for s, d in (('l', x - x0), ('r', x1 - 1 - x), ('t', y - y0), ('b', y1 - 1 - y)) if s in sides])
            out.putpixel((x, y), tuple(round(v * near / 5) for v in glow.getpixel((x, y))))
    return out


def bare_wall(building):
    """building.png with nothing where the servers stand: the wall is put together again from its neighbours."""
    out = building.copy()

    def edge(x, y, step):
        while building.getpixel((x, y))[2] < 60 or (x - 616) % 20 == 0:
            x += step
        return building.getpixel((x, y))
    for x0, x1 in ((646, 742), (430, 527), (184, 281)):
        for y in range(450, 537):
            a, b = edge(x0 - 1, y, -1), edge(x1, y, 1)
            joint = y > 450 and building.getpixel((640, y))[2] < building.getpixel((640, y - 1))[2] - 20
            for x in range(x0, x1):
                dim = .76 if (x - 616) % 20 == 0 and not joint else 1
                out.putpixel((x, y), tuple(round((p + (q - p) * (x - x0 + 1) / (x1 - x0 + 1)) * dim) for p, q in zip(a, b)))
    return out


SPARKS = (  # x, y from the head of the wrench, colour
    ((0, -1, '#FFFFFF'), (-1, 0, '#FFF6C8'), (1, -2, '#FFF6C8'), (0, 0, '#FFFFFF')),
    ((-3, -3, '#FFF6C8'), (0, -5, '#FBBF24'), (3, -3, '#FFF6C8'), (-5, 0, '#FBBF24'), (-2, 1, '#FFFFFF')),
    ((-6, -4, '#FBBF24'), (-1, -7, '#FF8A3D'), (5, -3, '#FBBF24'), (-7, 2, '#FF8A3D'), (-3, 4, '#FBBF24')),
)
HEADS = {'open_frame': (36, 13, 25), 'cabinet': (35, 20, 23), 'glass': (36, 15, 25)}  # the head of the wrench in slot 1, the step down


def light_tile(glow, power):
    """Only light: the brighter, the less transparent."""
    out = Image.new('RGBA', glow.size)
    for y in range(glow.height):
        for x in range(glow.width):
            light = glow.getpixel((x, y))
            if max(light) > 2:
                out.putpixel((x, y), tuple(round(v * 255 / max(light)) for v in light) + (min(255, round(max(light) * power)),))
    return out


def runner(n):
    """The light that runs along a shelf (server 1), behind the grille (server 2), in the neon tube (server 3)."""
    g = Pic()
    if n == 0:
        g.r(5, 7, 5, 1, '#7DEBFF', lit=.9)
        g.r(7, 7, 3, 1, '#FFFFFF', lit=.9)
    elif n == 1:
        g.r(6, 5, 2, 5, '#4AF0C0', lit=.8)
        g.r(6, 6, 2, 2, '#D6FFF2', lit=.8)
    else:
        for x, y in ((7, 6), (6, 7), (8, 7), (7, 8)):
            g.p(x, y, '#F4E4FF', lit=1)
        g.p(7, 7, '#FFFFFF', lit=1)
    box = (PAD, PAD, PAD + RUN, PAD + RUN)
    out = light_tile(fade(g.li.filter(ImageFilter.GaussianBlur(2)), box), 1.8)
    out.alpha_composite(g.im)
    return out.crop(box)


def sheet(n, wall):
    draw, at = (open_frame, cabinet, glass)[n], RACKS[n]
    behind = wall.crop((at[0] - PAD, at[1] - PAD, at[0] + W + PAD, at[1] + H + PAD))
    rack_box = (PAD - RACK_M, PAD - RACK_M, PAD + W + RACK_M, PAD + H)
    rw, rh = rack_box[2] - rack_box[0], rack_box[3] - rack_box[1]

    def shown(state, f=0, on=False):
        """The drawing, the picture on the wall and the glow."""
        g = draw(state, f, on)
        im, glow = lit(g)
        room = behind.copy()
        room.paste(im, (0, 0), im)
        return g.im, ImageChops.screen(room, fade(glow, rack_box, 'lrt')), glow

    def moving(steps, rest, box):
        """Only the pixels that are not the same in every step."""
        tiles = []
        for _, picture, _ in steps:
            tile = Image.new('RGBA', picture.size)
            for y in range(box[1], box[3]):
                for x in range(box[0], box[2]):
                    if len({step[0].getpixel((x, y)) for step in steps + rest}) > 1:
                        tile.putpixel((x, y), picture.getpixel((x, y)) + (255,))
            tiles.append(tile.crop(box))
        return tiles

    out = Image.new('RGBA', (COLUMNS * SLOT_W, rh + 6 * SLOT_H))
    none = [None] * 6
    rest = shown(none)
    out.paste(rest[1].crop(rack_box), (0, 0))
    for i, tile in enumerate(moving([shown(none, f, True) for f in range(STEPS)], [rest], rack_box)):
        out.paste(tile, ((i + 1) * rw, 0))
    out.paste(runner(n), (5 * rw, 0))
    for slot in range(6):
        x, y = PAD + 3 + slot // 3 * 42 - SLOT_M, PAD + 4 + slot % 3 * 25 - SLOT_M
        box, top = (x, y, x + SLOT_W, y + SLOT_H), rh + slot * SLOT_H
        for column, kind in enumerate(KINDS):
            state = none[:slot] + [kind] + none[slot + 1:]
            steps = [shown(state, f) for f in range(STEPS if kind in CHIPS else 1)]
            drawing, picture, glow = steps[0]
            glow = fade(ImageChops.subtract(glow, rest[2]), box)
            tile = Image.new('RGBA', drawing.size)
            for j in range(y, y + SLOT_H):
                for i in range(x, x + SLOT_W):
                    if drawing.getpixel((i, j)) != rest[0].getpixel((i, j)):
                        tile.putpixel((i, j), picture.getpixel((i, j)) + (255,))
                    else:
                        light = glow.getpixel((i, j))
                        if max(light) > 2:
                            tile.putpixel((i, j), tuple(round(v * 255 / max(light)) for v in light) + (max(light),))
            out.paste(tile.crop(box), (column * SLOT_W, top))
            for f, part in enumerate(moving(steps, [], box)[1:]):
                out.paste(part, ((column + (f + 1) * 3) * SLOT_W, top))
            if kind in CHIPS:  # the card at its brightest: a wider glow, and everything that shines is nearly white
                bright = light_tile(glow, 2.6)
                shining = draw(state, 0, False).li
                for j in range(y, y + SLOT_H):
                    for i in range(x, x + SLOT_W):
                        if max(shining.getpixel((i, j))) > 95 and drawing.getpixel((i, j)) != rest[0].getpixel((i, j)):
                            bright.putpixel((i, j), rgb(mix('#%02X%02X%02X' % picture.getpixel((i, j)), '#FFFFFF', .45)) + (255,))
                out.paste(bright.crop(box), ((column + 12) * SLOT_W, top))
        head = HEADS[draw.__name__]
        for f, sparks in enumerate(SPARKS):
            g = Pic()
            for i, j, c in sparks:
                g.p(head[0] + slot // 3 * 42 + i, head[1] + slot % 3 * head[2] + j, c, lit=.8)
            tile = light_tile(fade(g.li.filter(ImageFilter.GaussianBlur(1.6)), box), 2)
            tile.alpha_composite(g.im)
            out.paste(tile.crop(box), ((18 + f) * SLOT_W, top))
    return out


def save(n):
    wall = bare_wall(Image.open(ART + 'building.png').convert('RGB'))
    sheet(n, wall).save(f'{ART}server-{n + 1}.png', optimize=True)


def save_book():
    """The server in the book: 96 x 92 at (41, 0) of sprites.png. The page is light, so a dark wall stands behind the frame."""
    picture, _ = lit(open_frame(['cryp', 'blue', 'bitc', 'shut', 'shut', 'shut'], 0, True))
    out = Image.new('RGBA', picture.size)
    out.paste(rgb('#1B2F7E') + (255,), (PAD + 1, PAD + 1, PAD + W - 1, PAD + 80))
    out.alpha_composite(picture)
    sprites = Image.open(ART + 'sprites.png').convert('RGBA')
    sprites.paste(out.crop((PAD - 3, PAD - 6, PAD + 93, PAD + 86)), (41, 0))
    sprites.save(ART + 'sprites.png', optimize=True)


def small_card(light):
    """The card of the panels (a cyan and a pink fan), 30 x 14 without its outline. `light`: the lamp over it."""
    g = Pic()
    g.r(-1, -1, 32, 14, '#140E39')
    g.r(0, 0, 30, 12, '#6554C5')
    g.r(2, 0, 28, 1, '#DBCAFF')
    g.r(2, 11, 28, 1, '#9B78FF')
    g.r(29, 1, 1, 10, '#423196')
    for cx, ring in ((10, '#46FAFF'), (21, '#FF58BC')):
        fan(g, cx, 6, 11, '#120D33', '#120D33', '#120D33', back='#120D33')
        fan(g, cx, 6, 9, ring, '#DBCAFF', ring, back='#201750', turn=.1)
    g.r(0, -1, 2, 14, '#E1DBFF')
    g.r(0, 2, 1, 3, '#201750')
    g.r(0, 7, 1, 3, '#201750')
    g.r(3, 12, 21, 2, '#140E39')
    for i in range(9):
        g.r(5 + i * 2, 12, 1, 2, '#FFD752')
    im = g.im.crop((PAD - 1, PAD - 1, PAD + 31, PAD + 14))
    return Image.merge('RGBA', [band.point(lambda v, k=k: min(255, round(v * k))) for band, k in zip(im.split(), light + (1,))])


def save_multi():
    """The card on the multi-machine: under the hands of the robot and its sparks in every frame of the strip."""
    w, h, at = 190, 134, (96, 82)
    strip = Image.open(ART + 'multi.png').convert('RGBA')
    tiles = [strip.crop((i * w, 0, i * w + w, h)) for i in range(4)]
    card = small_card((1.02, .94, .86))
    area = [(x, y) for y in range(at[1], at[1] + card.height) for x in range(at[0], at[0] + card.width)]
    hands = []
    frames = []
    for i, tile in enumerate(tiles):
        full = tiles[0].copy()
        full.alpha_composite(tile)
        new = full.copy()
        new.paste(card, at, card)
        over = [(x, y) for x, y in area if (lambda r, g, b, _: r > 208 and g > 176 and (134 <= b <= 152 or b > 224))(*full.getpixel((x, y)))]
        for point in over:
            new.putpixel(point, full.getpixel(point))
        frames.append(new)
        hands.append(over)
    for i, new in enumerate(frames):
        for point in area:
            same = i and new.getpixel(point) == frames[0].getpixel(point)
            strip.putpixel((i * w + point[0], point[1]), (0, 0, 0, 0) if same else new.getpixel(point))
    strip.save(ART + 'multi.png', optimize=True)
    # The same machine in the panels: 89 x 84 at (126, 105) of sprites.png, 68 and 41 pixels away from the strip.
    sprites = Image.open(ART + 'sprites.png').convert('RGBA')
    old, move = sprites.copy(), (126 - 68, 105 - 41)
    card = small_card((1, 1, 1))
    sprites.paste(card, (at[0] + move[0], at[1] + move[1]), card)
    for x, y in hands[0]:
        sprites.putpixel((x + move[0], y + move[1]), old.getpixel((x + move[0], y + move[1])))
    sprites.save(ART + 'sprites.png', optimize=True)


def save_fans():
    """The big card of the panels (101 x 54 at (0, 354) of sprites.png): its blades in 3 more places, only what moves."""
    card = Image.open(ART + 'sprites.png').convert('RGBA').crop((0, 354, 101, 408))
    blade, back = rgb('#DBCAFF') + (255,), rgb('#201750') + (255,)
    out = Image.new('RGBA', (3 * card.width, card.height))
    for f in (1, 2, 3):
        turn = 2 * math.pi / 7 * f / STEPS
        for cx, cy in ((31, 25), (73, 25)):
            for y in range(-11, 12):
                for x in range(-11, 12):
                    if not 3.7 < math.hypot(x, y) < 11.3 or card.getpixel((cx + x, cy + y)) not in (blade, back):
                        continue
                    hits = 0
                    for i in range(25):  # where this piece of a pixel was before the turn
                        px, py = x + (i % 5 - 2) / 5, y + (i // 5 - 2) / 5
                        was = (round(px * math.cos(turn) + py * math.sin(turn)), round(py * math.cos(turn) - px * math.sin(turn)))
                        hits += card.getpixel((cx + was[0], cy + was[1])) == blade
                    out.putpixel(((f - 1) * card.width + cx + x, cy + y), blade if hits > 12 else back)
    out.save(ART + 'card-fans.png', optimize=True)


if __name__ == '__main__':
    with Pool(3) as pool:
        pool.map(save, range(3))
    save_book()
    save_multi()
    save_fans()
