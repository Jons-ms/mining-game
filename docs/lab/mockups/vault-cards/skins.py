# Skins for the cards of the players' own coins (chosen on the design floor): the same size and rules as the pictures in cards.py.
#   python3 docs/lab/mockups/vault-cards/skins.py some-folder
import math, random, sys
from PIL import Image, ImageDraw
from cards import W, H, INK, BAYER, mix, ramp, stars, disc, halo, frame, scene_own

def dith(x, y, t):
    return int(t) + (1 if (t - int(t)) * 16 > BAYER[y % 4][x % 4] else 0)

def city(px, d, c, rnd):
    ramp(px, 0, 0, W, 72, [(14, 8, 48), (62, 22, 110), (190, 60, 150)]); stars(px, rnd, 30, 26, (230, 200, 255))
    halo(px, 92, 30, 13, 40, (255, 150, 220), .4); disc(px, 92, 30, 13, lambda x, y: (255, 214, 236) if (y - 17) % 6 < 5 or y < 30 else None)
    def tower(x, w, top, wall, edge, lit):
        d.rectangle([x, top, x + w - 1, 71], fill=wall); d.line([x, top, x, 71], fill=edge); d.line([x, top, x + w - 1, top], fill=edge)
        for y in range(top + 4, 69, 4):
            for q in range(x + 2, x + w - 2, 3):
                if rnd.random() < .5: px[q, y] = px[q, y + 1] = rnd.choice(lit)
    warm = [(255, 214, 79), (255, 173, 61), (255, 236, 170)]; cold = [(63, 224, 255), (160, 240, 255), (255, 120, 220)]
    x = 0
    while x < W:                            # the far row
        w = rnd.randrange(8, 15); top = rnd.randrange(50, 62) if x < 78 else rnd.randrange(38, 54); tower(x, w, top, (44, 18, 86), (84, 36, 130), warm); x += w
    for x, w, top in ((70, 13, 50), (86, 15, 40), (104, 12, 24), (119, 17, 33), (139, 14, 19), (154, 6, 42)): tower(x, w, top, (22, 12, 58), (104, 70, 200), cold if w % 2 else warm)
    d.line([110, 12, 110, 24], fill=(104, 70, 200)); d.rectangle([109, 10, 111, 12], fill=(255, 72, 96)); d.line([146, 8, 146, 19], fill=(104, 70, 200)); d.rectangle([145, 7, 147, 8], fill=(255, 72, 96))
    d.rectangle([122, 38, 125, 58], fill=(12, 8, 34), outline=(255, 79, 168))   # a neon sign
    for y in range(41, 57, 4): d.line([123, y, 124, y], fill=(255, 190, 230))
    d.rectangle([88, 44, 97, 48], fill=(12, 8, 34), outline=(63, 224, 255)); d.line([90, 46, 95, 46], fill=(190, 250, 255))
    for y in range(72, H):                  # the city in the water
        for x in range(W):
            s = px[max(0, min(W - 1, x + int(1.6 * math.sin(y * 1.7)))), max(0, 71 - (y - 72) * 2)]
            px[x, y] = mix(s, (12, 8, 44), .45 + (y - 72) / 60)
    d.line([0, 72, W, 72], fill=(150, 90, 230))

def fire(px, d, c, rnd):
    ramp(px, 0, 0, W, 78, [(18, 6, 26), (72, 14, 34), (196, 52, 30)])
    halo(px, 116, 24, 3, 48, (255, 120, 40), .7)
    for k in range(9):                      # smoke
        a, b, r = 116 + rnd.randrange(-10, 34) + k, 14 - k, rnd.randrange(5, 11)
        disc(px, a, b + 2, r, lambda x, y, b=b: mix((58, 24, 44), (150, 56, 50), max(0, (y - b) / 12)) if (x * 3 + y * 5) % 11 else None)
    def side(y): return 7 + (y - 30) * .92 + 2.2 * math.sin(y / 3.1)
    for y in range(30, 82):
        for x in range(int(116 - side(y)), int(116 + side(y + 4)) + 1):
            if 0 <= x < W:
                u = (x - 116) / side(y + 2); px[x, y] = mix((104, 36, 50), (34, 10, 34), dith(x, y, (u + 1) * 2) / 4)
    for sx, k, n in ((114, -.42, 50), (119, .34, 46), (116, .02, 50)):   # lava
        for i in range(n):
            y = 30 + i; x = int(sx + k * i + 2 * math.sin(i / 4 + k * 9)); w = 1 + (i % 9 < 5) + (k == .02)
            for q in range(-1, w + 1):
                if 0 <= x + q < W: px[x + q, y] = (255, 230, 120) if 0 <= q < w - 1 or q == 0 else (255, 116, 40)
    d.line([109, 30, 124, 30], fill=(255, 236, 150)); d.line([108, 31, 125, 31], fill=(255, 140, 50))
    for i in range(64):                     # the eruption
        a = rnd.uniform(-2.5, -.64); r = rnd.uniform(2, 28); x, y = int(116 + r * math.cos(a) * .8), int(30 + r * math.sin(a))
        if 1 < x < W - 2 and 1 < y < H: px[x, y] = rnd.choice([(255, 240, 160), (255, 170, 60), (255, 92, 50)]); px[x, y + 1] = (255, 120, 40)
    for x in range(W):                      # the ground and the river of fire
        h = int(77 + 2 * math.sin(x / 9) + 2 * math.sin(x / 4))
        for y in range(h, H): px[x, y] = (30, 10, 32)
        px[x, h] = (128, 44, 48)
        y = int(88 + 3 * math.sin(x / 14)); px[x, y] = (255, 210, 90); px[x, y + 1] = (255, 120, 40); px[x, y - 1] = (176, 48, 40); px[x, y + 2] = (150, 36, 40)

def forest(px, d, c, rnd):
    ramp(px, 0, 0, W, H, [(8, 26, 34), (16, 66, 58), (10, 34, 34)]); halo(px, 116, 50, 4, 66, (170, 240, 90), .36)
    for x, w, t in ((4, 7, .55), (24, 5, .4), (45, 8, .6), (68, 5, .4), (88, 4, .3), (150, 8, .6), (138, 4, .35)):   # trunks
        for y in range(0, 84):
            for q in range(-(y > 74) * ((y - 74) // 3), w + (y > 74) * ((y - 74) // 3)):
                if 0 <= x + q < W: px[x + q, y] = mix(px[x + q, y], (4, 14, 22), t + .25 * (q > w * .6))
    for i in range(26):                     # leaves above
        x, y, r = rnd.randrange(W), rnd.randrange(-4, 7), rnd.randrange(5, 10); disc(px, x, y, r, lambda a, b, y=y: (8, 36, 34) if b < y + 3 else (22, 84, 60))
    for x in range(W):
        h = int(80 + 2.4 * math.sin(x / 10) + 1.4 * math.sin(x / 3.3))
        for y in range(h, H): px[x, y] = (8, 30, 30) if y > h + 1 else (52, 140, 70)
        if x % 5 == 0: d.line([x, h - 2, x, h], fill=(76, 176, 80))
    def shroom(x, base, h, r, cap, spot):
        for y in range(base - h, base + 1):
            w = max(1, r // 4) + (y > base - 4)
            for q in range(-w, w + 1): px[x + q, y] = (238, 246, 214) if q < w * .3 else (150, 178, 150)
        for y in range(base - h - r, base - h + 2):
            e = (base - h + 2 - y) / (r + 2); w = int(r * 1.35 * math.sqrt(max(0, 1 - e * e)))
            for q in range(-w, w + 1):
                if 0 <= x + q < W: px[x + q, y] = mix(cap, (255, 255, 255), .5) if q < -w * .5 and y < base - h - r * .3 else cap if q < w * .45 else mix(cap, INK, .38)
        for a, b, s in ((-.55, .35, 1), (.1, .6, 2), (.62, .25, 1), (-.1, .2, 1)): disc(px, int(x + a * r), int(base - h - b * r), s, lambda *_: spot)
        for q in range(-int(r * 1.2), int(r * 1.2) + 1, 3):
            if 0 <= x + q < W: px[x + q, base - h + 2] = mix(cap, INK, .55)
    halo(px, 122, 44, 14, 34, (214, 255, 120), .5)
    shroom(122, 84, 34, 19, (182, 240, 60), (250, 255, 220)); shroom(98, 85, 18, 11, (95, 230, 160), (230, 255, 240)); shroom(146, 86, 20, 10, (255, 196, 74), (255, 246, 214)); shroom(110, 87, 7, 5, (182, 240, 60), (250, 255, 220)); shroom(84, 85, 6, 4, (255, 196, 74), (255, 246, 214))
    for _ in range(30):                     # fireflies
        x, y = rnd.randrange(4, W - 4), rnd.randrange(16, 80); px[x, y] = (246, 255, 170)
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)): px[x + a, y + b] = mix(px[x + a, y + b], (190, 240, 90), .45)

def light(px, d, c, rnd):
    ramp(px, 0, 0, W, 73, [(8, 12, 36), (18, 40, 82), (52, 90, 130)])
    for k in range(20):                     # storm clouds
        x, y, r = rnd.randrange(W), rnd.randrange(0, 15), rnd.randrange(6, 13); disc(px, x, y, r, lambda a, b, y=y, r=r: (22, 34, 70) if b < y + r * .35 else (48, 72, 116))
    for x in range(0, 126):                 # the beam
        s = (126 - x) * .15 + 1
        for y in range(int(30 - s), int(30 + s * .6) + 1):
            if 0 <= y < 66: px[x, y] = mix(px[x, y], (255, 236, 130), (.5 if abs(y - 30) < s * .35 else .28) * (.35 + .65 * x / 126) if dith(x, y, 1.5) == 1 or x > 60 else .12)
    d.line([38, 14, 33, 24, 38, 25, 31, 40], fill=(214, 236, 255)); halo(px, 126, 30, 4, 24, (255, 236, 130), .7)
    for x in range(W):                      # waves
        for k, (b, dark, top) in enumerate(((66, (18, 60, 104), (120, 190, 220)), (75, (12, 42, 84), (90, 160, 206)), (86, (8, 26, 62), (60, 120, 176)))):
            h = int(b + 3 * math.sin(x / (7 + k * 2) + k * 2) + 1.5 * math.sin(x / 3.4 + k))
            for y in range(h, H): px[x, y] = dark
            px[x, h] = top
            if math.sin(x / (7 + k * 2) + k * 2) < -.7: px[x, h + 1] = (226, 246, 255)
    d.polygon([(100, 78), (106, 68), (115, 63), (138, 63), (147, 69), (154, 78)], fill=(38, 34, 62)); d.line([106, 68, 115, 63, 138, 63], fill=(92, 88, 134)); d.line([100, 78, 154, 78], fill=(150, 206, 232))
    for y in range(36, 65):
        w = 5 + (y - 36) / 7
        for x in range(int(127 - w), int(127 + w) + 1):
            u = (x - 127) / w; base = (232, 60, 72) if ((y - 36) // 6) % 2 else (240, 238, 255); px[x, y] = mix(base, INK, .5 if u > .55 else .22 if u > .1 else 0)
    d.rectangle([120, 33, 134, 35], fill=(38, 34, 62)); d.rectangle([123, 26, 131, 33], fill=(255, 244, 176)); d.rectangle([126, 28, 128, 31], fill=(255, 255, 255)); d.line([123, 26, 123, 33], fill=(38, 34, 62)); d.line([131, 26, 131, 33], fill=(38, 34, 62))
    for i in range(5): d.line([122 + i, 25 - i, 132 - i, 25 - i], fill=(176, 40, 60))
    d.rectangle([125, 57, 128, 64], fill=(38, 34, 62)); d.rectangle([126, 45, 127, 47], fill=(38, 34, 62))
    for _ in range(80):
        x, y = rnd.randrange(3, W - 3), rnd.randrange(3, 92); px[x, y] = mix(px[x, y], (190, 220, 255), .35); px[x - 1, y + 1] = mix(px[x - 1, y + 1], (190, 220, 255), .3)

def sakura(px, d, c, rnd):
    ramp(px, 0, 0, W, 80, [(30, 18, 66), (104, 50, 108), (240, 140, 140)]); stars(px, rnd, 22, 24, (255, 220, 230))
    halo(px, 98, 40, 15, 40, (255, 214, 190), .4); disc(px, 98, 40, 15, lambda x, y: (255, 236, 214))
    d.polygon([(38, 74), (70, 44), (78, 44), (112, 74)], fill=(96, 62, 128)); d.polygon([(63, 51), (70, 44), (78, 44), (86, 51), (80, 54), (75, 50), (70, 55)], fill=(255, 236, 246))
    for x in range(W):
        h = int(75 - 6 * max(0, math.sin((x - 60) / 32)) if x > 60 else 75)
        for y in range(h, H): px[x, y] = (58, 28, 72) if y > h + 1 else (190, 92, 120)
    for y in range(34, 74):                 # the trunk
        x = 134 + 3 * math.sin(y / 9) - (y - 34) * .06; w = 2.4 + max(0, y - 62) * .35
        for q in range(int(x - w), int(x + w) + 1): px[q, y] = (52, 24, 46) if q > x else (104, 54, 72)
    d.line([134, 52, 120, 38], fill=(80, 40, 60), width=2); d.line([135, 47, 150, 34], fill=(52, 24, 46), width=2)
    for k in range(120):                    # blossom
        a, r = rnd.uniform(0, 6.283), rnd.random() ** .6; x, y = 134 + 27 * r * math.cos(a), 27 + 15 * r * math.sin(a)
        s = rnd.randrange(3, 6); t = (y - 12) / 32
        disc(px, x, y, s, lambda A, B, t=t: mix((255, 206, 220), (206, 76, 124), min(1, max(0, t + (.25 if (A + B) % 5 == 0 else 0)))))
    for _ in range(54):
        a, r = rnd.uniform(0, 6.283), rnd.random() ** .5; x, y = int(134 + 26 * r * math.cos(a)), int(25 + 14 * r * math.sin(a))
        if 1 < x < W - 2 and 1 < y: px[x, y] = (255, 246, 250)
    for _ in range(40):                     # petals in the wind
        x, y = rnd.randrange(6, W - 6), rnd.randrange(28, 92); px[x, y] = (255, 190, 210); px[x + 1, y] = (255, 150, 184)
    for x, y in ((104, 72), (118, 72)): d.rectangle([x, y - 14, x + 1, y], fill=(226, 62, 72))
    d.line([100, 57, 123, 57], fill=(226, 62, 72)); d.line([99, 56, 124, 56], fill=(255, 110, 100)); d.line([103, 61, 120, 61], fill=(226, 62, 72))

def island(px, d, c, rnd):
    ramp(px, 0, 0, W, H, [(10, 26, 62), (20, 92, 116), (120, 214, 190)]); stars(px, rnd, 30, 34, (214, 255, 244))
    def cloud(x, y, k, col, low):
        for a, b, r in ((0, 0, 5), (6, -2, 6), (13, 0, 5), (-6, 1, 3), (19, 1, 3)): disc(px, x + a * k, y + b * k, r * k, lambda X, Y: col if Y < y + 2 * k else low)
    cloud(20, 70, 1, (150, 220, 214), (104, 186, 186)); cloud(60, 88, 1.3, (190, 240, 226), (140, 214, 202)); cloud(142, 90, 1.4, (190, 240, 226), (140, 214, 202)); cloud(6, 92, 1.3, (190, 240, 226), (140, 214, 202))
    halo(px, 120, 46, -1, 52, (180, 255, 226), .35)
    for y in range(50, 86):                 # the rock below
        w = 31 * (1 - (y - 50) / 36) ** .75 + 1.6 * math.sin(y * 1.3)
        for x in range(int(120 - w), int(120 + w * .95) + 1):
            if 0 <= x < W:
                u = (x - 120) / (w + .1); px[x, y] = (164, 112, 118) if u < -.45 else (120, 76, 104) if u < .2 else (76, 48, 84)
                if (x * 7 + y * 13) % 29 == 0: px[x, y] = (56, 34, 70)
    d.ellipse([88, 45, 152, 55], fill=(52, 156, 92)); d.ellipse([90, 44, 150, 52], fill=(104, 214, 112))
    for _ in range(40):
        a = rnd.uniform(0, 6.28); px[int(120 + 27 * math.cos(a) * rnd.random()), int(48 + 3 * math.sin(a))] = (170, 246, 140)
    d.ellipse([98, 46, 112, 50], fill=(70, 196, 236))
    for y in range(49, 84):                 # the waterfall
        for x in range(99, 104): px[x, y] = (226, 252, 255) if (x + y * 2) % 5 < 2 else (110, 214, 244)
    for x, y, r in ((101, 85, 4), (96, 86, 3), (106, 86, 3)): disc(px, x, y, r, lambda *_: (220, 250, 250))
    d.rectangle([134, 32, 136, 47], fill=(104, 62, 76))
    for x, y, r in ((135, 27, 9), (127, 31, 6), (143, 31, 6), (135, 20, 6)): disc(px, x, y, r, lambda X, Y, x=x, y=y: (150, 236, 120) if X - x + Y - y < -4 else (72, 186, 104) if X - x + Y - y < 4 else (36, 122, 92))
    d.rectangle([115, 38, 126, 47], fill=(240, 232, 255)); d.rectangle([122, 38, 126, 47], fill=(176, 164, 214)); d.polygon([(112, 38), (120, 30), (129, 38)], fill=(226, 84, 92)); d.rectangle([118, 42, 120, 47], fill=(94, 56, 82)); d.rectangle([123, 41, 124, 43], fill=(255, 224, 120))
    for x, y in ((84, 26), (90, 22), (76, 20)): d.line([x - 2, y - 1, x, y], fill=(240, 255, 250)); d.line([x, y, x + 2, y - 1], fill=(240, 255, 250))

def castle(px, d, c, rnd):
    ramp(px, 0, 0, W, 88, [(12, 14, 52), (44, 52, 128), (150, 160, 226)]); stars(px, rnd, 44, 40, (226, 234, 255))
    for x in range(W):
        for k, y0 in enumerate((14, 22)):   # a cold light in the sky
            y1 = y0 + 5 * math.sin(x / 18 + k * 2)
            for i in range(9):
                if (x + i) % 3 and 0 <= y1 - i < H: px[x, int(y1 - i)] = mix(px[x, int(y1 - i)], (180, 140, 255) if k else (120, 220, 255), .3 * (1 - i / 9))
    def peak(x, base, h, w):
        for i in range(h):
            y = base - i; half = w * (h - i) / h + 1.4 * math.sin(i * 1.1)
            for X in range(int(x - half), int(x + half) + 1):
                if 0 <= X < W: px[X, y] = ((238, 244, 255) if X < x else (168, 180, 232)) if i > h * .52 + 3 * math.sin(X) else ((96, 104, 176) if X < x else (66, 70, 140))
    peak(30, 80, 34, 34); peak(74, 80, 44, 36); peak(152, 80, 50, 34)
    def tower(x, w, top, base, roof):
        for y in range(top, base):
            for q in range(w): px[x + q, y] = (236, 244, 255) if q < w * .3 else (186, 202, 246) if q < w * .7 else (128, 142, 214)
        for i in range(roof):
            half = (w / 2 + 1.5) * (roof - i) / roof
            for X in range(int(x + w / 2 - half), int(x + w / 2 + half) + 1): px[X, top - 1 - i] = (150, 226, 255) if X < x + w / 2 else (76, 140, 224)
        d.line([x + w // 2, top + 4, x + w // 2, top + 7], fill=(255, 214, 110))
    halo(px, 116, 48, 10, 44, (190, 220, 255), .4)
    tower(110, 13, 34, 80, 19); tower(96, 9, 50, 80, 13); tower(128, 9, 46, 80, 14)
    d.rectangle([92, 64, 141, 80], fill=(166, 184, 240)); d.line([92, 64, 141, 64], fill=(244, 249, 255))
    for x in range(92, 141, 5): d.rectangle([x, 61, x + 2, 64], fill=(236, 244, 255))
    d.rectangle([113, 70, 119, 80], fill=(40, 40, 104)); d.line([114, 69, 118, 69], fill=(40, 40, 104)); d.rectangle([115, 73, 117, 80], fill=(255, 206, 100))
    for x in (99, 105, 126, 133): d.line([x, 70, x, 73], fill=(255, 214, 110))
    for x in range(W):
        h = int(80 + 2 * math.sin(x / 11) + math.sin(x / 4))
        for y in range(h, H): px[x, y] = (206, 218, 252) if y < h + 2 else mix((130, 146, 220), (54, 60, 140), (y - h) / 16)
    for _ in range(60): x, y = rnd.randrange(3, W - 3), rnd.randrange(6, 94); px[x, y] = (255, 255, 255)

def synth(px, d, c, rnd):                    # the sun over a neon grid
    ramp(px, 0, 0, W, 62, [(16, 6, 52), (74, 16, 108), (206, 40, 142), (255, 140, 92)]); stars(px, rnd, 46, 30, (255, 220, 255))
    halo(px, 112, 40, 24, 58, (255, 120, 150), .5)
    def sun(x, y):
        k = (y - 16) / 48
        if y > 34 and (y - 34) % 6 < 1 + (y - 34) // 8: return None
        return mix((255, 240, 130), (255, 60, 150), dith(x, y, k * 8) / 8)
    disc(px, 112, 40, 24, sun)
    for x in range(W):                      # far mountains, lit from behind
        h = int(61 - max(0, 13 - abs(x - 58) * .5 + 2 * math.sin(x * .9)) - max(0, 9 - abs(x - 86) * .55 + 1.5 * math.sin(x * 1.3)) - max(0, 12 - abs(x - 152) * .5 + 2 * math.sin(x * .8)))
        for y in range(h, 62): px[x, y] = (46, 14, 86)
        if h < 61: px[x, h] = (255, 110, 200)
    for y in range(62, H):                  # the grid
        t = (y - 62) / (H - 62)
        for x in range(W):
            u = (x - 112) / (3 + t * 34); near = abs(u - round(u)) * (3 + t * 34)
            px[x, y] = (255, 92, 214) if near < .55 + t * .4 else mix((52, 12, 96), (20, 6, 52), t)
    for i in range(1, 9):
        y = int(62 + 36 * (i / 8.4) ** 2.1); d.line([0, y, W, y], fill=mix((255, 150, 230), (190, 60, 200), i / 9))
    d.line([0, 62, W, 62], fill=(255, 214, 240))
    for bx, top, lean in ((144, 26, -3), (153, 38, 2)):   # palms
        for y in range(top, 72):
            x = int(bx + lean * math.sin((72 - y) / 46 * 1.6)); d.line([x, y, x + 1, y], fill=(22, 6, 46))
        tx = int(bx + lean * math.sin((72 - top) / 46 * 1.6))
        for a in range(7):
            ang = -2.95 + a * .47
            for q in range(13):
                x = tx + q * math.cos(ang); y = top + q * math.sin(ang) * .62 + (q / 6.2) ** 2.1
                for e in range(2 if q < 10 else 1):
                    if 0 <= x < W and 0 <= y + e < H: px[int(x), int(y + e)] = (22, 6, 46)

def aurora(px, d, c, rnd):                   # the northern lights over a lake
    ramp(px, 0, 0, W, 66, [(6, 10, 38), (10, 26, 70), (22, 58, 104)]); stars(px, rnd, 70, 50, (220, 236, 255))
    for k, (y0, amp, wave, top, low) in enumerate(((44, 8, 21, (150, 90, 255), (60, 230, 200)), (34, 7, 15, (90, 120, 255), (90, 255, 170)), (50, 5, 28, (255, 110, 210), (120, 255, 190)))):
        for x in range(W):
            foot = y0 + amp * math.sin(x / wave + k * 1.9) + 3 * math.sin(x / 6 + k); tall = 17 + 8 * math.sin(x / 9 + k * 2.4) + 3 * math.sin(x * 1.1)
            for i in range(int(tall) + 3):
                y = int(foot - i)
                if not 1 < y < 64: continue
                t = i / (tall + 3); v = (1 - t) ** 1.3 * .82 * (.72 + .28 * math.sin(x * .8 + k * 2)); v = dith(x, y, v * 7) / 7
                px[x, y] = mix(px[x, y], mix(low, top, t), v)
    for x in range(W):                      # hills
        h = int(60 - 5 * math.sin(x / 26 + 1) - 2 * math.sin(x / 7))
        for y in range(h, 67): px[x, y] = (12, 30, 62) if y > h else (90, 170, 190)
    def pine(x, base, h):
        for i in range(h):
            half = (i % 5) * .55 + i / h * 4.4
            for X in range(int(x - half), int(x + half) + 1):
                if 0 <= X < W: px[X, base - h + i] = (44, 92, 104) if X < x - half + 1.3 else (8, 20, 44)
        d.line([x, base, x, base + 1], fill=(8, 20, 44))
    for x, base, h in ((8, 68, 15), (18, 67, 11), (31, 68, 17), (43, 67, 10), (72, 67, 12), (82, 68, 16), (91, 67, 10), (134, 68, 15), (143, 67, 20), (153, 68, 26)): pine(x, base, h)
    d.rectangle([106, 57, 121, 67], fill=(66, 38, 52)); d.polygon([(103, 57), (113, 48), (124, 57)], fill=(226, 238, 255)); d.line([104, 57, 123, 57], fill=(150, 176, 222)); d.rectangle([117, 47, 119, 52], fill=(66, 38, 52))
    for x in (108, 115): d.rectangle([x, 60, x + 3, 63], fill=(255, 210, 100)); d.point([x, 60], fill=(255, 246, 200))
    for i in range(9): x = 118 + int(2 * math.sin(i / 1.6)) + i // 3; d.line([x, 45 - i * 2, x + 1, 45 - i * 2], fill=mix((200, 214, 240), (40, 90, 130), i / 9))
    for y in range(68, H):                  # the lake
        for x in range(W):
            s = px[max(0, min(W - 1, x + int(1.5 * math.sin(y * 1.4 + x / 30)))), max(0, 67 - int((y - 68) * 1.7))]; px[x, y] = mix(s, (8, 18, 54), .34 + (y - 68) / 80)
        if y % 5 == 0:
            for _ in range(5): x = rnd.randrange(4, W - 16); d.line([x, y, x + rnd.randrange(3, 10), y], fill=(110, 190, 200))
    d.line([0, 68, W, 68], fill=(150, 214, 226))

def jelly(px, d, c, rnd):                    # jellyfish in the deep
    ramp(px, 0, 0, W, H, [(20, 70, 140), (14, 38, 110), (12, 18, 70), (8, 8, 40)])
    for x in range(W):                      # light from above
        for y in range(0, 74):
            u = (x - y * .42) % 34
            if u < 9 and (x + y) % 2 == 0: px[x, y] = mix(px[x, y], (120, 220, 255), .3 * (1 - y / 74))
    def one(cx, cy, r, light, main, deep, seed):
        halo(px, cx, cy, r * .5, r * 2.5, main, .5)
        for n in range(-3, 4):              # the arms
            x0 = cx + n * r * .27
            for i in range(int(r * (2.5 - abs(n) * .2))):
                y = int(cy + r * .3 + i); x = int(x0 + (1.1 + i * .06) * math.sin(i / (3.1 + r / 9) + n * .8 + seed))
                if 0 <= x < W and y < H - 1:
                    px[x, y] = mix(light if n % 2 else main, px[x, y], i / (r * 2.7))
                    if n in (-1, 0, 1) and i < r * 1.5 and x + 1 < W: px[x + 1, y] = mix(main, px[x + 1, y], .2 + i / (r * 2.7))
        for y in range(int(cy - r), int(cy + r * .36) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                q = math.hypot((x - cx) / r, (y - cy) / (r * .96) if y < cy else (y - cy) / (r * .42))
                if q > 1 or not (0 <= x < W and 0 <= y < H): continue
                u = ((x - cx) * .5 + (y - cy) * .9) / r
                v = light if u < -.62 else mix(light, main, .55) if u < -.3 else main if u < .22 else deep
                if y > cy + r * .12 and (x + seed * 3) % 5 < 2: v = light
                px[x, y] = mix(px[x, y], v, .94 if q > .86 else .84)
        for a, b in ((-.42, -.3), (0, -.46), (.38, -.22), (.06, -.05)):
            x, y = int(cx + a * r), int(cy + b * r); d.rectangle([x, y, x + max(1, r // 8), y + max(1, r // 8)], fill=light)
    one(74, 58, 7, (190, 250, 255), (60, 200, 240), (24, 96, 190), 1); one(146, 24, 9, (226, 206, 255), (150, 110, 255), (72, 48, 180), 2); one(112, 36, 19, (255, 220, 240), (255, 96, 190), (160, 40, 150), 0)
    for _ in range(46): x, y = rnd.randrange(3, W - 3), rnd.randrange(4, 90); px[x, y] = (150, 230, 255); px[x, y - 1] = mix(px[x, y - 1], (220, 250, 255), .5)
    for x in range(W):                      # the bottom
        h = int(88 + 3 * math.sin(x / 13) + 1.6 * math.sin(x / 4))
        for y in range(h, H): px[x, y] = (10, 10, 36)
        px[x, h] = (44, 60, 130)
    for x0, col, n in ((62, (255, 110, 160), 5), (92, (255, 170, 90), 6), (104, (120, 240, 200), 4)):
        for k in range(n):
            for i in range(9 - abs(k - n // 2) * 2):
                x = x0 + k * 2 + int(math.sin(i / 2 + k)); d.point([x, 89 - i], fill=mix(col, (30, 14, 60), .25 if (k + i) % 3 else 0))

def launch(px, d, c, rnd):                   # a rocket leaves the ground
    ramp(px, 0, 0, W, 78, [(8, 10, 40), (26, 28, 88), (92, 52, 130), (232, 120, 96)]); stars(px, rnd, 60, 48, (226, 232, 255))
    disc(px, 78, 20, 8, lambda x, y: (240, 236, 214) if (x - 78) + (y - 20) < 3 else (196, 190, 200)); disc(px, 75, 18, 2, lambda *_: (206, 200, 204)); disc(px, 81, 23, 1, lambda *_: (176, 170, 190))
    halo(px, 118, 62, 6, 62, (255, 170, 80), .8)
    for x in range(W):
        h = int(78 - 2 * math.sin(x / 15))
        for y in range(h, H): px[x, y] = (24, 14, 44)
        px[x, h] = (200, 100, 90)
    for y in range(22, 80):                 # the tower
        for x in (138, 146): d.point([x, y], fill=(48, 34, 76)); d.point([x + 1, y], fill=(150, 84, 96))
        k = (y - 22) % 8
        d.point([139 + k, y], fill=(96, 56, 90)); d.point([146 - k, y], fill=(96, 56, 90))
        if y % 8 == 6: d.line([138, y, 147, y], fill=(120, 70, 96))
    d.rectangle([141, 18, 143, 22], fill=(48, 34, 76)); d.rectangle([141, 16, 143, 17], fill=(255, 72, 96)); d.line([127, 36, 138, 36], fill=(120, 70, 96))
    for i in range(46):                     # the fire
        w = 3 + i * .1 + 1.2 * math.sin(i * 1.7); y = 47 + i
        for x in range(int(118 - w), int(118 + w) + 1):
            q = abs(x - 118) / w
            if y < 82: px[x, y] = (255, 255, 236) if q < .4 else (255, 224, 110) if q < .75 else (255, 146, 50)
    puffs = [(118 + side * k * 6.2 + rnd.uniform(-2, 2), 79 + abs(k) * .5 + row * 5 + rnd.uniform(-2, 2), rnd.uniform(4.5, 7.5) - row * .3) for row in range(3) for side in (-1, 1) for k in range(8)]
    for x, y, r in sorted(puffs, key=lambda q: q[1]):
        lit = max(0, 1 - abs(x - 118) / 40); tones = [mix(a, b, lit) for a, b in (((226, 208, 240), (255, 246, 206)), ((160, 134, 196), (255, 190, 120)), ((94, 70, 138), (214, 104, 84)))]
        disc(px, x, y, r, lambda X, Y, x=x, y=y, r=r, tones=tones: tones[0 if (X - x) * .45 + (Y - y) < -.38 * r else 1 if (X - x) * .45 + (Y - y) < .3 * r else 2])
    for y in range(6, 47):                  # the rocket
        w = 6 if y > 18 else 6 * math.sqrt(max(0, (y - 5) / 13))
        for x in range(int(118 - w), int(118 + w) + 1):
            u = (x - 118) / 6; px[x, y] = (255, 255, 255) if u < -.2 else (214, 218, 242) if u < .45 else (140, 142, 196)
    for y in (20, 41): d.line([112, y, 124, y], fill=(255, 79, 110)); d.line([112, y + 1, 124, y + 1], fill=(190, 40, 84))
    disc(px, 118, 27, 3, lambda x, y: (190, 246, 255) if x + y < 144 else (48, 160, 220)); d.point([(115, 25), (121, 25), (115, 29), (121, 29)], fill=(90, 92, 150))
    d.polygon([(112, 34), (106, 45), (106, 49), (112, 46)], fill=(255, 79, 110)); d.polygon([(124, 34), (130, 45), (130, 49), (124, 46)], fill=(170, 34, 80)); d.rectangle([115, 47, 121, 48], fill=(70, 62, 110))

SKINS = [("planet", "Планета", (139, 108, 255), scene_own), ("city", "Місто", (224, 92, 255), city), ("fire", "Вулкан", (255, 88, 66), fire), ("forest", "Ліс", (182, 240, 60), forest),
         ("light", "Маяк", (255, 225, 77), light), ("sakura", "Сакура", (255, 158, 181), sakura), ("island", "Острів", (95, 240, 208), island), ("castle", "Замок", (201, 214, 255), castle),
         ("synth", "Синтвейв", (255, 92, 214), synth), ("aurora", "Північ", (110, 240, 200), aurora), ("jelly", "Медузи", (255, 120, 200), jelly), ("launch", "Старт", (255, 170, 90), launch)]

def draw(fn, c):
    im = Image.new("RGB", (W, H)); px = im.load(); d = ImageDraw.Draw(im); fn(px, d, c, random.Random(4))
    for y in range(H):
        for x in range(W):
            t = max(0, .7 * (1 - x / 100)) if 22 < y < 64 else max(0, .46 * (1 - x / 96))
            if y > 70: t = max(t, .54 * min(1, (y - 70) / 6))
            px[x, y] = mix(px[x, y], INK, dith(x, y, t * 8) / 8)
    frame(d, c, mix(INK, c, .3))
    return im

if __name__ == "__main__":
    out = sys.argv[1]; sheet = Image.new("RGB", (330 * 4, 206 * 3), (10, 7, 34))
    for i, (key, _, c, fn) in enumerate(SKINS):
        im = draw(fn, c); im.save(f"{out}/s-{key}.png"); sheet.paste(im.resize((W * 2, H * 2), 0), (i % 4 * 330, i // 4 * 206))
    sheet.save(f"{out}/skins.png")
