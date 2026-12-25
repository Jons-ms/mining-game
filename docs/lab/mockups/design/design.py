"""Draws the floor «Дизайн»: assets/lab/design-room.png (the lit empty room), design-body.png, design-light.png and
design-glow.png (the eight machines, one under another in the order of ROW in lab-studio.js) and design-skins.png (the
pictures of the bank cards of own coins).

Every machine is a bay of 92 x 136 native pixels (see chip.py for the way of drawing).
Run from anywhere: python3 docs/lab/mockups/design/design.py (needs Pillow and numpy). It reads building.png and never changes it.
"""
import math, os, random, sys
import numpy as np
from PIL import Image
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')) + os.sep
sys.path.insert(0, REPO + 'docs/lab/mockups/chip')
import chip as C
from chip import Pic, LINE, PALE, DEEP, rgb, mix, rainbow, blur, screen
ASSETS = REPO + 'assets/lab/'
PINK, CYAN, GOLD, GREEN, VIOLET, CORAL, WARM, BLUE = '#FF4FA8', '#3FE0FF', '#FBBF24', '#4ADE80', '#A78BFA', '#FF7E5C', '#FFE3A8', '#6E8BFF'
BAY, HIGH = 92, C.HIGH


def tones(accent, t=.24):
    return tuple(mix(c, accent, t) for c in DEEP)


def disc(g, cx, cy, r, c, lit=0., a=1.):
    for y in range(-int(r) - 1, int(r) + 2):
        for x in range(-int(r) - 1, int(r) + 2):
            if math.hypot(x, y) <= r:
                g.p(cx + x, cy + y, c(x, y) if callable(c) else c, a, lit)


def ring(g, cx, cy, r0, r1, c, lit=0.):
    for y in range(-int(r1) - 1, int(r1) + 2):
        for x in range(-int(r1) - 1, int(r1) + 2):
            if r0 < math.hypot(x, y) <= r1:
                g.p(cx + x, cy + y, c(x, y) if callable(c) else c, 1, lit)


def line(g, points, c, lit=0., thick=1):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            x, y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
            g.r(x, y, thick, thick, c, 1, lit)


def sprite(g, x, y, rows, colours, lit=0., k=1):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != '.':
                g.r(x + i * k, y + j * k, k, k, colours[ch], 1, lit)


GLYPH = {'G': ('.##', '#..', '#.#', '#.#', '.##'), 'J': ('..#', '..#', '..#', '#.#', '.#.'), 'L': ('#..', '#..', '#..', '#..', '###')}
STAR = ('...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.')
HEART = ('.##.##.', '#######', '#######', '.#####.', '..###..', '...#...')
BOLT = ('...##', '..##.', '.####', '..##.', '.##..', '.#...')
SKULL = ('.#####.', '#######', '#.###.#', '#######', '.##.##.', '..#.#..')


def lit_edge(g, x, y, w, c):
    g.r(x, y, w, 1, c, 1, .7)


# ---- 1. The painting chamber ----
def paint(f):
    g, T = Pic(), tones(PINK)
    g.box(24, -4, 14, 13, T[1], T[2], T[0])                      # the pipe that takes the paint mist away
    for y in (0, 4):
        g.r(25, y, 12, 1, T[0])
    g.box(0, 7, 60, 51, T[2], T[3], T[1])
    lit_edge(g, 5, 11, 32, '#FF8FCB')
    for i, c in enumerate((PINK, CYAN, GOLD, GREEN)):
        g.r(42 + i * 4, 11, 2, 1, c, 1, .6)
    g.r(4, 15, 52, 37, LINE)
    g.r(5, 16, 50, 35, '#160A33')
    for y in range(17, 51, 4):
        g.r(5, y, 50, 1, '#22104A')
    g.r(5, 18, 50, 2, T[3]); g.r(5, 20, 50, 1, LINE)
    x0 = 15                                                       # the card on its hooks: painted from the left
    g.r(x0 + 5, 20, 1, 9, PALE[1]); g.r(x0 + 24, 20, 1, 9, PALE[1])
    done = 14 + f * 2
    for x in range(30):
        c = mix(PINK, '#FFFFFF', .12) if x < done else '#6554C5'
        g.r(x0 + x, 29, 1, 14, c, 1, .25 if x < done else 0)
        g.p(x0 + x, 29, mix(c, '#FFFFFF', .45)); g.p(x0 + x, 42, mix(c, '#140E39', .35))
    g.r(x0 - 2, 27, 2, 18, PALE[2]); g.r(x0 + 5, 43, 16, 2, '#FFD752')
    for cx in (x0 + 8, x0 + 21):
        disc(g, cx, 36, 5, '#1C1445'); ring(g, cx, 36, 3.6, 5, '#FFFFFF' if cx < x0 + done else CYAN, .2)
        disc(g, cx, 36, 1, '#FFFFFF')
    for x, c, d in ((9 + (f % 2), PINK, 1), (49 - (f % 2), CYAN, -1)):   # two guns and their mist
        g.r(x - 2, 21, 5, 5, LINE); g.r(x - 1, 21, 3, 4, PALE[1]); g.r(x, 26, 1, 2, '#FFFFFF')
        rnd = random.Random(f * 7 + x)
        for _ in range(34):
            t = rnd.random(); w = 1 + t * 7
            px, py = x + d * t * 9 + (rnd.random() - .5) * w, 28 + t * 15
            if 5 < px < 54:
                g.p(int(px), int(py), mix(c, '#FFFFFF', rnd.random() * .5), .55, .35)
    g.r(5, 48, 50, 3, T[1])
    for x in range(6, 55, 3):
        g.r(x, 48, 1, 3, LINE)
    g.r(6, 17, 3, 26, '#FFFFFF', .10); g.r(11, 17, 1, 26, '#FFFFFF', .08)
    g.r(60, 13, 24, 4, LINE); g.r(60, 14, 23, 2, T[3])             # the tanks
    for i, (c, level) in enumerate(((PINK, 25), (CYAN, 17), (GOLD, 21))):
        x = 60 + i * 8
        g.box(x, 16, 8, 5, T[2], T[3], T[1])
        g.r(x, 20, 8, 36, LINE); g.r(x + 1, 21, 6, 34, '#1A1046')
        g.r(x + 1, 55 - level, 6, level, c, 1, .45); g.r(x + 1, 55 - level, 6, 1, mix(c, '#FFFFFF', .6), 1, .6)
        for n in range(3):
            g.p(x + 2 + (n * 2 + i) % 4, 53 - (n * 8 + f * 2 + i * 3) % (level - 2), '#FFFFFF', .8)
        g.r(x + 2, 22, 1, 31, '#FFFFFF', .28)
    g.box(0, 57, 84, 19, T[1], T[2], T[0])
    lit_edge(g, 2, 58, 80, PINK)
    for i in range(3):
        g.box(4 + i * 18, 62, 16, 10, T[0], T[2], '#1B1145'); g.r(9 + i * 18, 65, 6, 1, T[3])
    g.box(60, 62, 20, 10, T[0], T[2], '#1B1145')
    for i, c in enumerate((PINK, CYAN, GOLD)):
        g.r(63 + i * 5, 65, 3, 3, c, 1, .45)
    for x, n, c in ((8, 5, PINK), (13, 3, PINK), (47, 6, CYAN), (51, 3, CYAN)):  # drips
        g.r(x, 57, 1, n, c, 1, .3)
    return g


# ---- 2. The neon workshop ----
def neon(f):
    g, T = Pic(), tones(CYAN)
    g.box(1, 0, 82, 46, T[0], T[2], '#1B1145')
    g.r(4, 3, 76, 40, '#0D0A2B')
    for x in range(8, 80, 8):
        for y in range(7, 43, 8):
            g.p(x, y, '#241B5C')
    ring(g, 18, 18, 8, 9.8, CYAN, 1); ring(g, 18, 18, 8.6, 9.2, '#FFFFFF', 1)    # a fan of glass
    for a in range(4):
        q = a * math.pi / 2 + f * math.pi / 8
        line(g, [(18 + round(2 * math.cos(q)), 18 + round(2 * math.sin(q))), (18 + round(6.3 * math.cos(q + .45)), 18 + round(6.3 * math.sin(q + .45)))], '#9BF3FF', 1)
    on = f != 2
    heart = [(44, 27), (36, 18), (36, 13), (39, 10), (42, 10), (44, 13), (46, 10), (49, 10), (52, 13), (52, 18), (44, 27)]
    line(g, heart, PINK if on else '#6E2A58', 1 if on else .1, 2)
    line(g, [(x, y) for x, y in heart], '#FFE4F1' if on else '#8A4A74', 1 if on else 0)
    line(g, [(72, 7), (64, 19), (71, 19), (64, 31)], GOLD, 1, 2); line(g, [(72, 7), (64, 19), (71, 19), (64, 31)], '#FFF7D6', 1)
    wave = [(10 + i, 37 + round(2.4 * math.sin(i / 4 + f * .8))) for i in range(64)]
    line(g, wave, GREEN, .9, 1)
    for x in (4, 78):
        g.r(x, 21, 2, 4, PALE[1])
    g.r(1, 49, 82, 4, LINE); g.r(2, 49, 80, 2, PALE[1]); g.r(2, 51, 80, 1, T[1])  # the bench and the burner
    for x in (30, 60):
        g.r(x, 43, 3, 7, LINE); g.r(x + 1, 43, 1, 6, PALE[2])
    for i in range(38):
        hot = max(0, 1 - abs(i - 19) / 7)
        g.r(27 + i, 44, 1, 2, mix('#7FD8F2', '#FFB347', hot), 1, .3 + hot * .7)
    h = (6, 7, 5, 6)[f]
    for y in range(h):
        w = max(1, round((1 - abs(y - 2) / h) * 4))
        g.r(46 - w // 2, 57 - y - 1, w, 1, mix('#5FB4FF', '#FFFFFF', .5 - y / h / 2), 1, 1)
    g.r(43, 56, 7, 2, PALE[1])
    g.box(2, 53, 24, 23, T[1], T[2], T[0])                          # the transformer
    disc(g, 14, 62, 5.4, LINE); disc(g, 14, 62, 4.4, '#0B1748')
    line(g, [(14, 62), (14 + (-3, -2, -1, -2)[f], 59)], '#FFFFFF', .5)
    g.r(6, 71, 16, 1, CYAN, 1, .6)
    g.box(26, 58, 34, 18, T[0], T[2], '#1B1145')
    for i, c in enumerate((PINK, CYAN, GOLD, GREEN, VIOLET)):         # glass tubes in the drawer
        g.r(30 + i * 5, 62, 3, 10, LINE); g.r(31 + i * 5, 62, 1, 9, c, 1, .7)
    g.box(60, 53, 22, 23, T[1], T[2], T[0])
    for y in (58, 64, 70):
        g.r(63, y, 16, 3, LINE); g.r(64, y, 14, 2, T[0]); g.r(69, y, 4, 1, PALE[1])
    return g


# ---- 3. The plotter for stickers ----
def plot(f):
    g, T = Pic(), tones(GREEN, .26)
    for x in (6, 72):
        g.box(x, 40, 6, 36, T[1], T[2], T[0])
    g.r(3, 73, 12, 3, LINE); g.r(4, 73, 10, 2, T[2]); g.r(69, 73, 12, 3, LINE); g.r(70, 73, 10, 2, T[2])
    g.box(8, 1, 68, 12, '#D8D0FA', '#FFFFFF', '#A79BE2')              # the roll
    for y, c in ((4, '#F1EEFF'), (8, '#C4B9F2')):
        g.r(9, y, 66, 1, c)
    for x in (3, 76):
        g.box(x, -1, 6, 16, T[2], T[3], T[0])
    g.box(1, 14, 82, 22, T[2], T[3], T[1])
    g.r(5, 18, 58, 12, LINE); g.r(6, 19, 56, 10, '#0A1F1C')
    g.r(6, 21, 56, 1, PALE[1])
    x = (10, 24, 38, 24)[f]
    g.r(x, 18, 13, 11, LINE); g.r(x + 1, 19, 11, 9, PALE[2]); g.r(x + 1, 19, 11, 1, '#FFFFFF')
    for i, c in enumerate((CYAN, PINK, GOLD)):
        g.r(x + 2 + i * 3, 23, 2, 3, c, 1, .5)
    g.r(x + 6, 28, 1, 2, '#FFFFFF', 1, 1)
    g.r(66, 18, 13, 9, LINE); g.r(67, 19, 11, 7, '#0C3A2C')
    sprite(g, 69, 19, STAR, {'#': '#7BEFA6'}, .6)
    g.r(66, 30, 3, 2, GREEN, 1, .7); g.r(71, 30, 3, 2, '#1C5B40'); g.r(76, 30, 3, 2, PINK, 1, .5)
    lit_edge(g, 5, 33, 58, GREEN)
    g.r(14, 34, 54, 3, LINE)                                         # the sheet
    drop = 34 + f
    g.r(15, 35, 52, drop, '#F4F0FF'); g.r(15, 35, 52, 2, '#B9ADF2'); g.r(14, 35, 1, drop, LINE); g.r(67, 35, 1, drop, LINE); g.r(15, 35 + drop, 52, 1, LINE)
    y = 38 + f
    sprite(g, 19, y, STAR, {'#': GOLD}); sprite(g, 33, y, HEART, {'#': PINK}); sprite(g, 48, y, SKULL, {'#': '#5B4DB0'}); sprite(g, 60, y, BOLT, {'#': '#1689B8'})
    y += 12
    if y + 7 < 35 + drop:
        disc(g, 22, y + 3, 3.4, GREEN); sprite(g, 33, y, STAR, {'#': CYAN}); sprite(g, 48, y, HEART, {'#': '#FF7E5C'}); disc(g, 62, y + 3, 3, VIOLET)
    y += 11
    if y + 5 < 35 + drop:
        sprite(g, 20, y, BOLT, {'#': PINK}); sprite(g, 33, y, HEART, {'#': GOLD}); sprite(g, 48, y, STAR, {'#': GREEN})
    for y in range(37, 35 + drop, 3):
        g.p(16, y, '#C4B9F2'); g.p(65, y, '#C4B9F2')
    return g


# ---- 4. The engraver ----
def grave(f):
    g, T = Pic(), tones(CORAL, .22)
    for x in (2, 74):
        g.box(x, 6, 8, 52, T[2], T[3], T[1])
        for y in range(12, 54, 5):
            g.r(x + 3, y, 2, 2, T[0])
    g.box(0, 1, 84, 10, T[2], T[3], T[1])
    lit_edge(g, 6, 4, 40, CORAL)
    for i in range(5):
        g.r(66 + i * 3, 4, 2, 1, ('#FFFFFF', CORAL, GOLD)[(i + f) % 3], 1, .5)
    g.r(14, 24, 56, 32, LINE); g.r(15, 25, 54, 30, '#8E84C4')          # the plate
    for y in range(26, 55, 2):
        g.r(15, y, 54, 1, '#9A90D0')
    g.r(15, 25, 54, 1, '#E4DEFF'); g.r(15, 54, 54, 1, '#5D549A')
    for x, y in ((17, 27), (65, 27), (17, 51), (65, 51)):
        g.r(x, y, 2, 2, '#4C457E')
    done = 27 + f * 2
    for n, ch in enumerate('GG'):
        for j, row in enumerate(GLYPH[ch]):
            for i, on in enumerate(row):
                if on == '#':
                    x, y = 24 + n * 20 + i * 5, 29 + j * 4
                    for a in range(5):
                        ready = x + a < 24 + done
                        g.r(x + a, y, 1, 4, '#FFB08F' if ready else '#7D73B4', 1, .75 if ready else 0)
                        if ready:
                            g.p(x + a, y, '#FFFFFF', 1, .8)
    head = 24 + done
    g.r(4, 13, 76, 3, LINE); g.r(4, 14, 76, 1, PALE[1])
    g.box(head - 7, 10, 15, 11, PALE[1], PALE[3], PALE[0]); g.r(head - 2, 20, 5, 3, LINE); g.r(head - 1, 20, 3, 2, PALE[2])
    g.r(head - 4, 13, 9, 1, CORAL, 1, .8); g.r(head - 4, 16, 4, 1, PALE[0])
    aim = 31 + (f * 5) % 17
    for y in range(23, aim + 1):
        g.p(head, y, '#FFFFFF', 1, 1); g.p(head - 1, y, CORAL, .7, .8); g.p(head + 1, y, CORAL, .7, .8)
    for dx, dy in ((-3, -2), (3, -3), (-4, 1), (4, 1), (2, 3), (-2, 3), (5, -1))[f % 2::1]:
        g.p(head + dx, aim + dy, '#FFE3A8', 1, 1)
    g.box(0, 57, 84, 19, T[1], T[2], T[0])
    g.r(1, 57, 82, 1, PALE[1])
    g.r(6, 62, 34, 10, LINE); g.r(7, 63, 32, 8, '#2A0F1E')
    for i in range(30):
        h = 1 + round(abs(math.sin(i * .55 + f)) * 5)
        g.r(8 + i, 70 - h, 1, h, CORAL, 1, .5)
    for i in range(4):
        g.box(45 + i * 9, 62, 7, 10, T[0], T[2], '#1B1145'); g.r(47 + i * 9, 64 + (i * 2 + f) % 5, 3, 2, PALE[2])
    return g


# ---- 5. The coin press ----
def coin(g, x, y, w=13, h=4, lit=.35):
    g.r(x, y, w, h, LINE)
    g.r(x + 1, y, w - 2, 1, '#FFF3B0', 1, lit); g.r(x + 1, y + 1, w - 2, h - 2, '#F5A623', 1, lit * .6)
    for i in range(x + 2, x + w - 2, 2):
        g.r(i, y + 1, 1, h - 2, '#C9770F')


def press(f):
    g, T = Pic(), tones(GOLD, .22)
    down = (0, 5, 9, 4)[f]
    for x in (12, 60):
        g.box(x, 8, 10, 50, T[2], T[3], T[1]); g.r(x + 3, 12, 1, 44, T[3]); g.r(x + 6, 12, 1, 44, T[0])
    g.box(6, 2, 70, 13, T[2], T[3], T[1])
    for i in range(8):
        for k in range(4):
            g.r(10 + i * 8 + k, 8 - k + 2, 4, 1, GOLD if i % 2 == 0 else '#2A1A3C', 1, .25 if i % 2 == 0 else 0)
    ring(g, 41, -1, 8, 10.4, LINE); ring(g, 41, -1, 8.6, 9.8, GOLD, .3)   # the wheel
    for a in range(3):
        q = a * math.pi / 3 + f * math.pi / 12
        line(g, [(41 - round(8 * math.cos(q)), -1 - round(8 * math.sin(q))), (41 + round(8 * math.cos(q)), -1 + round(8 * math.sin(q)))], '#FFD98A')
    disc(g, 41, -1, 2.2, '#FFFFFF', .3)
    g.r(37, 14, 9, 10 + down, LINE); g.r(38, 14, 7, 9 + down, PALE[1])
    for y in range(15, 23 + down, 2):
        g.r(38, y, 7, 1, PALE[0])
    g.r(39, 14, 1, 9 + down, PALE[3])
    g.box(24, 22 + down, 35, 9, T[3], PALE[2], T[1]); g.r(28, 26 + down, 27, 1, GOLD, 1, .5)
    g.box(33, 30 + down, 17, 6, PALE[1], PALE[3], PALE[0])
    hit = f == 2
    g.box(24, 49, 35, 9, T[1], T[3], T[0]); g.r(33, 47, 17, 3, LINE); g.r(34, 47, 15, 2, PALE[1])
    coin(g, 35, 44, 13, 4, 1 if hit else .5)
    if hit:
        for dx, dy in ((-12, -3), (-9, -7), (12, -4), (9, -8), (-14, 1), (14, 1), (6, -3), (-6, -2)):
            g.p(41 + dx, 44 + dy, '#FFF7D6', 1, 1)
    g.box(0, 57, 84, 19, T[1], T[2], T[0]); lit_edge(g, 2, 58, 80, GOLD)
    for n, h in ((72, 5), (62, 3)):
        for i in range(h):
            coin(g, n - 2, 54 - i * 3, 13, 4)
    g.r(4, 62, 26, 10, LINE); g.r(5, 63, 24, 8, '#241503')
    disc(g, 10, 67, 3, GOLD, .7); disc(g, 10, 67, 1, '#241503'); g.r(16, 65, 10, 1, '#FFD98A', 1, .5); g.r(16, 68, 6 + f, 1, GOLD, 1, .5)
    g.box(34, 62, 22, 10, T[0], T[2], '#1B1145'); g.r(41, 65, 8, 1, PALE[1])
    for i in range(5):
        g.r(60 + i * 4, 66, 3, 3, GOLD if i <= f else '#4A3410', 1, .5 if i <= f else 0)
    return g


# ---- 6. The printer of bank cards ----
def card_print(f):
    g, T = Pic(), tones(VIOLET, .28)
    g.box(4, 0, 62, 42, T[2], T[3], T[1])
    g.r(8, 4, 54, 32, LINE)
    for y in range(30):                                              # the picture on its screen
        t = y / 21
        for x in range(52):
            c = mix('#1B1250', '#FF6FB0', min(1, t)) if y < 21 else mix('#2B1B70', '#140C3E', (y - 21) / 9)
            g.p(9 + x, 5 + y, c, 1, .32)
    disc(g, 41, 20, 7, lambda x, y: '#FFD98A' if y < 1 or y % 2 else '#FF9FB0', .8)
    for x, y in ((14, 8), (20, 12), (27, 7), (33, 10), (52, 8), (57, 13), (47, 6)):
        g.p(x, y, '#FFFFFF', 1, .7)
    for x in range(52):
        h = round(5 + 4 * math.sin(x / 5) + 3 * math.sin(x / 2.3 + 1))
        for y in range(max(0, h)):
            g.p(9 + x, 26 - y, '#3A2489' if y < h - 1 else '#8B6CFF', 1, .2)
    for i in range(6):
        g.r(33 + (i * 5 + f) % 16, 28 + i, 5, 1, '#FF9FB0', .8, .5)
    lit_edge(g, 8, 38, 30, VIOLET); g.r(44, 38, 3, 2, GREEN, 1, .8); g.r(49, 38, 3, 2, GOLD, 1, .6); g.r(54, 38, 3, 2, PINK, 1, .6)
    g.box(66, 10, 16, 48, T[1], T[2], T[0])                          # ink
    for i, c in enumerate((CYAN, PINK, GOLD, '#F1EEFF')):
        g.r(69, 14 + i * 10, 10, 8, LINE); g.r(70, 15 + i * 10, 8, 6, '#1A1046'); w = (6, 4, 7, 5)[i]
        g.r(70, 15 + i * 10, w, 6, c, 1, .45)
    g.box(0, 42, 84, 34, T[1], T[2], T[0])
    g.r(1, 42, 82, 1, PALE[1])
    g.r(8, 47, 46, 4, LINE); g.r(9, 48, 44, 2, '#05030F')
    out = 13 + f * 2                                                 # a card comes out
    g.r(12, 49, 38, out + 1, LINE)
    for y in range(out):
        for x in range(36):
            s = y + 23 - out
            c = mix('#1B1250', '#FF6FB0', min(1, s / 15)) if s < 16 else '#2B1B70'
            if math.hypot(x - 25, s - 14) < 5 and s < 16:
                c = rgb('#FFD98A')
            g.p(13 + x, 49 + y, c, 1, .3)
        g.p(13, 49 + y, '#C4B5FD', 1, .4); g.p(48, 49 + y, '#C4B5FD', 1, .4)
    g.r(13, 48 + out, 36, 1, '#C4B5FD', 1, .4)
    if out > 9:
        g.r(16, 49 + out - 9, 6, 4, '#FFD752', 1, .3); g.r(16, 49 + out - 3, 16, 1, '#FFFFFF', .7)
    g.r(9, 48, 44, 1, '#05030F')
    for i, c in enumerate((PINK, CYAN, GREEN, GOLD)):                 # cards that are ready
        g.r(59, 69 - i * 4, 20, 4, LINE); g.r(60, 69 - i * 4, 18, 2, c, 1, .3); g.r(60, 71 - i * 4, 18, 1, mix(c, LINE, .5))
    return g


# ---- 7. The showcase: the player's work is shown inside by the page ----
def show(f, card=True):
    g, T = Pic(), tones('#E6C27A', .16)
    g.box(22, -6, 40, 6, T[1], T[2], T[0])
    for x in (28, 41, 54):
        g.r(x - 2, 0, 5, 3, LINE); g.r(x - 1, 0, 3, 2, '#FFF7D6', 1, 1)
    g.r(7, 6, 70, 50, LINE)
    for y in range(48):
        for x in range(68):
            beam = max(0, 1 - abs(x - 34) / (14 + y * .55)) * (1 - y / 90)
            g.p(8 + x, 7 + y, mix('#1A1150', '#C79BFF', beam * .62), 1, beam * .2)
    g.r(7, 6, 70, 2, '#F6D98E'); g.r(7, 54, 70, 2, '#C99A3F'); g.r(7, 6, 2, 50, '#F6D98E'); g.r(75, 6, 2, 50, '#C99A3F')
    g.r(6, 5, 72, 1, LINE); g.r(6, 56, 72, 1, LINE); g.r(6, 5, 1, 52, LINE); g.r(77, 5, 1, 52, LINE)
    for i in range(16):
        g.p(13 + i, 24 - i, '#FFFFFF', .35); g.p(16 + i, 24 - i, '#FFFFFF', .22); g.p(17 + i, 24 - i, '#FFFFFF', .22)
        g.p(56 + i, 50 - i, '#FFFFFF', .16)
    g.r(18, 50, 48, 4, LINE); g.r(19, 50, 46, 1, '#FF9CCB'); g.r(19, 51, 46, 3, '#B8237A')   # velvet
    for i, (x, y) in enumerate(((14, 14), (69, 20), (62, 40), (20, 42))):
        if (i + f) % 4 == 0:
            for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                g.p(x + dx, y + dy, '#FFFFFF', 1, 1)
    g.box(12, 57, 60, 8, T[2], '#F6D98E', T[0]); g.box(6, 64, 72, 12, T[1], T[3], T[0])
    g.r(27, 60, 30, 3, '#F6D98E', 1, .3); g.r(28, 61, 28, 1, '#7A5518')
    lit_edge(g, 8, 65, 68, '#FFE3A8')
    for x in (1, 80):                                                # posts of the rope
        g.r(x - 1, 48, 4, 28, LINE); g.r(x, 49, 2, 26, '#E0B04A'); g.r(x - 1, 46, 4, 3, '#F6D98E'); g.r(x - 1, 74, 4, 2, '#C99A3F')
    return g


# ---- 8. The window: a quiet corner with a sofa ----
def view(f):
    g, T = Pic(), tones(BLUE, .2)
    g.box(8, 0, 68, 44, T[1], T[3], T[0])
    g.r(11, 3, 62, 38, LINE)
    rnd = random.Random(4)
    for y in range(36):
        for x in range(60):
            g.p(12 + x, 4 + y, mix('#150C48', '#C2478F', min(1, max(0, (y - 5) / 26))), 1, .16)
    for i in range(26):
        x, y = rnd.randrange(60), rnd.randrange(18)
        if (i + f) % 5:
            g.p(12 + x, 4 + y, '#FFFFFF' if i % 3 else CYAN, .9, .3)
    disc(g, 58, 13, 5, '#F3E6FF', .6); disc(g, 60, 12, 4, '#2A1660')
    x = 0
    while x < 60:
        w, h = rnd.randrange(6, 11), rnd.randrange(8, 23)
        w = min(w, 60 - x)
        g.r(12 + x, 40 - h, w, h, '#1B1052'); g.r(12 + x, 40 - h, w, 1, '#7C5FE0', 1, .3)
        for wy in range(41 - h + 1, 39, 3):
            for wx in range(x + 1, x + w - 1, 2):
                if rnd.random() < .42:
                    g.p(12 + wx, wy, rnd.choice((GOLD, CYAN, PINK, '#FFFFFF')), 1, .4)
        x += w
    g.r(41, 3, 2, 38, T[2]); g.r(11, 21, 62, 2, T[2]); g.r(41, 3, 1, 38, LINE)
    S = tones(PINK, .38)                                             # the sofa
    g.box(12, 50, 52, 16, S[2], S[3], S[1]); g.r(38, 52, 1, 12, S[1])
    g.box(8, 55, 9, 18, S[2], S[3], S[0]); g.box(59, 55, 9, 18, S[2], S[3], S[0]); g.box(15, 62, 46, 9, S[3], '#FFB3DA', S[1]); g.r(38, 63, 1, 7, S[1])
    g.r(11, 73, 4, 3, LINE); g.r(61, 73, 4, 3, LINE)
    g.box(71, 64, 11, 12, '#7A3FB0', '#B07CF0', '#4B2380')              # a plant
    for x0, y0, x1, y1 in ((76, 64, 71, 52), (76, 64, 76, 47), (76, 64, 81, 53), (76, 64, 73, 57), (76, 64, 83, 59)):
        line(g, [(x0, y0), (x1, y1)], '#2FA86A', 0, 2); g.p(x1, y1, '#7BEFA6')
    return g


ROOM = [('paint', paint, PINK), ('neon', neon, CYAN), ('plot', plot, GREEN), ('grave', grave, CORAL), ('press', press, GOLD), ('print', card_print, VIOLET), ('show', show, WARM), ('view', view, BLUE)]

# ---- The empty lit wall ----
A = C.EMPTY[C.TOP:C.TOP + HIGH]
rows = np.mean([A[:, x] / C.light([x], C.LAMPS, C.COLOURS)[:, 0] for x in (478, 479, 384)], 0)
DARK = C.EMPTY[304:304 + HIGH, 16:752]


def wall_marks(w):
    """Seams and rivets of the wall as in the workshop: they fall on the borders and inside of every bay."""
    m = np.ones((HIGH, w, 3))
    for x0 in range(0, w, BAY):
        for x in (0, 41):
            m[20:98, (x0 + x) % w] *= (.62, .58, .77); m[20:98, (x0 + x + 1) % w] *= (1.25, 1.28, 1.14)
        for x in (4, 37, 45, 88):
            for y in (28, 74):
                m[y, x0 + x] *= (1.5, 1.55, 1.3)
    return m


MARKS = wall_marks(736)
FALL = 92  # the light of a lamp goes on over the two neighbours


def light_of(colour):
    """What one lamp adds to the wall, 92 pixels to both sides (added to the picture under it)."""
    w = BAY + 2 * FALL
    xs, c = np.arange(w), rgb(colour)[None] / 255
    lit = C.light(xs, [w / 2 - .5], c) - C.light(xs, [1e5], c)
    lit *= rows[:, None] * np.concatenate([MARKS[:, :BAY]] * 3, 1)
    edge = np.clip(np.minimum(xs, w - 1 - xs) / 46, 0, 1)[None, :, None]
    lit *= edge
    lit[:12] = 0; lit[124:] = 0
    floor = np.exp(-((xs - w / 2) / 40.) ** 2)[None, :, None] * rgb(colour)[None, None] * .16
    lit[117:123] += np.repeat(floor, 6, 0)
    return np.clip(lit, 0, 255)


def base():
    out = DARK.copy()
    amb = C.light(np.arange(736), [1e5], [[0, 0, 0]]) * rows[:, None] * MARKS
    out[12:117] = np.maximum(amb[12:117] * 1.05, 0)
    out[117:124] = DARK[117:124, 200:201] * 1.15
    for x in range(20, 736, 24):
        out[118:123, x] *= .66
    return np.clip(out, 0, 255)


def body(pic, colour):
    """RGBA of the machine with its lamp and shadow, and the light it gives (to be added)."""
    h, w = pic.m.shape
    H, W = HIGH, BAY + 20
    rgbp, a, glow = np.zeros((H, W, 3)), np.zeros((H, W)), np.zeros((H, W, 3))
    y0, x0 = 31, 4
    down = (np.clip(np.arange(h) - 10, 0, 76) / 76)[:, None, None]
    b = np.where(pic.shines[..., None], pic.a, pic.a * np.array([.95, .92, 1.]) * (1.04 - .26 * down))
    mask = np.zeros((H, W)); mask[y0:y0 + h, x0:x0 + w] = pic.m
    shade = blur(np.repeat(mask[..., None], 3, 2) * 255, 2.5)[..., 0] / 255 * .42
    shade[:13] = 0; shade[118:] *= .4
    full = np.zeros((H, W, 3)); full[y0:y0 + h, x0:x0 + w] = b
    a = mask + (1 - mask) * shade
    rgbp = np.where(a[..., None] > 0, full * (mask / np.maximum(a, 1e-6))[..., None], 0)
    g = np.zeros((H, W, 3)); g[y0:y0 + h, x0:x0 + w] = pic.light
    tube = mix(colour, '#FFFFFF', .22)
    cx = W // 2
    for y, x1, x2, c in ((12, cx - 30, cx + 30, rgb('#1E1450')), (13, cx - 30, cx + 30, rgb('#1E1450')), (14, cx - 28, cx + 28, tube), (15, cx - 28, cx + 28, tube)):
        rgbp[y, x1:x2], a[y, x1:x2] = c, 1
    g[14:16, cx - 28:cx + 28] = tube
    glow = blur(g, 1.4) * .5 + blur(g, 4) * .6 + blur(g, 10) * .55
    glow *= (1 - .35 * mask)[..., None]
    glow[:9] = 0; glow[124:] *= .35
    return np.dstack([np.clip(rgbp, 0, 255), a * 255]), np.clip(glow, 0, 255)


def u8(a):
    return np.clip(a, 0, 255).round().astype('uint8')


ROWS = ['paint', 'neon', 'plot', 'grave', 'press', 'print', 'show', 'view']  # ROW in lab-studio.js


def stack(pictures, mode):
    w, h = pictures[0].size
    sheet = Image.new(mode, (w, h * len(pictures)))
    for i, picture in enumerate(pictures):
        sheet.paste(picture, (0, i * h))
    return sheet


if __name__ == '__main__':
    Image.fromarray(u8(base())).convert('RGB').crop((0, 8, 736, 124)).save(ASSETS + 'design-room.png', optimize=True)
    made = {}
    for name, fn, colour in ROOM:
        frames = [body(fn(f), colour) for f in range(4)]
        side = lambda layer: Image.fromarray(u8(np.concatenate([x[layer] for x in frames], 1)))
        made[name] = (side(0).convert('RGBA'), Image.fromarray(u8(light_of(colour))).convert('RGB'), side(1).convert('RGB'))
    for layer, (name, mode) in enumerate([('body', 'RGBA'), ('light', 'RGB'), ('glow', 'RGB')]):
        stack([made[room][layer] for room in ROWS], mode).save(ASSETS + f'design-{name}.png', optimize=True)
    sys.path.insert(0, REPO + 'docs/lab/mockups/vault-cards')
    import skins
    stack([skins.draw(draw, colour) for _, _, colour, draw in skins.SKINS], 'RGB').save(ASSETS + 'design-skins.png', optimize=True)
