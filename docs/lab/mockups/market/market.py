"""Draws the floor «Ринок монет»: assets/lab/market-room.png, the quiet hall in 4 frames, one under another (736 x 116 native pixels each).

The top floor at dusk: one long window over the city and the sea, and only three things in the room, each with a meaning of its own.
From left to right: five lamps of liquid light, one for every coin a player may create; a glass table for the coins the player has bought;
and, next to the lift, a stand where one coin of the market turns in front of the moon.
Between them there is only a sofa with somebody who looks at the evening. What is in the lamps, over the table and on the stand is put there by the page (lab-exchange.js).
Run from anywhere: python3 docs/lab/mockups/market/market.py (needs Pillow, numpy and git with the commit BEFORE of chip.py).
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
STAND, MOON = 676, (676, 62, 41)
TOP, SEA, SILL = 20, 88, 100                                           # rows of the hall: the window, the horizon, its lower edge
STOPS = ((0, '#15105A'), (.3, '#3A21A0'), (.55, '#7B35C4'), (.75, '#D257B8'), (.9, '#FF8FA6'), (1, '#FFC79C'))


def dusk(t):
    t = min(1, max(0, t))
    for (a, ca), (b, cb) in zip(STOPS, STOPS[1:]):
        if t <= b:
            return mix(ca, cb, (t - a) / (b - a))
    return rgb(STOPS[-1][1])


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


def view(f):
    """What is outside. Returns the picture and the light that comes from it."""
    out, light = np.zeros((HIGH, WIDE, 3)), np.zeros((HIGH, WIDE, 3))
    mx, my, mr = MOON
    for y in range(TOP, SEA):
        out[y] = dusk((y - TOP) / (SEA - TOP) + (.012 if y % 2 else 0))
    for n, (x, y, k) in enumerate(STARS):
        shine = .85 if (n + f) % 4 else .35                            # they twinkle one after another
        out[y, x] = mix(out[y, x], '#FFFFFF', k * shine)
    ys, xs = np.mgrid[TOP:SEA, 0:WIDE]
    far = np.hypot(xs - mx, ys - my)
    halo = np.clip(1 - (far - mr) / 95, 0, 1)[..., None] ** 2.2
    out[TOP:SEA] = out[TOP:SEA] * (1 - halo * .55) + np.array(rgb('#FF9FB8')) * halo * .55
    face = far <= mr
    tone = np.clip((ys - (my - mr)) / (1.7 * mr), 0, 1)[..., None]
    moon = np.array(rgb('#FFE2B8')) * (1 - tone) + np.array(rgb('#FF8AA0')) * tone
    out[TOP:SEA][face] = moon[face]; light[TOP:SEA][face] = moon[face] * .05
    for dx, dy, r in ((-17, -16, 7), (15, -22, 5), (24, 2, 6), (-26, 6, 5), (4, 12, 8), (-6, -30, 4)):
        spot = np.hypot(xs - mx - dx, (ys - my - dy) * 1.1) <= r
        out[TOP:SEA][spot & face] = out[TOP:SEA][spot & face] * .93 + np.array(rgb('#E88FA8')) * .07
    for x, y, w, h in CLOUDS:                                          # long flat clouds
        for j in range(h):
            a, b = x + j * 7, x + w - j * 11
            for i in range(max(0, a), min(WIDE, b)):
                out[y + j, i] = mix(out[y + j, i], '#FFD9E6' if j == 0 else '#D07AD0', .42 if j == 0 else .3)
    for roofs, wall, lit, chance in ((FAR, '#6A2FA0', '#FFB0C8', .10), (NEAR, '#24145E', '#FFD98A', .17)):
        for x in range(WIDE):
            for y in range(int(roofs[x]), SEA):
                out[y, x] = mix(mix(wall, dusk((y - TOP) / (SEA - TOP)), .28 if roofs is FAR else .06), wall, .3)
        rnd = random.Random(len(lit) + int(chance * 100))
        for x in range(1, WIDE - 1, 3):
            for y in range(int(max(roofs[x - 1:x + 2])) + 2, SEA - 1, 3):
                if rnd.random() < chance:
                    c = lit if rnd.random() < .75 else '#7FE3FF'
                    on = not (rnd.random() < .06 and f == 2)           # now and then somebody switches the light off
                    out[y, x] = mix(out[y, x], c, .9 if on else .2); light[y, x] = np.array(rgb(c)) * (.35 if on else 0)
    for y in range(SEA, SILL):                                         # the sea: the sky upside down, with slow lines of light
        t = (y - SEA) / (SILL - SEA)
        row = mix(dusk(1 - t * .75), '#1A1260', .3 + .35 * t)
        out[y] = row
        for x in range(WIDE):
            wave = math.sin(x * .21 + y * 2.3 + f * .8) + math.sin(x * .083 - y * 1.7 + f * .5)
            if wave > 1.25:
                out[y, x] = mix(row, '#FFC9C0', .4)
        w = 13 + (y - SEA) * 1.7                                       # the path of the moon
        for x in range(int(mx - w), min(WIDE, int(mx + w))):
            if (math.sin(x * .9 + y * 3.1 + f * 1.1) + (1 - abs(x - mx) / w)) > .35:
                out[y, x] = mix(out[y, x], '#FFE9CF', .75); light[y, x] = np.array(rgb('#FFC9A8')) * .12
    return out, light


def room(f):
    """The window in its frame, the ceiling with one long lamp, the polished floor."""
    dark = C.EMPTY[72:72 + HIGH, 16:752]
    out, light = dark.copy(), np.zeros((HIGH, WIDE, 3))
    scene, shine = view(f)
    out[TOP:SILL], light[TOP:SILL] = scene[TOP:SILL], shine[TOP:SILL]
    out[12:TOP] = rgb('#1C1250')
    out[15:17] = rgb('#F0A0C8'); light[15:17] = np.array(rgb('#C95FC0')) * .4
    out[TOP - 1] = rgb('#0F0A38'); out[SILL] = rgb('#FFB9C4'); out[SILL + 1:117] = rgb('#2A1A6A')
    for y in range(SILL + 1, 117):
        out[y] = mix('#3A248A', '#1D1254', (y - SILL) / 17)
    for x in range(0, WIDE + 1, 120):                                  # thin posts of the window
        for d, c in ((-1, '#0F0A38'), (0, '#3B2890'), (1, '#0F0A38')):
            if 0 <= x + d < WIDE:
                out[TOP - 1:SILL + 1, x + d] = rgb(c); light[TOP - 1:SILL + 1, x + d] = 0
    for y in range(117, 124):                                          # the floor mirrors the dusk
        t = (y - 117) / 7
        for x in range(WIDE):
            glow = max(0, 1 - abs(x - STAND) / 75)
            out[y, x] = mix(mix(mix('#7A3FB8', '#2A1870', t), '#FFB59A', .45 * glow * (1 - t)), '#150D44', .3)
    out[117] = out[117] * .5 + np.array(rgb('#FFC0D0')) * .5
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


def sofa(g, f):
    """The sofa, seen from behind, and somebody in headphones who looks at the evening: a dark shape with a rim of the evening light."""
    x, bob = 500, (0, 0, 1, 1)[f]
    cx, hair, rim = x + 46, '#1C1048', '#FF9FB8'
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


def frame(f):
    wall, glow = room(f)
    g = Pic(WIDE + 40, 100)
    lamps(g, f); table(g, f); sofa(g, f); stand(g, f)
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
    sheet = np.concatenate([frame(f) for f in range(4)], 0)
    out = sys.argv[1] if len(sys.argv) > 1 else D.ASSETS + 'market-room.png'
    Image.fromarray(u8(sheet)).convert('RGB').save(out)
