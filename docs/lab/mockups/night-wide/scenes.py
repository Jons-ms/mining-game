"""
Five versions of the city night around the laboratory. `python3 scenes.py [name]` writes <name>.png next to this file.
The game uses `city`: `python3 scenes.py city --game` writes assets/lab/night-wide.png and night-wide-0..7.png; its windows and stars
(data.json) are copied into lab-night.js.
"""
import json
import sys
import numpy as np
from kit import *

PINK, CYAN, AMBER, GREEN, VIOLET = "#FF4FA8", "#3FE0FF", "#FFAD3D", "#4ADE80", "#8B6CFF"
MID0, MID1 = CX, CX + 195


def side_light(s, c, y, ry, power, inner=70):
    """Light over the horizon, a little weaker behind the laboratory."""
    yy, xx = np.mgrid[0:GROUND, 0:W]
    away = .72 + .28 * np.clip(np.abs(xx - CX - 97) / 320, 0, 1)
    s.a += (np.exp(-((yy - y) / ry) ** 2) * away)[..., None] * rgb(c) * power


# ---------------------------------------------------------------- 1. Neon city
def city():
    s = Scene(11)
    side_light(s, "#B02A9A", 214, 74, .42)
    side_light(s, "#2A3BB0", 120, 80, .16)
    s.stars(300, 120)
    r = s.r
    # far, in the haze
    x = -6
    while x < W:
        w = int(r.integers(14, 30))
        near = min(abs(x + w - MID0), abs(x - MID1)) if not MID0 < x < MID1 else 0
        top = int(np.interp(near, [0, 60, 160, 400], [158, 118, 92, 96]) + r.integers(-16, 22))
        s.tower(x, top, w, ("#3A2070", "#4A2272"), "#5E3E94", .2, (4, 5), dim=.4, side=False, size=1)
        x += w + int(r.integers(-3, 4))
    # the towers people look at: x, top, width, windows
    body = ("#1C1650", "#1A1040")
    cold, warm = [CYAN, "#7DD3FC", "#A5F3FC", VIOLET], [AMBER, "#FDE68A", "#FBBF24", PINK]
    for x, top, w, win, light in ((18, 92, 34, .4, warm), (66, 66, 30, .45, cold), (112, 104, 40, .3, warm), (168, 58, 36, .42, cold), (226, 100, 30, .4, warm),
                                  (268, 40, 38, .5, cold), (328, 86, 34, .38, warm), (380, 62, 30, .4, cold), (424, 112, 32, .35, warm),
                                  (738, 104, 32, .4, cold), (784, 54, 36, .46, warm), (836, 92, 34, .36, cold), (884, 34, 40, .5, warm), (944, 84, 32, .4, cold),
                                  (992, 62, 34, .42, warm), (1044, 100, 38, .3, cold), (1100, 70, 34, .42, warm), (1150, 96, 40, .35, cold)):
        s.tower(x, top, w, body, "#6A58B8", win, (4, 5), light, .8)
    # roofs: steps, masts and tanks
    for x, top, w, h in ((174, 48, 24, 10), (180, 40, 12, 8), (274, 30, 26, 10), (281, 20, 12, 10), (790, 44, 24, 10), (892, 24, 24, 10), (899, 14, 10, 10), (386, 54, 18, 8), (998, 54, 22, 8), (72, 58, 18, 8), (1106, 62, 20, 8)):
        s.rect(x, top, w, h, "#1C1650"); s.rect(x, top, w, 1, "#6A58B8"); s.rect(x, top + 1, 1, h - 1, "#6A58B8", .5)
    for x, y0, y1 in ((186, 22, 40), (287, 2, 20), (802, 28, 44), (904, 0, 14), (395, 40, 54), (1009, 40, 54), (81, 42, 58)):
        s.rect(x, y0, 1, y1 - y0, "#6A58B8")
    # light strips on the corners
    for x, y, h, c in ((268, 41, 187, CYAN), (305, 41, 187, CYAN), (884, 35, 193, PINK), (923, 35, 193, PINK), (168, 59, 169, VIOLET), (1025, 63, 165, "#3FE0C8")):
        s.rect(x, y, 1, h, c, .85); s.glow(x, y + h / 2, 7, c, .22, h * .7)
    for x, y, w, c in ((268, 40, 38, CYAN), (884, 34, 40, PINK), (274, 30, 26, CYAN), (892, 24, 24, PINK), (784, 54, 36, AMBER), (380, 62, 30, PINK)):
        s.tube(x, y, w, 1, c, 16, .3)
    s.bake()
    # signs of the three coins of the game
    def sign(x, y, w, h, c, word):
        s.rect(x - 2, y - 2, w + 4, h + 4, "#0A0722")
        for a in ((x - 1, y - 1, w + 2, 1), (x - 1, y + h, w + 2, 1), (x - 1, y, 1, h), (x + w, y, 1, h)): s.rect(*a, c)
        s.rect(x, y, w, h, mix("#0C0822", c, .16))
        s.text(x + (w - 5) // 2 + (0), y + 4, word, mix(c, "#FFFFFF", .55), 10, True)
        s.glow(x + w / 2, y + h / 2, 26, c, .5, 36)
    sign(414, 118, 11, 44, PINK, "CRYP")
    sign(730, 110, 11, 44, CYAN, "BLUE")
    sign(822, 104, 11, 44, AMBER, "BITC")
    # a wall with the price going up
    s.rect(330, 96, 30, 24, "#0A0722"); s.rect(331, 97, 28, 22, "#0D2A3C")
    pts = [15, 13, 14, 10, 12, 8, 9, 5, 6, 2]
    for i in range(9): s.line(333 + i * 3, 100 + pts[i], 336 + i * 3, 100 + pts[i + 1], "#7BF7C0")
    s.glow(345, 108, 26, GREEN, .34)
    # the ring with the coin on the roof
    yy, xx = np.mgrid[0:GROUND, 0:W]
    for cx, cy, rad, c in ((853, 72, 15, AMBER),):
        d = np.hypot(xx - cx, yy - cy)
        s.a[(d < rad) & (d >= rad - 1.6)] = rgb("#FFE2A8"); s.a[d < rad - 1.6] = mix("#2A1503", c, .22)
        s.text(cx - 5, cy - 7, "₿", "#FFE2A8", scale=2); s.glow(cx, cy, 30, c, .55); s.rect(cx - 5, cy + rad, 1, 6, "#6A58B8"); s.rect(cx + 5, cy + rad, 1, 6, "#6A58B8")
    s.bake()
    # houses on the embankment with lit shops
    x = 0
    shops = [PINK, CYAN, AMBER, "#3FE0C8", VIOLET]
    i = 0
    while x < W:
        w = int(r.integers(30, 52))
        if x < MID0 - 14 and x + w > MID0 - 14: w = MID0 - 14 - x
        if MID0 - 14 <= x < MID1 + 12: x = MID1 + 12; continue
        top = int(r.integers(172, 196))
        if w >= 14:
            s.tower(x, top, w, ("#161042", "#120C36"), "#5B4BA8", .3, (6, 7), warm + cold, .75)
            c = shops[i % 5]; i += 1
            s.rect(x + 3, 214, w - 6, 13, mix("#0C0822", c, .5)); s.rect(x + 3, 214, w - 6, 1, mix(c, "#FFFFFF", .6))
            for d in range(x + 9, x + w - 6, 9): s.rect(d, 215, 1, 12, "#120C36")
            for d in range(x + 2, x + w - 2, 4): s.rect(d, 211, 2, 2, c); s.rect(d + 2, 211, 2, 2, mix(c, "#0C0822", .55))
            s.glow(x + w / 2, 222, w * .7, c, .34, 16)
        x += w
    # the monorail
    s.bake()
    for x in range(20, W, 56):
        if MID0 - 20 < x < MID1 + 16: continue
        s.rect(x, 203, 4, 25, "#2A2168"); s.rect(x, 203, 1, 25, "#6A58B8"); s.rect(x - 3, 203, 10, 2, "#2A2168")
    for a, b in ((0, MID0 - 8), (MID1 + 7, W)):
        s.rect(a, 199, b - a, 4, "#2A2168"); s.rect(a, 199, b - a, 1, "#8B7BE0"); s.rect(a, 202, b - a, 1, "#0A0722")
    s.quarter()
    for x in (CX - 70, CX - 162, CX - 254, CX - 346, CX - 438, CX + 264, CX + 356, CX + 448, CX + 540, CX + 632): s.lamp(x + 12)
    return s


# ---------------------------------------------------------------- 2. The bridge
def bridge():
    s = Scene(23)
    r = s.r
    yy, xx = np.mgrid[0:GROUND, 0:W]
    away = 1
    # the milky way, across the whole width
    n = np.zeros((GROUND, W))
    for f, p in ((60, 1.), (27, .6), (12, .4)):
        g = r.random((GROUND // f + 3, W // f + 3))
        gy, gx = yy / f, xx / f
        i, j = gy.astype(int), gx.astype(int); u, v = gy - i, gx - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        n += p * (g[i, j] * (1 - u) * (1 - v) + g[i + 1, j] * u * (1 - v) + g[i, j + 1] * (1 - u) * v + g[i + 1, j + 1] * u * v)
    n /= 2
    for cx0, slope in ((250, -.42), (960, .42)):
        d = (yy - 74 - (xx - cx0) * slope) / 34
        band = np.exp(-d ** 2) * np.clip(n * 2.1 - .55, 0, 1) * np.exp(-((xx - cx0) / 260) ** 2)
        s.a += (np.floor(band * 7) / 7)[..., None] * rgb("#7A5BE8") * .5 * away
        for _ in range(420):
            x = int(r.normal(cx0, 130)); y = int(74 + (x - cx0) * slope + r.normal(0, 16))
            if 0 <= x < W and 0 <= y < 170: s.px(x, y, ("#F4F1FF", "#BFEFFF", "#FFC9E6")[r.integers(3)], r.choice([.25, .4, .7]))
    side_light(s, "#C0407A", 222, 40, .5, 90)
    side_light(s, "#4A2AB0", 170, 60, .28, 90)
    s.stars(330, 170)
    # the other shore, far away
    x = 0
    while x < W:
        w = int(r.integers(7, 18)); top = int(214 - abs(r.normal(0, 13)) - 5)
        s.tower(x, max(168, top), w, ("#2C1C64", "#3A2068"), "#5E3E94", .34, (3, 4), [AMBER, "#FDE68A", PINK, CYAN], .6, False, 1)
        x += w
    s.rect(0, 222, W, 6, "#181040")
    s.bake()
    deck = 200
    # two pylons, their cables are strings of light
    for px_, c0, c1 in ((304, CYAN, PINK), (888, PINK, CYAN)):
        for k in range(1, 14):
            for sign in (-1, 1):
                x1, y0 = px_ + sign * k * 13, 34 + k * 5
                c = mix(c0, c1, k / 13)
                if MID0 - 12 < x1 < MID1 + 10: continue
                s.line(px_ + 2, y0, x1, deck, c, .62)
        s.glow(px_ + 2, 130, 120, mix(c0, c1, .5), .2, 100)
        s.bake()
        for y in range(18, GROUND):
            half = 2 + int((y - 18) / 46)
            s.rect(px_ + 2 - half, y, half * 2 + 1, 1, "#241B62"); s.rect(px_ + 2 - half, y, 1, 1, "#8B7BE0"); s.rect(px_ + 2 + half, y, 1, 1, "#120C36")
        for y in (40, 78, 116, 154): s.rect(px_ - 3, y, 11, 2, "#8B7BE0")
        s.rect(px_ + 2, 8, 1, 10, "#8B7BE0")
        s.rect(px_ - 8, 196, 21, 32, "#1C1552"); s.rect(px_ - 8, 196, 21, 1, "#8B7BE0"); s.rect(px_ - 8, 196, 1, 32, "#8B7BE0", .6)
        for y in range(48, 190, 14): s.rect(px_ + 2, y, 1, 5, mix(c0, "#FFFFFF", .5)); s.glow(px_ + 2, y + 2, 12, c0, .16)
    # the deck with its lamps
    for a, b in ((0, MID0 - 8), (MID1 + 7, W)):
        s.rect(a, deck, b - a, 6, "#221A5E"); s.rect(a, deck, b - a, 1, "#9C8CF0"); s.rect(a, deck + 5, b - a, 1, "#0A0722")
        for x in range(a + 4, b, 8): s.rect(x, deck + 3, 3, 1, CYAN, .8)
        s.glow((a + b) / 2, deck + 6, (b - a) * .62, "#2F6BFF", .22, 14)
        for x in range(a + 10, b - 4, 26):
            if abs(x - 306) < 9 or abs(x - 890) < 9: continue
            s.rect(x, deck - 11, 1, 11, "#5B4BA8"); s.rect(x - 1, deck - 12, 3, 1, "#FFE2A8"); s.glow(x, deck - 10, 9, AMBER, .42)
    for x in (60, 182, 426, 766, 1010, 1132): 
        s.rect(x, deck + 6, 9, 22, "#1C1552"); s.rect(x, deck + 6, 1, 22, "#6A58B8"); s.rect(x - 3, deck + 6, 15, 2, "#2A2168")
    s.bake()
    # benches and trees of the promenade
    for x in list(range(26, MID0 - 40, 46)) + list(range(MID1 + 40, W - 10, 46)):
        R = int(r.integers(4, 7))
        for dy in range(-R, R + 1):
            half = int(np.sqrt(max(0, R * R - dy * dy)) + r.uniform(0, 1.2))
            s.rect(x - half, 217 - R + dy, half * 2 + 1, 1, mix("#24506E", "#141E48", (dy + R) / (2 * R)))
            if dy < 1: s.rect(x - half + 1, 217 - R + dy, max(1, half // 2), 1, "#3F86A0", .5)
        s.rect(x, 217, 1, 11, "#120C36")
    s.quarter()
    for x in list(range(CX - 80, 0, -46)) + list(range(CX + 274, W, 46)): s.lamp(x)
    return s


# ---------------------------------------------------------------- 3. Mountains, aurora, wind turbines
def ridge(r, pts, rough, n=W):
    xs, ys = zip(*pts)
    y = np.interp(np.arange(n), xs, ys)
    for f, p in ((34, 1.), (15, .5), (7, .28)):
        g = r.uniform(-1, 1, n // f + 3)
        y += np.interp(np.arange(n) / f, np.arange(len(g)), g) * rough * p
    return y


def noise1(r, n, f):
    g = r.uniform(-1, 1, int(n / f) + 3)
    return lambda q: np.interp(np.asarray(q) / f, np.arange(len(g)), g)


def mountain(s, r, px, py, left, right, base, rock, snow, line, light):
    """One peak: a crooked ridge from the top, a light and a dark side, snow in gullies that run down from the summit."""
    h = base - py
    wob, zig, gul, fine = noise1(r, h + 80, 17), noise1(r, h + 80, 6), noise1(r, 900, 9), noise1(r, 900, 3.2)
    el, er = noise1(r, h + 80, 9), noise1(r, h + 80, 11)
    for i in range(h):
        t = i / h
        y = py + i
        l = px - left * t ** .94 - (el(i) * 5 + el(i * 2.3 % h) * 2) * min(1, t * 4); q = px + right * t ** .94 + (er(i) * 5 + er(i * 2.3 % h) * 2) * min(1, t * 4)
        ridge_x = px + (wob(i) * 13 + zig(i) * 5) * min(1, t * 3) + (right - left) * t * .12
        for x in range(max(0, int(l)), min(W, int(q) + 1)):
            right_side = x > ridge_x
            u = (x - ridge_x) / max(1, (q - ridge_x) if right_side else (ridge_x - l))  # the same along a line from the summit
            lit = right_side if light > 0 else not right_side
            g = 450 + u * 210
            deep = line * (1 + .55 * gul(g) + .34 * fine(g)) * (1 if lit else .8)
            c = mix(rock[0] if lit else rock[1], rock[2], t)
            if gul(g * .8) > .25 and i > deep: c = mix(c, "#0E0C34", .13)
            if i < deep: c = mix(snow[0] if lit else snow[1], c, max(0, (i - deep * .72) / max(1, deep * .28)) * .55)
            elif lit and fine(g * 1.1) > .7 and i < line * 1.7: c = mix(c, snow[0], .3)
            s.a[y, x] = c
        if l >= 0: s.a[y, int(min(W - 1, l))] = mix(snow[0] if light < 0 else snow[1], rock[0], min(1, t * 1.2))
        if q < W: s.a[y, int(max(0, q))] = mix(snow[0] if light > 0 else snow[1], rock[0], min(1, t * 1.2))


def pine(s, x, base, h, c, edge=None, lit=1):
    for i in range(h):
        t = i / h
        half = int((t * .30 * h) * (.55 + .45 * ((i % 5) / 4))) if i > 1 else 0
        s.rect(x - half, base - h + i, half * 2 + 1, 1, c)
        if edge and half: s.rect(x + (half if lit > 0 else -half), base - h + i, 1, 1, edge, .75)
    s.rect(x, base - 2, 1, 2, c)


def turbine(s, x, top, base):
    for y in range(top, base):
        half = 1 + (y - top) // 60
        s.rect(x - half + 1, y, half * 2, 1, "#E4ECFF"); s.rect(x + half, y, 1, 1, "#7A8CD0")
    s.rect(x - 2, top - 2, 6, 4, "#FFFFFF"); s.rect(x + 3, top - 2, 2, 4, "#8A9AE0")


TURBINES = ((196, 112, 34), (300, 130, 28), (426, 140, 24), (752, 138, 24), (884, 122, 31), (1000, 108, 35), (90, 128, 28), (1100, 126, 30))


def peaks():
    s = Scene(37)
    r = s.r
    side_light(s, "#1A5A8A", 190, 90, .5, 90)
    s.stars(520, 170)
    s.a[:] -= 5000  # to know where the mountains are: the aurora of the animation burns only in the open sky
    # the moon stands over the laboratory, so the sides turned to it are light
    far = (("#4A5AA8", "#2C2F78", "#3A3A84"), ("#DCE8FF", "#7488D0"))
    near = (("#34408C", "#20225E", "#22245E"), ("#A9BEF4", "#5060AC"))
    back = (("#3A4590", "#2A2C70", "#34367A"), ("#8FA4E0", "#5A68B4"))
    for px, py, l, q in ((52, 112, 110, 100), (420, 118, 90, 110), (560, 150, 90, 90), (650, 142, 100, 90), (770, 122, 100, 90), (1160, 104, 110, 90)): mountain(s, r, px, py, l, q, 226, *back, 24, 1 if px < 600 else -1)
    for px, py, l, q in ((122, 74, 130, 120), (246, 34, 150, 168), (1064, 78, 120, 130), (944, 26, 170, 150)): mountain(s, r, px, py, l, q, 226, *far, 62, 1 if px < 600 else -1)
    side_light(s, "#2A6A9A", 206, 30, .3)
    for px, py, l, q in ((30, 140, 110, 90), (164, 132, 100, 96), (354, 112, 112, 120), (838, 106, 116, 110), (1012, 134, 90, 100), (1150, 138, 100, 90)): mountain(s, r, px, py, l, q, 226, *near, 34, 1 if px < 600 else -1)
    s.sky = s.a[..., 0] < -2000
    s.a[s.sky] += 5000
    s.before = s.a.copy()
    side_light(s, "#3A6AB0", 212, 26, .22)
    s.bake()
    # wind turbines (their blades turn in the animation)
    for x, top, _ in TURBINES: turbine(s, x, top, 214)
    # hills and the forest
    y = ridge(r, ((0, 204), (120, 196), (260, 206), (400, 200), (500, 210), (695, 210), (800, 200), (930, 206), (1060, 196), (1195, 204)), 2)
    for x in range(W):
        if True: s.rect(x, y[x], 1, GROUND, "#12153F"); s.rect(x, y[x], 1, 1, "#2C3A80")
    for _ in range(210):
        x = int(r.integers(0, W))
        pine(s, x, int(y[x]) + 5, int(r.integers(12, 24)), "#141B4C", "#2F4E90", 1 if x < MID0 else -1)
    # cabins with warm windows
    for x, w in ((150, 26), (352, 24), (236, 20), (762, 24), (868, 26), (1040, 22), (52, 22)):
        for i in range(9): s.rect(x - 2 + i * (w + 4) / 18, 212 - i, (w + 4) - i * (w + 4) / 9, 1, "#D6E2FF" if i > 6 or i % 3 == 0 else "#A9BCF0")
        s.rect(x, 213, w, 15, "#3A2450"); s.rect(x, 213, 1, 15, "#7A5A8A")
        for yy_ in (216, 219, 222, 225): s.rect(x, yy_, w, 1, "#2C1A42")
        for wx in (x + 4, x + w - 9): s.rect(wx, 217, 5, 5, "#FFD678"); s.rect(wx + 2, 217, 1, 5, "#A8641E")
        s.rect(x + w // 2 - 1, 219, 4, 9, "#160C2A"); s.glow(x + w / 2, 220, 24, AMBER, .5, 14)
        s.rect(x + w - 6, 200, 3, 6, "#3A2450")
    s.bake()
    for _ in range(120):
        x = int(r.integers(0, W))
        if any(cx - 8 < x < cx + 34 for cx in (150, 352, 236, 762, 868, 1040, 52)): continue
        pine(s, x, 228, int(r.integers(16, 34)), "#0B0E34", "#24407E", 1 if x < MID0 else -1)
    s.rect(0, 226, W, 2, "#A9BCF0", .5)
    s.lamp(CX + 10); s.lamp(CX + 182)
    return s


# ---------------------------------------------------------------- 4. The port and the power station
def port():
    s = Scene(41)
    r = s.r
    side_light(s, "#E07A2A", 224, 62, .5, 100)
    side_light(s, "#7A2A8A", 150, 70, .3, 90)
    s.stars(260, 130)
    # clouds lit from below, in flat steps
    yy, xx = np.mgrid[0:GROUND, 0:W]
    away = np.ones((GROUND, W))
    for _ in range(26):
        x, y, w = int(r.integers(0, W)), int(r.integers(96, 176)), int(r.integers(40, 130))
        for i in range(5):
            a, b = x + int(r.integers(0, 16)) + i * 3, x + w - int(r.integers(0, 22)) - i * 5
            for q in range(max(0, a), min(W, b)):
                if away[y, q] > .3: s.px(q, y + i, mix("#5A2A78", "#C0584A", i / 5), .20 * away[y, q])
    # far roofs
    x = 0
    while x < W:
        w = int(r.integers(12, 34)); top = int(r.integers(184, 206))
        s.tower(x, top, w, ("#3A1E5A", "#4A2450"), "#7A4A7A", .25, (4, 5), [AMBER, "#FDE68A"], .5, False, 1)
        x += w
    s.bake()

    # ---- right: the power station
    def cooling(cx, top, half, base=GROUND):
        for y in range(top, base):
            t = (y - top) / (base - top)
            w = half * (.62 + .38 * ((t - .32) / .68) ** 2) if t > .32 else half * (.62 + .07 * ((.32 - t) / .32) ** 2)
            w = int(round(w))
            for q in range(-w, w + 1):
                u = (q + w) / max(1, 2 * w)
                c = mix("#6A5AA8", "#241A52", min(1, u * 1.15)) if u > .1 else mix("#A894E0", "#6A5AA8", u * 10)
                s.a[y, cx + q] = mix(c, "#E08A4A", .26 * t)
            if (y - top) % 22 == 21: s.rect(cx - w, y, 2 * w + 1, 1, "#1A1242", .35)
        w = int(half * .69)
        s.rect(cx - w, top, 2 * w + 1, 2, "#C9B8F0"); s.rect(cx - w + 2, top, 2 * w - 3, 1, "#3A2A6A")
        for q in range(-w + 2, w, 6): s.rect(cx + q, top + 7, 2, 2, "#FF4860"); 
        s.glow(cx, top + 8, half * .9, "#FF4860", .22, 10)
    cooling(858, 106, 38); cooling(944, 92, 44)
    for x, top in ((770, 84), (792, 98)):  # striped chimneys
        for y in range(top, GROUND):
            c = "#D8486A" if ((y - top) // 10) % 2 == 0 and y < top + 50 else "#B8A8E0" if y < top + 50 else "#5A4A8A"
            s.rect(x, y, 6, 1, c); s.rect(x + 4, y, 2, 1, "#1A1242", .45)
        s.rect(x + 1, top - 2, 4, 2, "#FF4860"); s.glow(x + 3, top - 1, 12, "#FF4860", .6)
    s.tower(752, 176, 72, ("#2A1E5C", "#221648"), "#8A78C8", 0)
    for y in (182, 192, 202):
        for q in range(757, 820, 6): s.rect(q, y, 4, 6, "#FFC66A" if r.random() < .8 else "#7A4A4A"); s.rect(q, y + 3, 4, 1, "#3A2450")
    s.glow(788, 194, 52, AMBER, .42, 24)
    for q in range(1000, W, 52):  # pylons of the power line
        if q > MID1 + 10:
            s.line(q, 118, q - 9, 228, "#6A58A8"); s.line(q, 118, q + 9, 228, "#6A58A8")
            for y in range(130, 226, 12):
                k = (y - 118) / 110 * 9; s.line(q - k, y, q + k + 1, y + 12, "#4A3A88", .9); s.line(q + k, y, q - k - 1, y + 12, "#4A3A88", .9)
            for y in (124, 138): s.rect(q - 14, y, 29, 1, "#8A78C8"); s.rect(q - 14, y, 1, 4, "#C9B8F0"); s.rect(q + 14, y, 1, 4, "#C9B8F0")
            for y in (128, 142):
                for i in range(52): s.px(q + 14 + i - 2, y + int(7 * (1 - ((i - 25) / 25) ** 2)), "#8A78C8", .7)
    s.bake()

    # ---- left: cranes, containers, the ship
    box = ["#C8405E", "#2A8AB8", "#D8892A", "#3A9A78", "#7A5AD0", "#B8B0D8"]
    def boxes(x, base, cols, rows, w=22, h=9):
        for i in range(cols):
            for j in range(rows - int(r.integers(0, 2 if rows > 1 else 1))):
                c = box[r.integers(6)]; bx, by = x + i * (w + 1), base - (j + 1) * h
                s.rect(bx, by, w, h - 1, mix(c, "#1A1040", .42)); s.rect(bx, by, w, 1, mix(c, "#FFE2A8", .3)); s.rect(bx, by, 1, h - 1, mix(c, "#FFFFFF", .15))
                for q in range(bx + 3, bx + w - 1, 3): s.rect(q, by + 2, 1, h - 4, mix(c, "#1A1040", .62))
    def crane(x, top=64, c="#E8903A"):
        d = mix(c, "#1A1040", .5)
        for lx in (x, x + 46):
            s.rect(lx, 112, 4, 116, c); s.rect(lx + 3, 112, 1, 116, d)
        for y in (112, 156): s.rect(x, y, 50, 4, c); s.rect(x, y + 3, 50, 1, d)
        s.line(x + 3, 160, x + 46, 224, d); s.line(x + 46, 160, x + 3, 224, d)
        s.rect(x - 74, 106, 150, 5, c); s.rect(x - 74, 110, 150, 1, d)
        for q in range(x - 72, x + 74, 6): s.rect(q, 108, 3, 2, d)
        s.rect(x + 20, top, 4, 112 - top, c); s.rect(x + 23, top, 1, 112 - top, d)
        s.line(x + 21, top, x - 70, 106, "#B8A8E0", .8); s.line(x + 21, top, x - 30, 106, "#B8A8E0", .6); s.line(x + 23, top, x + 74, 106, "#B8A8E0", .8)
        s.rect(x + 54, 98, 18, 9, "#3A2A6A"); s.rect(x + 54, 98, 18, 1, "#8A78C8")
        s.rect(x + 20, top - 3, 4, 3, "#FF4860"); s.glow(x + 22, top - 2, 14, "#FF4860", .7); s.rect(x - 75, 104, 3, 3, "#FF4860"); s.glow(x - 74, 105, 9, "#FF4860", .5)
        for q in (x - 50, x - 14, x + 30): s.rect(q, 111, 4, 1, "#FFF3CF"); s.glow(q + 2, 118, 11, "#FFD07A", .34, 24)
    boxes(20, 228, 6, 5); boxes(176, 228, 3, 4); 
    crane(110, 70); crane(334, 58)
    boxes(252, 228, 4, 5); boxes(392, 228, 4, 3)
    s.bake()
    for x in list(range(CX - 40, 0, -64)):  # tall harbour lights
        s.rect(x, 168, 1, 60, "#8A78C8"); s.rect(x - 4, 167, 9, 2, "#FFF3CF"); s.glow(x, 172, 26, "#FFB04A", .42)
    for x in range(CX + 226, W, 72): s.lamp(x)
    s.quarter()
    return s


# ---------------------------------------------------------------- 5. The spaceport
PAD = 846


def spaceport():
    s = Scene(59)
    r = s.r
    side_light(s, "#2A7AD0", 222, 66, .42, 90)
    side_light(s, "#5A2AB0", 140, 80, .2, 90)
    s.stars(560, 180)
    yy, xx = np.mgrid[0:GROUND, 0:W]
    # a ringed planet and a small moon over the left shore
    cx, cy, rad = 318, 62, 21
    d = np.hypot(xx - cx, yy - cy); on = d < rad
    nx, ny = (xx - cx) / rad, (yy - cy) / rad; nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
    lit = np.clip(nx * .62 - ny * .42 + nz * .55 + .12, 0, 1); lit = np.floor(lit * 6 + .5) / 6
    lat = (yy - cy) * .97 + (xx - cx) * .24 + 3 * nz
    belt = np.where((np.floor(lat / 4) % 3) == 0, .55, np.where((np.floor(lat / 4) % 3) == 1, .12, .0))
    face = rgb("#FF9CCB") * (1 - belt[..., None]) + rgb("#A24BE8") * belt[..., None]
    s.a[on] = (rgb("#2A1560") * (1 - lit[..., None]) + face * lit[..., None])[on]
    e = np.hypot((xx - cx) * .96 + (yy - cy) * .28, ((yy - cy) * .96 - (xx - cx) * .28) * 4.2 * -1)
    e = np.hypot((xx - cx) * .97 - (yy - cy) * .24, ((yy - cy) * .97 + (xx - cx) * .24) * 4.6)
    ring = (e > 29) & (e < 38) & ~((e > 33) & (e < 34.4)); front = ((yy - cy) * .97 + (xx - cx) * .24) > 0
    m = ring & (front | ~on); s.a[m] = s.a[m] * .25 + rgb("#FFD9A8") * .75
    s.glow(cx, cy, 46, "#FF7AB8", .24)
    d = np.hypot(xx - 1000, yy - 84); s.a[d < 6] = rgb("#7FC8E8"); s.a[(d < 6) & (xx > 1001)] = rgb("#3A6AA8"); s.glow(1000, 84, 14, CYAN, .22)
    # low hills
    y = ridge(r, ((0, 190), (110, 176), (220, 198), (340, 184), (440, 202), (500, 208), (695, 208), (760, 204), (900, 200), (1010, 180), (1100, 194), (1195, 178)), 3)
    for x in range(W):
        if True: s.rect(x, y[x], 1, GROUND, "#241C5E"); s.rect(x, y[x], 1, 1, "#5A4AA0")
    y = ridge(r, ((0, 212), (200, 208), (400, 214), (500, 216), (695, 216), (900, 214), (1195, 208)), 2)
    for x in range(W):
        if True: s.rect(x, y[x], 1, GROUND, "#181246")
    s.bake()

    # ---- left: dishes and the observatory
    def dish(x, base, R, face):
        s.line(x - R * .55, base, x, base - R * .9, "#8A9AE0", 1, 2); s.line(x + R * .55, base, x, base - R * .9, "#4A5AA8", 1, 2); s.line(x - R * .3, base - R * .42, x + R * .3, base - R * .42, "#6A7AC8")
        ox, oy = x, base - R * 1.45
        ang = np.radians(-52 if face > 0 else -128)
        ux, uy = np.cos(ang), np.sin(ang)
        along = (xx - ox) * ux + (yy - oy) * uy; across = -(xx - ox) * uy + (yy - oy) * ux
        bowl = (np.abs(across) <= R) & (along <= R * .30 + 0) & (along >= R * .30 - (R * .62) * (1 - (across / R) ** 2))
        t = np.clip((across * face + R) / (2 * R), 0, 1); t = np.floor(t * 5) / 5
        s.a[bowl] = (rgb("#DCE4FF") * (1 - t[..., None]) + rgb("#5A66B8") * t[..., None])[bowl]
        rim = (np.abs(across) <= R) & (np.abs(along - R * .30) < .8); s.a[rim] = rgb("#FFFFFF")
        fx, fy = ox + ux * R * .95, oy + uy * R * .95
        s.line(ox + ux * R * .3 - uy * R * .7, oy + uy * R * .3 + ux * R * .7, fx, fy, "#A9B6F0"); s.line(ox + ux * R * .3 + uy * R * .7, oy + uy * R * .3 - ux * R * .7, fx, fy, "#A9B6F0")
        s.rect(fx - 1, fy - 1, 3, 3, "#FF4860"); s.glow(fx, fy, 10, "#FF4860", .6)
        s.rect(x - R * .7, base, R * 1.4, 3, "#2A2168"); s.rect(x - R * .7, base, R * 1.4, 1, "#8B7BE0")
    dish(222, 225, 30, 1); dish(420, 225, 22, 1); dish(112, 225, 24, 1)
    # observatory
    ox, oy, R = 322, 196, 26
    dome = (np.hypot(xx - ox, yy - oy) < R) & (yy <= oy)
    t = np.clip((xx - ox + R) / (2 * R), 0, 1); t = np.floor(t * 6) / 6
    s.a[dome] = (rgb("#5A66B8") * (1 - t[..., None]) + rgb("#C9D4FF") * t[..., None])[dome]
    slot = dome & (np.abs((xx - ox) - (oy - yy) * .5) < 4); s.a[slot] = rgb("#1A0F3A")
    s.line(ox + 4, oy - 12, ox + 17, oy - 34, "#E8ECFF", 1, 3); s.rect(ox + 15, oy - 36, 5, 3, "#3FE0FF")
    s.rect(ox - R - 2, oy, 2 * R + 4, 32, "#241B62"); s.rect(ox - R - 2, oy, 2 * R + 4, 2, "#8B7BE0")
    for q in range(ox - R + 3, ox + R - 5, 10): s.rect(q, oy + 8, 6, 9, "#FFD678"); s.rect(q, oy + 12, 6, 1, "#7A4A2A")
    s.glow(ox, oy + 14, 40, AMBER, .38, 14)
    # mission control
    s.tower(20, 196, 62, ("#241B62", "#1C1552"), "#8B7BE0", 0)
    for q in range(25, 78, 9): s.rect(q, 202, 7, 6, CYAN, .8)
    s.glow(50, 206, 40, CYAN, .3, 12)

    # ---- right: the launch pad
    s.bake()
    for q, tilt in ((PAD - 74, 26), (PAD + 74, -26)):  # searchlights
        beam = np.clip(1 - np.abs((xx - q) - (GROUND - 8 - yy) * tilt / 90) / (3 + (GROUND - 8 - yy) * .10), 0, 1) ** .5 * np.clip((yy - 10) / 200, 0, 1) * (yy < GROUND - 8)
        beam = np.floor(beam * 12) / 12
        s.a += beam[..., None] * rgb("#7FB8FF") * .3
        s.rect(q - 5, 218, 10, 10, "#2A2168"); s.rect(q - 5, 217, 10, 2, "#FFFFFF"); s.glow(q, 217, 16, "#BFE0FF", .5)
    s.rect(PAD - 46, 212, 92, 16, "#2A2168"); s.rect(PAD - 46, 212, 92, 1, "#9C8CF0"); s.rect(PAD - 10, 216, 20, 12, "#0A0722")
    for q in range(PAD - 44, PAD + 44, 8): s.rect(q, 214, 4, 2, "#FBBF24"); s.rect(q + 4, 214, 4, 2, "#2A1503")
    tx = PAD + 20  # the service tower
    s.rect(tx, 92, 2, 120, "#C8506A"); s.rect(tx + 14, 92, 2, 120, "#8A2A50")
    for y in range(92, 212, 12): s.rect(tx, y, 16, 1, "#E0708A"); s.line(tx + 1, y, tx + 14, y + 12, "#8A2A50")
    for y in (112, 140, 172): s.rect(PAD + 8, y, 13, 2, "#E0708A")
    s.rect(tx + 7, 74, 1, 18, "#E0708A"); s.rect(tx + 6, 72, 3, 3, "#FF4860"); s.glow(tx + 7, 73, 14, "#FF4860", .7)
    for q in (PAD - 40, PAD + 48): s.rect(q, 176, 2, 36, "#5B4BA8"); s.rect(q - 3, 173, 8, 4, "#FFFFFF"); s.glow(q + 1, 176, 24, "#CFE4FF", .5)
    for q, R2 in ((950, 13), (982, 11)):  # tanks
        d = np.hypot(xx - q, yy - (214 - R2)); on = d < R2; t = np.floor(np.clip((xx - q + R2) / (2 * R2), 0, 1) * 5) / 5
        s.a[on] = (rgb("#D6DEFF") * (1 - t[..., None]) + rgb("#4A56A8") * t[..., None])[on]
        s.rect(q - R2 + 2, 212, 2, 16, "#6A7AC8"); s.rect(q + R2 - 4, 212, 2, 16, "#6A7AC8"); s.rect(q - R2, 214 - R2, R2 * 2, 1, "#8A9AE0")
    s.tower(1040, 172, 52, ("#241B62", "#1C1552"), "#8B7BE0", .4, (6, 7), [CYAN, "#A5F3FC"], .8); s.tower(1096, 188, 70, ("#241B62", "#1C1552"), "#8B7BE0", .4, (6, 7), [AMBER, "#FDE68A"], .8)
    s.tower(728, 196, 34, ("#241B62", "#1C1552"), "#8B7BE0", .5, (6, 7), [AMBER, "#FDE68A"], .8)
    s.bake()
    s.quarter()
    for x in (CX - 40, CX - 128, CX - 224, CX - 318, CX - 412, CX + 236, CX + 424, CX + 508, CX + 592): s.lamp(x)
    return s


ROCKET = 100  # height


def rocket_sprite():
    """Drawn separately: it flies in the animation. 29 x 100."""
    a = np.zeros((ROCKET, 29, 4)); c = 14
    def put(y, x, col): a[y, x, :3] = rgb(col); a[y, x, 3] = 255
    for y in range(ROCKET - 6):
        half = 7 if y > 26 else int(round(7 * np.sqrt(max(0, 1 - ((26 - y) / 27) ** 2))))
        if y > 84: half = 7 - (y - 84) // 4
        for q in range(-half, half + 1):
            t = (q + half) / max(1, 2 * half)
            col = mix("#FFFFFF", "#7A86D0", min(1, max(0, t * 1.5 - .25)))
            if y < 20: col = mix("#FF8FC4", "#A82A6A", min(1, max(0, t * 1.4 - .2)))
            elif 58 <= y < 61 or 64 <= y < 65: col = mix("#FF4FA8", "#8A1E5A", t)
            put(y, c + q, col)
    for y in range(ROCKET - 6):  # window
        for q in range(-4, 5):
            d = np.hypot(q, y - 33)
            if d < 4.4: put(y, c + q, "#4A56A8" if d > 3 else "#A5F3FC" if q + y - 33 < -1 else "#1689B8")
    for j, row in enumerate(FONT["₿"].split()):
        for i, b in enumerate(row):
            if b == "1": put(46 + j, c - 2 + i, "#E07A10")
    for y in range(66, 96):  # fins
        w = int(min(7, (y - 64) / 3))
        for q in range(w):
            put(y, c - 8 - q + (1 if y > 84 else 0) * 0, "#FF7AB8" if q == w - 1 else "#D83A8A"); put(y, c + 8 + q, "#8A1E5A")
    for y in range(ROCKET - 8, ROCKET):
        for q in range(-4 - (y - ROCKET + 8) // 3, 5 + (y - ROCKET + 8) // 3): put(y, c + q, mix("#6A6AA8", "#2A2456", (q + 6) / 12))
    return a


ALL = {"city": city, "bridge": bridge, "peaks": peaks, "port": port, "space": spaceport}
if __name__ == "__main__":
    path = os.path.join(HERE, "data.json")
    data = json.load(open(path)) if os.path.exists(path) else {}
    for name in [n for n in sys.argv[1:] if n in ALL] or ALL:
        scene = ALL[name]()
        out = scene.finish()
        save(out, os.path.join(HERE, name + ".png"))
        if "--game" in sys.argv:
            save(out, ART + "night-wide.png")
            for n in range(STAGES): save(stage(n), ART + f"night-wide-{n}.png")
        data[name] = {"windows": scene.seen(), "stars": scene.twinkles()}
        if hasattr(scene, "sky"):
            open_sky = scene.sky & (np.abs(scene.a - scene.before).max(2) < 40)
            m = np.zeros((GROUND, W, 4), np.uint8); m[open_sky] = 255
            Image.fromarray(m, "RGBA").save(os.path.join(HERE, name + "-sky.png"), optimize=True)
        if "--look" in sys.argv: save(compose(out), os.path.join(HERE, name + "-look.png"))
    Image.fromarray(rocket_sprite().round().astype(np.uint8), "RGBA").save(os.path.join(HERE, "rocket.png"))
    for n in range(STAGES): save(cutout(f"night-{n}"), os.path.join(HERE, f"lab-{n}.png"))
    data.update(wave=[int(v) for v in WAVE], fade=[round(float(v), 3) for v in FADE], turbines=TURBINES, pad=PAD)
    json.dump(data, open(path, "w"), separators=(",", ":"))
