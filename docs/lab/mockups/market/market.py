"""Draws the floor «Ринок монет»: the quiet hall at four times of the day, each picture in 4 frames, one under another (736 x 116 native pixels each).

    assets/lab/market-room-morning.png, market-room-day.png, market-room.png (the evening), market-room-night.png

The top floor: one long window over the city and the sea, and only three things in the room, each with a meaning of its own.
From left to right: five lamps of liquid light, one for every coin a player may create; a glass table for the coins the player has bought;
and, next to the lift, a stand where one coin of the market turns in front of the sun or the moon, which is why it is always behind the stand.
Between them there is only a sofa with somebody who looks at the city. What is in the lamps, over the table and on the stand is put there by the page (lab-exchange.js).
The city, the sea and the room are the same in all four pictures (TIMES), only the light is different, so the page may fade one into another.
Run from anywhere: python3 docs/lab/mockups/market/market.py [folder] (needs Pillow, numpy and git with the commit BEFORE of chip.py).
"""
import math, os, random, sys
import numpy as np
from PIL import Image
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')) + os.sep
sys.path.insert(0, REPO + 'docs/lab/mockups/auction')
import auction as A
import design as D
from auction import WIDE, HIGH, oval, smooth
from design import C, disc, line, u8
from chip import Pic, LINE, rgb, mix, blur
PEACH, SKY, LILAC = '#FFC59A', '#9BD8FF', '#C9A8FF'
LAMPS = (20, 60, 100, 140, 180)                                        # the middles of the lamps
TABLE = (268, 392)
STAND = 676
TOP, SEA, SILL = 20, 88, 100                                           # rows of the hall: the window, the horizon, its lower edge

# What the light does at every time of the day.
#  sky: [part of the height, colour]; stars: [how many, how bright]; sun: [x, y, radius, upper colour, lower colour] (the moon at night);
#  halo: [colour, strength, width, power]; far, near: [wall, colour of a window, part of the lit ones, how much of the sky is in the wall];
#  side: the light on the walls that look at the sun; sea: [colour it is mixed with, how much of it above, below]; foam, path: the light on the water;
#  room: colours of the ceiling lamp, the edge of the window, the wall below it, the floor, the light on the floor; rim: the light on the one who sits.
TIMES = {
    'morning': {
        'file': 'market-room-morning.png',
        'sky': ((0, '#4B78D8'), (.28, '#8AA2EE'), (.5, '#C6B6F0'), (.7, '#FFC4CC'), (.87, '#FFDDB4'), (1, '#FFF0C2')),
        'stars': (14, .4), 'sun': (676, 74, 38, '#FFF9DC', '#FFC765'), 'halo': ('#FFE3A0', .8, 120, 1.9),
        'far': ('#A79FDC', '#FFF1C4', .05, .34), 'near': ('#6A5FB2', '#FFE7A0', .06, .12), 'side': ('#FFE2A8', .6), 'mist': ('#FFE9DA', .62),
        'sea': ('#5E78D0', .3, .3), 'foam': ('#FFF3D6', .45), 'path': '#FFFBE0',
        'room': ('#FFD9B0', '#FFE3B8', '#4A34A4', '#261A68', '#9A6BD0', '#FFDFA0'), 'rim': '#FFE0A0'},
    'day': {
        'file': 'market-room-day.png',
        'sky': ((0, '#2272DC'), (.35, '#4A9DF2'), (.7, '#8ACBFC'), (1, '#D6F2FF')),
        'stars': (0, 0), 'sun': (676, 60, 36, '#FFFFFF', '#FFE98C'), 'halo': ('#FFF8D8', .8, 100, 2),
        'far': ('#86AEE6', '#D8F1FF', .3, .3), 'near': ('#4668BE', '#A8DCFF', .4, .06), 'side': ('#EAF6FF', .55), 'mist': ('#D6F2FF', .3),
        'sea': ('#1478C8', .5, .3), 'foam': ('#FFFFFF', .5), 'path': '#FFFFFF',
        'room': ('#CFE9FF', '#E8F8FF', '#5440B4', '#2C2078', '#7C86E0', '#FFF6D0'), 'rim': '#E2F4FF'},
    'evening': {
        'file': 'market-room.png',
        'sky': ((0, '#15105A'), (.3, '#3A21A0'), (.55, '#7B35C4'), (.75, '#D257B8'), (.9, '#FF8FA6'), (1, '#FFC79C')),
        'stars': (70, 1), 'sun': (676, 62, 41, '#FFE2B8', '#FF8AA0'), 'spots': ('#E88FA8', .07), 'halo': ('#FF9FB8', .55, 95, 2.2),
        'far': ('#6A2FA0', '#FFB0C8', .10, .28), 'near': ('#24145E', '#FFD98A', .17, .06),
        'sea': ('#1A1260', .3, .35), 'foam': ('#FFC9C0', .4), 'path': '#FFE9CF',
        'room': ('#F0A0C8', '#FFB9C4', '#3A248A', '#1D1254', '#7A3FB8', '#FFB59A'), 'rim': '#FF9FB8'},
    'night': {
        'file': 'market-room-night.png',
        'sky': ((0, '#04052A'), (.4, '#0C1050'), (.7, '#22238A'), (.88, '#4636AC'), (1, '#7450C4')),
        'stars': (190, 1.1), 'sun': (676, 58, 38, '#FBFCFF', '#A9B9F6'), 'spots': ('#8C9BDC', .32), 'halo': ('#7F95F0', .42, 80, 2.2),
        'far': ('#2C2884', '#FFC27A', .26, .1), 'near': ('#0C0A34', '#FFD98A', .34, .03),
        'sea': ('#080A34', .5, .3), 'foam': ('#8FA6F4', .3), 'path': '#E6EDFF',
        'room': ('#8E7CF0', '#7F92F0', '#241A6A', '#120C40', '#3A3098', '#A9BCFF'), 'rim': '#A9BEFF'},
}


def sky(T, t):
    t = min(1, max(0, t))
    for (a, ca), (b, cb) in zip(T['sky'], T['sky'][1:]):
        if t <= b:
            return mix(ca, cb, (t - a) / (b - a))
    return rgb(T['sky'][-1][1])


def skyline(seed, low, high, step):
    """The roofs: the row where the houses begin, for every column. They get lower towards the sea at the right."""
    rnd, roofs, x = random.Random(seed), np.full(WIDE, SEA), 0
    while x < WIDE:
        w = rnd.randrange(*step)
        fall = 1 - float(smooth((x - 380) / 250))
        h = round(rnd.uniform(low, high) * fall)
        roofs[x:x + w] = SEA - h
        if h > low * 1.3 and w > 9:                                    # a narrower top on the tall ones
            roofs[x + 3:x + w - 3] -= rnd.randrange(3, 8)
        x += w + rnd.choice((0, 0, 1, 2))
    return roofs


FAR, NEAR = skyline(4, 12, 30, (7, 17)), skyline(12, 5, 21, (10, 26))
RND = random.Random(8)
STARS = [(RND.randrange(WIDE), RND.randrange(TOP + 2, 52), RND.random()) for _ in range(70)]
CLOUDS = [(RND.randrange(-40, WIDE), RND.randrange(48, 80), RND.randrange(50, 150), RND.randrange(2, 4)) for _ in range(15)]
STARS += [(RND.randrange(WIDE), RND.randrange(TOP + 1, 68), RND.random() ** 1.6) for _ in range(120)]   # only the night has them
HEAPS = [(34, 37, 1.), (128, 47, .7), (214, 33, 1.15), (318, 45, .8), (405, 34, 1.), (468, 49, .65), (548, 38, .9)]   # the white clouds of the day: x, y, size
GULLS = {'morning': ((428, 44), (446, 38), (461, 47), (300, 36)), 'day': ((590, 66), (606, 60), (352, 57))}
SAILS = {'morning': ((618, .8), (438, .6)), 'day': ((612, .9), (628, .6), (470, .7))}
TOWERS = [x for x in range(4, WIDE - 4) if FAR[x] < 58 and FAR[x - 1] > FAR[x]]   # the tall ones: red lights at night


def heaps(out):
    """White clouds with a flat bottom: heaps of balls, lit from above."""
    for n, (cx, cy, k) in enumerate(HEAPS):
        rnd = random.Random(n + 3)
        balls = [(cx + (i - 2.5) * 9 * k, cy - rnd.uniform(0, 4) * k, (5 + 4 * math.sin((i + .5) / 6 * math.pi) + rnd.uniform(-1, 1)) * k) for i in range(6)]
        low = cy + round(3 * k)
        for y in range(TOP, low):
            for x in range(max(0, int(cx - 40 * k)), min(WIDE, int(cx + 40 * k))):
                deep = max((r - math.hypot(x - bx, y - by)) / r for bx, by, r in balls)
                if deep > 0:
                    up = min((y - (by - r)) / (2 * r) for bx, by, r in balls if math.hypot(x - bx, y - by) < r)
                    c = '#FFFFFF' if up < .42 else '#E4F1FF' if up < .66 or y < low - 2 else '#BCD9F8'
                    out[y, x] = mix(out[y, x], c, .94 if deep > .12 else .6)


def city(T, out, light, f, roofs, wall, lit, chance, air):
    far, side, mist = roofs is FAR, T.get('side'), T.get('mist')
    for x in range(WIDE):
        for y in range(int(roofs[x]), SEA):
            out[y, x] = mix(mix(wall, sky(T, (y - TOP) / (SEA - TOP)), air), wall, .3)
        if side:                                                       # the sun stands at the right: that side and the roofs are lit
            right = int(roofs[min(WIDE - 1, x + 1)])
            for y in range(int(roofs[x]), min(SEA, right)):
                out[y, x] = mix(out[y, x], side[0], side[1])
            if roofs[x] < SEA:
                out[int(roofs[x]), x] = mix(out[int(roofs[x]), x], side[0], side[1] * .8)
    rnd = random.Random(len(lit) + int(chance * 100))
    for x in range(1, WIDE - 1, 3):
        for y in range(int(max(roofs[x - 1:x + 2])) + 2, SEA - 1, 3):
            if rnd.random() < chance:
                c = lit if rnd.random() < .75 else '#7FE3FF'
                on = not (rnd.random() < .06 and f == 2)               # now and then somebody switches the light off
                if T is TIMES['day']:                                  # by day it is only the sky in the glass
                    out[y, x] = mix(out[y, x], c, .3 if far else .45)
                else:
                    out[y, x] = mix(out[y, x], c, .9 if on else .2); light[y, x] = np.array(rgb(c)) * (.35 if on else 0)
    if mist:                                                           # the air over the water
        for y in range(SEA - 22, SEA):
            k = ((y - SEA + 22) / 22) ** 1.6 * mist[1] * (1 if far else .5)
            for x in np.nonzero(roofs <= y)[0]:
                out[y, x] = mix(out[y, x], mist[0], k)


def view(T, f):
    """What is outside. Returns the picture and the light that comes from it."""
    name = next(key for key in TIMES if TIMES[key] is T)
    out, light = np.zeros((HIGH, WIDE, 3)), np.zeros((HIGH, WIDE, 3))
    mx, my, mr, high, low = T['sun']
    for y in range(TOP, SEA):
        out[y] = sky(T, (y - TOP) / (SEA - TOP) + (.012 if y % 2 else 0))
    many, bright = T['stars']
    for n, (x, y, k) in enumerate(STARS[:many]):
        shine = .85 if (n + f) % 4 else .35                            # they twinkle one after another
        out[y, x] = mix(out[y, x], '#FFFFFF', min(1, k * shine * bright))
    ys, xs = np.mgrid[TOP:SEA, 0:WIDE]
    far = np.hypot(xs - mx, ys - my)
    colour, strength, width, power = T['halo']
    halo = np.clip(1 - (far - mr) / width, 0, 1)[..., None] ** power
    out[TOP:SEA] = out[TOP:SEA] * (1 - halo * strength) + np.array(rgb(colour)) * halo * strength
    face = far <= mr
    tone = np.clip((ys - (my - mr)) / (1.7 * mr), 0, 1)[..., None]
    moon = np.array(rgb(high)) * (1 - tone) + np.array(rgb(low)) * tone
    out[TOP:SEA][face] = moon[face]; light[TOP:SEA][face] = moon[face] * .05
    if 'spots' in T:
        for dx, dy, r in ((-17, -16, 7), (15, -22, 5), (24, 2, 6), (-26, 6, 5), (4, 12, 8), (-6, -30, 4)):
            spot = np.hypot(xs - mx - dx, (ys - my - dy) * 1.1) <= r
            c, k = T['spots']
            out[TOP:SEA][spot & face] = out[TOP:SEA][spot & face] * (1 - k) + np.array(rgb(c)) * k
    if name == 'day':
        heaps(out)
    else:
        above, below, k = {'morning': ('#FFFFFF', '#FFB9B4', .5), 'evening': ('#FFD9E6', '#D07AD0', .42), 'night': ('#5A5CC0', '#2A2C80', .3)}[name]
        for x, y, w, h in CLOUDS:                                      # long flat clouds
            for j in range(h):
                a, b = x + j * 7, x + w - j * 11
                for i in range(max(0, a), min(WIDE, b)):
                    out[y + j, i] = mix(out[y + j, i], above if j == 0 else below, k if j == 0 else k / 1.4)
    city(T, out, light, f, FAR, *T['far']); city(T, out, light, f, NEAR, *T['near'])
    if name == 'night':
        for n, x in enumerate(TOWERS):                                 # a mast with a red light that goes on and off
            y = int(FAR[x + 2])
            out[y - 4:y, x + 2] = rgb('#242070')
            on = (n + f) % 2 == 0
            out[y - 5, x + 2] = rgb('#FF5A7A' if on else '#7A2A5A'); light[y - 5, x + 2] = np.array(rgb('#FF4870')) * (1.1 if on else 0)
    if name in GULLS:
        ink = {'morning': '#5A4FA0', 'day': '#FFFFFF'}[name]
        for n, (x, y) in enumerate(GULLS[name]):                       # the gulls: the wings go up and down
            up = (n + f) % 2
            for dx, dy in ((-3, 0), (-2, -1), (-1, 0), (0, 1), (1, 0), (2, -1), (3, 0)) if up else ((-3, 1), (-2, 0), (-1, 0), (0, 1), (1, 0), (2, 0), (3, 1)):
                out[y + dy, x + dx] = rgb(ink)
    (c, above, below), (foam, k) = T['sea'], T['foam']
    for y in range(SEA, SILL):                                         # the sea: the sky upside down, with slow lines of light
        t = (y - SEA) / (SILL - SEA)
        row = mix(sky(T, 1 - t * .75), c, above + below * t)
        out[y] = row
        for x in range(WIDE):
            wave = math.sin(x * .21 + y * 2.3 + f * .8) + math.sin(x * .083 - y * 1.7 + f * .5)
            if wave > 1.25:
                out[y, x] = mix(row, foam, k)
        if name == 'night' and y < SEA + 8:                            # the lights of the city in the water
            for x in range(1, WIDE - 1, 3):
                sum_ = light[SEA - 18:SEA, x].sum(0)
                if sum_.max() > 60 and math.sin(x * 1.7 + y * 2.1 + f * 1.3) > -.2:
                    out[y, x] = np.minimum(255, out[y, x] + sum_ * .45 * (1 - (y - SEA) / 8))
        w = 13 + (y - SEA) * 1.7                                       # the path of the sun or the moon
        for x in range(int(mx - w), min(WIDE, int(mx + w))):
            if (math.sin(x * .9 + y * 3.1 + f * 1.1) + (1 - abs(x - mx) / w)) > .35:
                out[y, x] = mix(out[y, x], T['path'], .75); light[y, x] = np.array(rgb('#FFC9A8' if name == 'evening' else T['path'])) * .12
    for x, k in SAILS.get(name, ()):                                   # sails far away
        h = round(11 * k)
        for j in range(h):
            for i in range(round(j * .55) + 1):
                out[SEA + 1 - h + j, x + i] = rgb('#FFFFFF' if name == 'day' else '#FFF2DC')
            for i in range(round(j * .3)):
                out[SEA + 1 - h + j, x - 2 - i] = rgb('#D4E6FA' if name == 'day' else '#F2C4C8')
        out[SEA + 2, x - round(4 * k):x + round(7 * k)] = rgb('#3A3A90')
    return out, light


def room(T, f):
    """The window in its frame, the ceiling with one long lamp, the polished floor."""
    lamp, edge, upper, lower, ground, glare = T['room']
    dark = C.EMPTY[72:72 + HIGH, 16:752]
    out, light = dark.copy(), np.zeros((HIGH, WIDE, 3))
    scene, shine = view(T, f)
    out[TOP:SILL], light[TOP:SILL] = scene[TOP:SILL], shine[TOP:SILL]
    out[12:TOP] = rgb('#1C1250')
    out[15:17] = rgb(lamp); light[15:17] = np.array(rgb('#C95FC0' if T is TIMES['evening'] else lamp)) * .4
    out[TOP - 1] = rgb('#0F0A38'); out[SILL] = rgb(edge)
    for y in range(SILL + 1, 117):
        out[y] = mix(upper, lower, (y - SILL) / 17)
    for x in range(0, WIDE + 1, 120):                                  # thin posts of the window
        for d, c in ((-1, '#0F0A38'), (0, '#3B2890'), (1, '#0F0A38')):
            if 0 <= x + d < WIDE:
                out[TOP - 1:SILL + 1, x + d] = rgb(c); light[TOP - 1:SILL + 1, x + d] = 0
    for y in range(117, 124):                                          # the floor mirrors the light of the window
        t = (y - 117) / 7
        for x in range(WIDE):
            glow = max(0, 1 - abs(x - STAND) / 75)
            out[y, x] = mix(mix(mix(ground, '#2A1870', t), glare, .45 * glow * (1 - t)), '#150D44', .3)
    out[117] = out[117] * .5 + np.array(rgb(mix(edge, '#FFFFFF', .15) if T is not TIMES['evening'] else '#FFC0D0')) * .5
    return np.clip(out, 0, 255), light


# ---- The three things ----
GLASS = tuple(6 + min(4, (y + 2) // 9) if y < 34 else 10 for y in range(50))   # half of the width of a lamp, from its top down


def lamps(g, f):
    a, b = LAMPS[0] - 18, LAMPS[-1] + 18
    g.box(a, 58, b - a + 1, 13, '#3B2890', '#A98BFF', '#1F1458')       # the sideboard
    for x in range(a + 1, b, 1):
        g.p(x, 58, '#E6D6FF', 1, .35)
    for x in (a + 8, b - 11):
        g.r(x, 71, 4, 5, LINE)
    for cx in LAMPS:
        for y in range(50):
            w = GLASS[y]
            for x in range(-w, w + 1):
                e = abs(x) / w
                g.p(cx + x, y + 4, mix('#4A2FA8', '#8F74E8', e ** 3 * .8), .5, .06)
            g.p(cx - w, y + 4, '#F1E8FF', .9, .25); g.p(cx + w, y + 4, '#C4AEFF', .6, .1)
        g.r(cx - 6, 3, 13, 1, '#F1E8FF', 1, .3)
        g.r(cx - 4, 1, 9, 2, '#8F74E8'); g.r(cx - 4, 1, 9, 1, '#E6D6FF')
        g.r(cx - 11, 54, 23, 4, LINE); g.r(cx - 10, 54, 21, 3, '#7A5CE0'); g.r(cx - 10, 54, 21, 1, '#E6D6FF', 1, .3)
        g.r(cx - 14, 61, 29, 8, '#1B1152')                             # the plate with the short name


def table(g, f):
    a, b = TABLE
    g.r(a, 60, b - a, 3, LINE); g.r(a + 1, 60, b - a - 2, 1, '#E6F6FF', 1, .7); g.r(a + 1, 61, b - a - 2, 1, '#6FB8F0', 1, .35)
    for x in range(a + 8, b - 8):
        g.p(x, 63, '#6FB8F0', .35, .15)
    for x in (a + 12, b - 15):
        g.r(x, 63, 3, 13, LINE); g.r(x + 1, 63, 1, 12, '#8FB4F8')


def sofa(g, T, f):
    """The sofa, seen from behind, and somebody in headphones who looks at the city: a dark shape with a rim of the light from the window."""
    x, bob = 500, (0, 0, 1, 1)[f]
    cx, hair, rim = x + 46, '#1C1048', T['rim']
    for j in range(9):                                                 # the shoulders
        w = (9, 13, 16, 18, 19, 20, 20, 21, 21)[j]
        for i in range(-w, w + 1):
            edge = i == w or (j < 4 and i > (0, 9, 13, 16)[j])
            g.p(cx + i, 40 + j, rim if edge else '#2E1C6E', .9 if edge else 1)
    g.r(cx - 4, 37 + bob, 9, 4, hair)
    for j in range(-9, 9):                                             # the head
        w = int(math.sqrt(max(0, 81 - (j + .5) ** 2)) * .92)
        for i in range(-w, w + 1):
            g.p(cx + i, 29 + j + bob, rim if i >= w - (1 if j < 2 else 0) and j < 7 else hair)
    for i in range(-10, 11):                                           # the band and the cups of the headphones
        j = -round(math.sqrt(max(0, 121 - i * i)))
        g.p(cx + i, 30 + j + bob, '#F4E6FF'); g.p(cx + i, 31 + j + bob, '#B79CFF')
    for q in (cx - 13, cx + 9):
        g.box(q, 26 + bob, 5, 10, '#C9A8FF', '#FFFFFF', '#5B3FB8')
        g.r(q + 1, 29 + bob, 3, 4, PEACH, 1, .6 if f % 2 else .35)
    g.box(x - 4, 51, 16, 23, '#4A2F9E', '#8E72E0', '#2B1A6A'); g.box(x + 80, 51, 16, 23, '#4A2F9E', '#8E72E0', '#2B1A6A')
    g.box(x + 6, 47, 80, 26, '#5A3DB4', '#C09CF0', '#33207A')
    for q in (x + 32, x + 58):
        g.r(q, 50, 1, 20, '#432A94')
    g.r(x + 4, 74, 5, 2, LINE); g.r(x + 83, 74, 5, 2, LINE)


def stand(g, f):
    cx = STAND
    for y in range(54, 76):                                            # a plain round column
        half = 40 if y < 58 else 37
        for x in range(-half, half + 1):
            q = (x + half) / (2 * half)
            g.p(cx + x, y, LINE if abs(x) == half else mix(mix('#4B31A0', '#9A7BF0', math.sin(q * math.pi) ** 1.6), '#1D1254', .35 * (y - 54) / 22))
    oval(g, cx, 54, 38, 2.4, '#FFE3D0', .5, 2)
    g.r(cx - 34, 61, 69, 11, '#1B1152'); g.r(cx - 34, 61, 69, 1, '#FFC59A', 1, .35)


def frame(T, f):
    wall, glow = room(T, f)
    g = Pic(WIDE + 40, 100)
    lamps(g, f); table(g, f); sofa(g, T, f); stand(g, f)
    y0, h = 31, 100
    pic = {k: v[:, 10:10 + WIDE] for k, v in (('a', g.a), ('m', g.m), ('light', g.light))}
    mask, full, light = np.zeros((HIGH, WIDE)), np.zeros((HIGH, WIDE, 3)), np.zeros((HIGH, WIDE, 3))
    mask[y0:y0 + h], full[y0:y0 + h], light[y0:y0 + h] = pic['m'], pic['a'], pic['light']
    shade = blur(np.repeat(mask[..., None], 3, 2) * 255, 2.5)[..., 0] / 255 * .22
    shade[:13] = 0; shade[118:] *= .3
    out = wall * (1 - shade[..., None])
    out = out * (1 - mask[..., None]) + full * mask[..., None]
    soft = A.shine(light) * .8 * (1 - .4 * mask)[..., None] + A.shine(glow) * .75 * (1 - .8 * mask)[..., None]
    soft[:9] = 0; soft[124:] *= .35
    return np.clip(out + soft, 0, 255)[8:124]


if __name__ == '__main__':
    folder = sys.argv[1] if len(sys.argv) > 1 else D.ASSETS
    for T in TIMES.values():
        Image.fromarray(u8(np.concatenate([frame(T, f) for f in range(4)], 0))).convert('RGB').save(os.path.join(folder, T['file']))
