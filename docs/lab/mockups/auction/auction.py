"""Draws the floor «Аукціон»: assets/lab/auction-room.png, the lit hall in 4 frames, one under another (736 x 116 native pixels each).

A neon arena. From left to right: the teleport where the player gives a thing for sale, the holographic board of orders, three
capsules (lots) and, next to the lift, the arena of the bidding: one LED wall and one glowing floor up to the lift, the audience, the
hologram stage and the host at the console. It is one room: every place has light of its own colour, and the colours run into each
other; the LED wall comes out of the dark at its left end.
What floats in the capsules, over the stage and on the price displays is put there by the page (lab-auction.js).
Run from anywhere: python3 docs/lab/mockups/auction/auction.py (needs Pillow, numpy and git with the commit BEFORE of chip.py).
"""
import math, os, random, sys
import numpy as np
from PIL import Image
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')) + os.sep
sys.path.insert(0, REPO + 'docs/lab/mockups/design')
import design as D
from design import C, disc, light_of, line, sprite, tones, u8, PINK, CYAN, GOLD, GREEN, VIOLET
from chip import Pic, LINE, PALE, rgb, mix, blur
WIDE, HIGH = 736, C.HIGH
HOT, SKY = '#D45CFF', '#6E8BFF'
FONT = {'Ш': ('#.#.#', '#.#.#', '#.#.#', '#.#.#', '#####'), 'У': ('#.#', '#.#', '.##', '..#', '##.'), 'К': ('#.#', '#.#', '##.', '#.#', '#.#'), 'А': ('.#.', '#.#', '###', '#.#', '#.#'),
        'Ю': ('#..#.', '#.#.#', '###.#', '#.#.#', '#..#.'), '7': ('###', '..#', '.#.', '.#.'), '4': ('#.#', '#.#', '###', '..#'), '9': ('###', '#.#', '###', '..#')}


def words(g, x, y, text, c, k=1, lit=0.):
    for ch in text:
        rows = FONT[ch]
        sprite(g, x, y, rows, {'#': c}, lit, k)
        x += (len(rows[0]) + 1) * k


def neon_box(g, x, y, w, h, c, inside=None, lit=.9):
    """A frame of neon tube with a bright core."""
    if inside is not None:
        g.r(x, y, w, h, inside)
    for a in ((x, y, w, 1), (x, y + h - 1, w, 1), (x, y, 1, h), (x + w - 1, y, 1, h)):
        g.r(*a, mix(c, '#FFFFFF', .35), 1, lit)


def oval(g, cx, cy, rx, ry, c, lit=1., thick=1):
    """The lit rim of a round platform, seen a little from above."""
    for i in range(360):
        q = math.radians(i)
        for k in range(thick):
            g.p(round(cx + (rx - k) * math.cos(q)), round(cy + (ry - k * .5) * math.sin(q)), mix(c, '#FFFFFF', .4 if math.sin(q) > 0 else .1), 1, lit * (1 if math.sin(q) > -.2 else .5))


# ---- The robots: a head with a wide glowing visor ----
ROBOTS = {'pale': ('#6D5FD0', '#B4A8F0', '#FFFFFF'), 'mint': ('#137A5C', '#35C78E', '#C9FFE2'), 'ice': ('#1668A8', '#3FA9F0', '#D3F2FF'), 'hot': ('#9A1F7A', '#F0509F', '#FFC9E4')}


def head(g, x, y, tone, eye, side=0, blink=False):
    dark, face, high = ROBOTS[tone]
    g.box(x, y, 14, 12, face, high, dark)
    vx, vw = (x + 5, 9) if side else (x + 1, 12)
    g.r(vx, y + 3, vw, 6, LINE)
    for i in range(vw - 1 if side else vw - 2):
        c = mix(eye, '#FFFFFF', .55 if (i in (4, 5) if side else i in (2, 3, 6, 7)) and not blink else 0)
        g.r(vx + 1 + i, y + 4, 1, 4, c, 1, .95 if not blink else .5)


# ---- 1. The teleport: a thing goes in and is on sale ----
def teleport(g, f):
    T = tones(GREEN, .1)
    cx = 25
    for y in range(-4, 60):                                          # the tube with rings of light that rise
        for x in range(-17, 18):
            edge = abs(x) / 17
            wave = max(0, math.sin((y + f * 4) / 16 * 2 * math.pi - (1 - edge * edge) * 1.6)) ** 4
            g.p(cx + x, y, mix(mix('#123A6E', '#2A1C7A', (y + 4) / 64), '#6BFFC0', .12 + .7 * wave + (.25 if edge > .9 else 0)), 1, .1 + .55 * wave)
    for x in (cx - 18, cx + 18):
        g.r(x, -4, 1, 64, '#C9FFE2', 1, .7)
    for y in range(0, 56):
        g.p(cx - 13, y, '#FFFFFF', .4); g.p(cx - 11, y, '#FFFFFF', .2)
    cy = (25, 24, 23, 24)[f]                                         # a crate that floats in it
    g.box(cx - 9, cy, 19, 16, '#5B3FC4', '#C4B1FF', '#35208A'); neon_box(g, cx - 6, cy + 3, 13, 10, '#6BFFC0', '#1B1056'); g.r(cx - 2, cy + 6, 5, 4, '#6BFFC0', 1, 1)
    g.box(cx - 22, -10, 45, 8, T[2], '#D8D0FA', T[0]); g.r(cx - 16, -5, 33, 2, '#B6FFDC', 1, 1)
    g.box(cx - 24, 60, 49, 16, T[2], '#D8D0FA', T[0]); g.r(cx - 19, 60, 39, 2, '#B6FFDC', 1, 1); neon_box(g, cx - 14, 65, 29, 8, GREEN, '#0A1F2C', .6)
    for i in range(6):
        g.r(cx - 11 + i * 4, 68, 3, 2, GREEN, 1, 1 if (i - f) % 4 == 0 else .25)
    up = (0, 1, 1, 0)[f]                                             # the clerk with a headset
    g.box(69, 30 + up, 22, 22, '#3B2F9A', '#8373E4', '#241A66'); g.r(78, 33 + up, 4, 12, '#6BFFC0', 1, .8)
    head(g, 73, 17 + up, 'pale', '#4ADE80', 0, f == 3)
    g.r(71, 20 + up, 3, 6, LINE); g.r(72, 21 + up, 2, 4, GREEN, 1, .9); g.r(86, 20 + up, 3, 6, LINE); g.r(86, 21 + up, 2, 4, GREEN, 1, .9); g.r(73, 15 + up, 14, 2, '#C4B1FF')
    g.box(54, 49, 52, 27, T[2], '#D8D0FA', T[0]); g.r(53, 47, 54, 3, LINE); g.r(54, 47, 52, 2, '#B6FFDC', 1, .9)
    neon_box(g, 59, 55, 42, 16, GREEN, '#0A1F2C', .55)
    for i in range(12):
        h = 2 + round(abs(math.sin(i * .9 + f * 1.57)) * 8); g.r(62 + i * 3, 69 - h, 2, h, mix(GREEN, CYAN, i / 11), 1, .8)
    for x in range(90, 107):                                         # a small hologram over the desk
        for y in range(18, 38):
            g.p(x, y, '#1C6E7A' if (y + f) % 3 else '#2FA8A0', .55, .25)
    neon_box(g, 90, 18, 17, 20, '#6BFFC0', None, .7); line(g, [(93, 33), (96, 29), (99, 31), (104, 23)], '#E8FFF2', 1)


# ---- 2. The board of orders: a hologram over its projector ----
def board(g, f):
    x0, T = 121, tones(PINK, .16)
    for y in range(56, 67):                                          # the light of the projector
        w = 26 + (66 - y) * 2.6
        for x in range(int(-w), int(w) + 1):
            g.p(x0 + 58 + x, y, mix('#5A2A9A', PINK, .5), .5, .28)
    g.box(x0 + 30, 65, 57, 11, T[2], '#D8D0FA', T[0]); g.r(x0 + 35, 65, 47, 2, '#FFD0E8', 1, 1)
    for i in range(9):
        g.r(x0 + 37 + i * 5, 70, 3, 2, PINK, 1, 1 if (i + f) % 3 == 0 else .3)
    for y in range(66):
        for x in range(117):
            g.p(x0 + x, y - 9, mix('#2A1070', '#0F0A3E', y / 66), 1, .06)
    neon_box(g, x0, -9, 117, 66, PINK, None, 1); neon_box(g, x0 + 2, -7, 113, 62, '#8B6CFF', None, .5)
    words(g, x0 + 24, -4, 'ШУКАЮ', '#FFFFFF' if f != 2 else '#FFB3DA', 2, 1)
    D.ring(g, x0 + 97, 0, 3.4, 5.2, CYAN, 1); line(g, [(x0 + 101, 4), (x0 + 104, 7)], '#E6FCFF', 1, 2)   # a magnifier
    kinds = ('card', 'chip', 'mem', 'fan', 'chip', 'card', 'fan', 'mem')
    for n, kind in enumerate(kinds):
        x, y, c = x0 + 6 + n % 4 * 27, 11 + n // 4 * 22, (PINK, GOLD, GREEN, CYAN, VIOLET, CYAN, PINK, GOLD)[n]
        hot = n in ((0, 6), (3, 5), (1, 7), (2, 4))[f]
        neon_box(g, x, y, 24, 19, c, mix('#160D4A', c, .5 if hot else .14), 1 if hot else .6)
        ink, lit = '#FFFFFF' if hot else mix(c, '#FFFFFF', .3), .9 if hot else .6
        if kind == 'card':
            g.r(x + 4, y + 4, 16, 8, ink, 1, lit); g.r(x + 5, y + 5, 14, 6, '#160D4A'); disc(g, x + 8, y + 8, 2, ink, lit); disc(g, x + 15, y + 8, 2, ink, lit)
        elif kind == 'chip':
            g.r(x + 8, y + 3, 8, 8, ink, 1, lit); g.r(x + 10, y + 5, 4, 4, '#160D4A')
            for i in range(3):
                g.p(x + 6, y + 4 + i * 3, ink, 1, lit); g.p(x + 17, y + 4 + i * 3, ink, 1, lit)
        elif kind == 'mem':
            for i in range(4):
                g.r(x + 5 + i * 4, y + 4, 3, 7, ink, 1, lit)
        else:
            D.ring(g, x + 12, y + 7, 2.6, 4.2, ink, lit); disc(g, x + 12, y + 7, 1, ink, lit)
        g.r(x + 5, y + 14, 14, 2, ink, 1, lit * .8)


# ---- 3. Three capsules ----
CASES = (281, 337, 393)


def capsules(g, f):
    T = tones(CYAN, .14)
    for n, cx in enumerate(CASES):
        a, b = ((CYAN, VIOLET), (PINK, CYAN), (CYAN, VIOLET))[n]
        for y in range(48):
            for x in range(-23, 24):
                edge = abs(x) / 23
                beam = max(0, 1 - edge * (1.5 - y / 70))
                g.p(cx + x, y, mix(mix('#241480', '#0E1A62', y / 48), mix(b, a, y / 48), .16 + .5 * beam * (y / 48) ** .8), 1, .08 + .22 * beam)
        rnd = random.Random(n * 9 + 2)
        for i in range(11):                                          # sparks that rise
            x, y = rnd.randrange(-19, 20), (rnd.randrange(44) - f * 3 * (1 + i % 2)) % 44
            g.p(cx + x, 2 + y, mix(a, '#FFFFFF', .6), 1, 1)
        for x in (-24, 24):
            g.r(cx + x, 0, 1, 48, '#E6FCFF', 1, .8)
        g.r(cx - 19, 4, 2, 34, '#FFFFFF', .28); g.r(cx - 16, 4, 1, 34, '#FFFFFF', .16)
        g.box(cx - 27, -9, 55, 9, T[2], '#D8F4FF', T[0]); g.r(cx - 22, -2, 45, 2, mix(b, '#FFFFFF', .5), 1, 1)
        g.box(cx - 27, 50, 55, 26, T[2], '#D8F4FF', T[0]); g.r(cx - 25, 47, 51, 4, LINE)
        oval(g, cx, 48, 24, 2.4, a, 1, 2); g.r(cx - 24, 50, 49, 1, mix(a, '#FFFFFF', .6), 1, 1)
        neon_box(g, cx - 21, 53, 43, 14, a, '#07102E', .7)            # the display for the price
        for i in range(6):
            g.r(cx - 15 + i * 5, 70, 3, 2, a, 1, 1 if (i + f + n) % 3 == 0 else .3)


# ---- 4. The audience ----
def audience(g, f):
    for n, (x, tone, eye, sign, c) in enumerate(((438, 'mint', '#4ADE80', '4', GREEN), (468, 'ice', CYAN, '9', CYAN), (498, 'hot', PINK, '7', PINK))):
        up = f in ((1, 2), (3, 0), (2, 3))[n]
        dy = -2 if up else 0
        dark, face, high = ROBOTS[tone]
        g.box(x + 1, 44, 5, 22, '#4B3FA0', '#C4B1FF', '#2F246B'); g.box(x + 3, 62, 21, 6, '#5B4DB0', '#C4B1FF', '#2F246B'); g.r(x + 5, 69, 17, 2, c, 1, 1)   # a hovering seat
        for i in range(17):
            g.p(x + 5 + i, 72 + i % 2, c, .6, .5)
        g.box(x + 6, 48 + dy, 13, 15 - dy, face, high, dark); g.r(x + 10, 52 + dy, 5, 2, '#FFFFFF', 1, .8); g.r(x + 10, 55 + dy, 5, 2, c, 1, 1)
        g.box(x + 9, 60, 14, 5, face, high, dark); g.box(x + 19, 62, 5, 9, face, high, dark)
        head(g, x + 6, 35 + dy, tone, eye, 1, f == (n + 1) % 4)
        if n == 0:                                                   # an aerial, headphones, a crest of light
            g.r(x + 12, 29 + dy, 1, 6, '#FFFFFF'); g.r(x + 11, 26 + dy, 3, 3, GREEN, 1, 1)
        elif n == 1:
            g.r(x + 7, 32 + dy, 11, 2, '#E6FCFF', 1, .4); g.r(x + 6, 33 + dy, 2, 4, '#E6FCFF'); g.box(x + 7, 37 + dy, 5, 7, '#2A2160', '#E6FCFF', LINE); g.r(x + 8, 39 + dy, 3, 3, CYAN, 1, 1)
        else:
            for i, h in enumerate((3, 5, 6, 5, 4)):
                g.r(x + 7 + i * 2, 35 + dy - h, 2, h, mix(PINK, GOLD, i / 4), 1, 1)
        py = (20 if up else 28) + (3 if n == 1 else 0)               # the sign is a small screen
        line(g, [(x + 17, 51 + dy), (x + 23, py + 15)], dark, 0, 3); g.r(x + 23, py + 11, 2, 6, '#FFFFFF')
        g.r(x + 16, py - 2, 16, 14, LINE); neon_box(g, x + 17, py - 1, 14, 12, c, mix('#120A3E', c, .55 if up else .2), 1); words(g, x + 21, py + 2, sign, '#FFFFFF', 2 if False else 1, 1)


# ---- 5. The stage: the hologram, its platform with the price, the host at the console ----
SCREEN = (538, 0, 104, 56)
PRICE = (538, 59, 104, 12)


def stage(g, f):
    sx, sy, sw, sh = SCREEN
    cx = sx + sw // 2
    for y in range(-6, 58):                                          # the field of the hologram, dark enough for any card
        for x in range(sx - 6, sx + sw + 6):
            d = max(abs(x + .5 - cx) / 58, abs(y - 26) / 32)
            if d > 1:
                continue
            c = mix('#2A1A8E', '#0C0730', min(1, d * 1.05))
            if (y + f) % 4 == 0:
                c = mix(c, '#5FD9FF', .16)
            g.p(x, y, c, .9, .1)
    for y in range(40, 58):                                          # light from the platform
        w = 50 + (57 - y) * .4
        for x in range(int(-w), int(w) + 1):
            g.p(cx + x, y, CYAN, .05 + .2 * ((y - 40) / 18) ** 2, .16 * ((y - 40) / 18))
    for x, d in ((sx - 6, 1), (sx + sw + 5, -1)):                     # the corners
        for y, e in ((-6, 1), (57, -1)):
            for i in range(12):
                g.p(x + d * i, y, '#E6FCFF', 1, 1); g.p(x + d * i, y + e, CYAN, 1, .8)
            for i in range(9):
                g.p(x, y + e * i, '#E6FCFF', 1, 1); g.p(x + d, y + e * i, CYAN, 1, .8)
    g.box(sx - 9, 57, sw + 18, 19, '#3A2E90', '#D8D0FA', '#1C1350'); g.r(sx - 9, 57, sw + 18, 1, '#FFFFFF', 1, 1); g.r(sx - 8, 58, sw + 16, 1, CYAN, 1, 1)
    neon_box(g, sx - 2, 58, sw + 4, 14, GOLD, '#160B2E', .8)
    for i in range(20):
        g.r(sx - 6 + i * 6, 73, 3, 2, mix(PINK, CYAN, i / 19), 1, 1 if (i - f) % 4 == 0 else .35)
    # The host.
    bob = (0, 1, 1, 0)[f]
    cx = 698
    g.box(cx - 11, 26 + bob, 24, 22, '#2F2590', '#8373E4', '#1C1350')
    line(g, [(cx - 8, 28 + bob), (cx, 38 + bob)], PINK, 1, 2); line(g, [(cx + 9, 28 + bob), (cx + 1, 38 + bob)], PINK, 1, 2); g.r(cx - 1, 41 + bob, 4, 3, '#FFFFFF', 1, 1)
    head(g, cx - 6, 11 + bob, 'pale', PINK, 0, f == 2)
    for i in range(4):                                               # its visor plays with the music
        h = 1 + (i * 2 + f) % 4; g.r(cx - 3 + i * 2, 19 + bob - h, 1, h, '#FFFFFF', 1, 1)
    g.r(cx - 7, 8 + bob, 16, 3, LINE); g.r(cx - 6, 8 + bob, 14, 2, '#E6FCFF', 1, .5)
    for x in (cx - 10, cx + 8):
        g.box(x, 12 + bob, 5, 10, '#2A2160', '#E6FCFF', LINE); g.r(x + 1, 15 + bob, 3, 4, CYAN, 1, 1)
    up = (0, 1, 2, 1)[f]                                              # the hammer is made of light
    line(g, [(cx - 11, 30 + bob), (cx - 21, 21 + up)], '#3B2F9A', 0, 4); g.r(cx - 23, 18 + up, 5, 5, LINE); g.r(cx - 22, 19 + up, 3, 3, '#FFFFFF')
    line(g, [(cx - 21, 17 + up), (cx - 21, 7 + up)], '#FFFFFF', .8, 2)
    g.r(cx - 30, -2 + up, 19, 11, LINE); g.r(cx - 29, -1 + up, 17, 9, '#FFB52E', 1, 1); g.r(cx - 29, -1 + up, 17, 2, '#FFF7D6', 1, 1); g.r(cx - 25, -1 + up, 2, 9, '#FFF7D6', 1, 1); g.r(cx - 17, -1 + up, 2, 9, '#FFF7D6', 1, 1)
    for i, (dx, dy) in enumerate(((-33, 3), (-9, 1), (-31, -5), (-12, -6), (-21, -6))):
        if (i + f) % 2:
            g.r(cx + dx, dy + up, 2, 1, '#FFE3A8', 1, 1)
    g.box(cx - 31, 43, 64, 33, '#3A2E90', '#D8D0FA', '#1C1350'); g.r(cx - 33, 41, 68, 3, LINE); g.r(cx - 32, 41, 66, 2, '#FFD0E8', 1, 1)   # the console
    neon_box(g, cx - 26, 48, 54, 22, PINK, '#120A3E', .9)
    for i in range(16):
        h = 2 + round((.5 + .5 * math.sin(i * 1.3 + f * 1.9)) * 13)
        for k in range(h):
            if k % 3 != 2:
                g.r(cx - 23 + i * 3, 67 - k, 2, 1, mix(CYAN, PINK, k / 13) if k < 11 else rgb(GOLD), 1, .9)
    g.r(cx - 24, 39, 10, 2, '#FFFFFF', 1, .5); g.r(cx + 14, 38, 12, 3, LINE); g.r(cx + 15, 38, 10, 2, CYAN, 1, .9)


# ---- The places: [name, from, to, the colour of the lamps, where they hang]. Between them the light goes over from one to the next. ----
ZONES = (('mine', 0, 108, SKY, (54,)), ('order', 116, 242, PINK, (179,)), ('lot', 250, 424, CYAN, (293, 381)), ('bid', 432, 736, HOT, (484, 584, 684)))


def led(x, y, f):
    """The LED wall of the arena: one picture up to the lift. Returns the colour and how much it shines."""
    t = (y - 20) / 92
    c = mix(mix('#25108A', '#7A22C8', min(1, t * 1.7)), '#E0409A', max(0, t - .55) * 1.25)
    n = x // 7
    level = 26 + 20 * math.sin(n * .55 + f * 1.57) + 13 * math.sin(n * 1.37 - f * 1.57) + 7 * math.sin(n * 2.9 + f * 3.1)
    high = 112 - y
    shine = .1
    if x % 7 < 5 and high < level + 12 and high % 4 != 3:
        c = mix(c, mix('#28D8FF', '#FF3FA8', min(1, high / 46)), .86); shine = .5
    if y % 3 == 0:
        c = c * .86
    if x % 76 == 0:
        c = c * .7
    return c, shine


SOFT = 44                                                            # how far the LED wall comes out of the dark


def smooth(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)


def tint(x):
    """The colour of the edge of the floor under the column x: that of the place, going over into the next one."""
    marks = [(q, np.array(rgb(colour), float)) for _, a, b, colour, _ in ZONES for q in (a + 30, b - 30)]
    for (xa, ca), (xb, cb) in zip(marks, marks[1:]):
        if xa <= x <= xb:
            return ca + (cb - ca) * float(smooth((x - xa) / max(1, xb - xa)))
    return marks[0][1] if x < marks[0][0] else marks[-1][1]


def hall(f):
    """The wall of the design floor with bright lamps; the arena has its LED wall and a floor of light."""
    top = 188
    dark = C.EMPTY[top:top + HIGH, 16:752]
    out, light = dark.copy(), np.zeros((HIGH, WIDE, 3))
    amb = C.light(np.arange(WIDE), [1e5], [[0, 0, 0]]) * D.rows[:, None] * D.MARKS
    out[12:117] = np.maximum(amb[12:117] * 1.15, 0)
    out[117:124] = dark[117:124, 200:201] * 1.15
    for x in range(20, WIDE, 24):
        out[118:123, x] *= .66
    for name, _, _, colour, lamps in ZONES:                         # the light of a lamp falls as far as it goes
        for cx in lamps:
            lamp = light_of(colour) * (.35 if name == 'bid' else 1 if name == 'lot' else 1.15)
            a = cx - lamp.shape[1] // 2
            lo, hi = max(0, a), min(WIDE, a + lamp.shape[1])
            out[:, lo:hi] += lamp[:, lo - a:hi - a]
    out = np.minimum(out, 255)
    x0 = ZONES[-1][1] - 14
    for x in range(WIDE):                                           # the edge of the floor is one line of light through the room
        edge = tint(x)
        on = float(smooth((x - x0) / SOFT))
        out[117, x] = out[117, x] * .4 + (edge * .6 + 102) * .6; light[117, x] = edge * .6
        if x < x0:
            continue
        for y in range(20, 113):                                    # the LED wall
            c, bright = led(x - x0, y, f)
            out[y, x] = out[y, x] * (1 - on) + c * .8 * on; light[y, x] = c * bright * .5 * on
        for y, c in ((19, '#FF9CD0'), (113, '#9BF3FF')):
            out[y, x] = out[y, x] * (1 - on) + np.array(rgb(c)) * on; light[y, x] = np.array(rgb(c)) * on
        n = (x - x0) // 16                                          # the floor lights up in waves
        k = .5 + .5 * math.sin(n * .8 - f * 1.57)
        c = mix(mix('#3F1AA8', '#F0409C', k), '#28B8F0', .4 if n % 2 else 0)
        for y in range(117, 124):
            out[y, x] = out[y, x] * (1 - on) + c * (.4 if (x - x0) % 16 == 0 else .8) * on
            if y < 123:
                light[y, x] = light[y, x] * (1 - on) + c * .12 * k * on
        out[117, x] = out[117, x] * (1 - on) + np.array(rgb('#FFD0E8')) * on; light[117, x] = light[117, x] * (1 - on) + np.array(rgb('#FF8FCB')) * .5 * on
    for _, _, _, colour, lamps in ZONES:
        for cx in lamps:
            out[12:14, cx - 30:cx + 30] = rgb('#1E1450'); out[14:16, cx - 28:cx + 28] = mix(colour, '#FFFFFF', .3); light[14:16, cx - 28:cx + 28] = mix(colour, '#FFFFFF', .3)
    return np.clip(out, 0, 255), light


def shine(light):
    return blur(light, 1.4) * .5 + blur(light, 4) * .5 + blur(light, 10) * .38


def frame(f):
    wall, lamps = hall(f)
    g = Pic(WIDE + 40, 100)
    teleport(g, f); board(g, f); capsules(g, f); stage(g, f); audience(g, f)
    y0, h = 31, 100
    pic = {k: v[:, 10:10 + WIDE] for k, v in (('a', g.a), ('m', g.m), ('light', g.light), ('shines', g.shines))}
    down = (np.clip(np.arange(h) - 10, 0, 76) / 76)[:, None, None]
    body = np.where(pic['shines'][..., None], pic['a'], pic['a'] * np.array([.98, .95, 1.]) * (1.08 - .2 * down))
    mask, full, light = np.zeros((HIGH, WIDE)), np.zeros((HIGH, WIDE, 3)), np.zeros((HIGH, WIDE, 3))
    mask[y0:y0 + h], full[y0:y0 + h], light[y0:y0 + h] = pic['m'], body, pic['light']
    shade = blur(np.repeat(mask[..., None], 3, 2) * 255, 2.5)[..., 0] / 255 * .36
    shade[:13] = 0; shade[118:] *= .3
    out = wall * (1 - shade[..., None])
    out = out * (1 - mask[..., None]) + full * mask[..., None]
    glow = shine(light) * (1 - .4 * mask)[..., None] + shine(lamps) * (1 - .8 * mask)[..., None]
    glow[:9] = 0; glow[124:] *= .35
    return np.clip(out + glow, 0, 255)[8:124]


if __name__ == '__main__':
    sheet = np.concatenate([frame(f) for f in range(4)], 0)
    out = sys.argv[1] if len(sys.argv) > 1 else D.ASSETS + 'auction-room.png'
    Image.fromarray(u8(sheet)).convert('RGB').save(out)
