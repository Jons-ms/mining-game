# The bank cards of the vault (Сховище): 160 x 98 native pixels, shown at x2.
#   python3 docs/lab/mockups/vault-cards/cards.py assets/lab/vault-cards.png
# draws one sheet, from top to bottom: UAH, CRYP, Blue, Bitc. The skins for the players' own coins are in skins.py.
import math, random, sys
from PIL import Image, ImageDraw

W, H = 160, 98
C = {"uah": (74, 222, 128), "cryp": (255, 79, 168), "blue": (63, 224, 255), "bitc": (255, 173, 61), "own": (139, 108, 255)}
INK = (12, 8, 34)

def mix(a, b, t):
    t = max(0, min(1, t))
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

def ramp(px, x0, y0, x1, y1, stops, steps=None):
    """Vertical dithered gradient between the colours of `stops`."""
    n = len(stops) - 1
    for y in range(y0, y1):
        t = (y - y0) / max(1, y1 - y0 - 1) * n
        i = min(n - 1, int(t)); f = t - i
        q = 4
        for x in range(x0, x1):
            g = f * q; k = int(g) + (1 if (g - int(g)) * 16 > BAYER[y % 4][x % 4] else 0)
            px[x, y] = mix(stops[i], stops[i + 1], k / q)

def frame(d, light, dark):
    d.rectangle([0, 0, W - 1, H - 1], outline=light)
    d.rectangle([1, 1, W - 2, H - 2], outline=dark)

# ---- Pictures ----
def stars(px, rnd, n, y1, tint, x0=0, x1=W):
    for _ in range(n):
        x, y = rnd.randrange(x0 + 2, x1 - 2), rnd.randrange(3, y1)
        px[x, y] = mix(tint, (255, 255, 255), rnd.random())
        if rnd.random() < .13:
            for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)): px[x + a, y + b] = mix(px[x + a, y + b], tint, .55)

def disc(px, cx, cy, r, fn):
    for y in range(int(cy - r), int(cy + r) + 1):
        for x in range(int(cx - r), int(cx + r) + 1):
            if 0 <= x < W and 0 <= y < H and math.hypot(x - cx, y - cy) <= r:
                v = fn(x, y)
                if v: px[x, y] = v

def halo(px, cx, cy, r0, r1, col, k):
    for y in range(H):
        for x in range(W):
            r = math.hypot(x - cx, y - cy)
            if r0 < r < r1:
                t = (1 - (r - r0) / (r1 - r0)) * k; t = (int(t * 10) + (1 if (t * 10 % 1) * 16 > BAYER[y % 4][x % 4] else 0)) / 10
                px[x, y] = mix(px[x, y], col, t)

def scene_uah(px, d, c, rnd):               # a windmill over the night fields
    ramp(px, 0, 0, W, 72, [(8, 12, 40), (12, 44, 66), (30, 112, 98)]); stars(px, rnd, 42, 44, (190, 255, 220))
    halo(px, 92, 24, 10, 34, (190, 255, 214), .42)
    disc(px, 92, 24, 10, lambda x, y: (214, 246, 214) if (x + y) % 9 or y < 20 else (176, 222, 190))
    for x, y, r in ((89, 22, 2), (95, 28, 2), (94, 19, 1)): disc(px, x, y, r, lambda a, b: (172, 218, 186))
    for x in range(W):
        h1 = int(60 + 4 * math.sin(x / 17) + 3 * math.sin(x / 7.3)); h2 = int(69 + 4 * math.sin(x / 23 + 2))
        for y in range(h1, H): px[x, y] = (14, 66, 66)
        for y in range(h2, H): px[x, y] = (10, 48, 50)
        px[x, h1] = (42, 128, 104); px[x, h2] = (30, 98, 82)
    for i in range(0, 14):                  # rows of wheat towards the viewer
        for y in range(76, H):
            t = (y - 76) / 22; x = int(80 + (i - 6.5) * (7 + 22 * t))
            for q in range(1 + int(t * 3)):
                if 0 <= x + q < W: px[x + q, y] = (232, 190, 66) if (y + i) % 3 else (160, 122, 40)
    tx, ty = 130, 66                        # the mill
    for y in range(34, ty + 4):
        w = 5 + (y - 34) // 6
        for x in range(tx - w, tx + w + 1): px[x, y] = (34, 26, 62) if x > tx - w + 2 else (74, 60, 118)
    for i in range(7): d.line([tx - 6 + i, 33 - i, tx + 6 - i, 33 - i], fill=(120, 44, 84) if i < 5 else (170, 66, 112))
    d.rectangle([tx - 1, 47, tx + 2, 51], fill=(255, 214, 79)); d.rectangle([tx - 2, 62, tx + 3, 69], fill=(255, 190, 70)); px[tx, 65] = (120, 70, 20)
    for a in (.42, .42 + math.pi / 2, .42 + math.pi, .42 + 1.5 * math.pi):
        for r in range(2, 25):
            x, y = tx + r * math.cos(a), 34 + r * math.sin(a); px[round(x), round(y)] = (240, 232, 255)
            if r > 7:
                for q in range(1, 5):
                    X, Y = round(x - q * math.sin(a)), round(y + q * math.cos(a))
                    if 0 <= X < W and 0 <= Y < H: px[X, Y] = (176, 160, 220) if (r % 4 and q < 4) else (112, 96, 170)
    d.rectangle([tx - 1, 33, tx + 1, 35], fill=(255, 214, 79))

def scene_cryp(px, d, c, rnd):              # a cave with crystals
    ramp(px, 0, 0, W, H, [(20, 8, 44), (52, 14, 78), (26, 8, 50)])
    halo(px, 122, 58, 6, 74, c, .62)
    for x in range(W):                      # rock above and below
        top = int(9 + 5 * abs(math.sin(x / 9.0)) + 5 * abs(math.sin(x / 4.1 + 1))); bot = int(80 - 4 * math.sin(x / 13) - 3 * abs(math.sin(x / 5)))
        for y in range(0, top): px[x, y] = (18, 8, 38) if y < top - 1 else (92, 34, 112)
        for y in range(bot, H): px[x, y] = (20, 8, 42) if y > bot + 1 else (112, 40, 126)
    for x, n in ((14, 13), (39, 9), (64, 17), (97, 10), (148, 16)):
        for i in range(n):
            w = (n - i) // 4
            for q in range(-w, w + 1): px[max(0, min(W - 1, x + q)), 13 + i] = (18, 8, 38) if q < w else (92, 34, 112)
    def crystal(x, base, w, h, lean, tone):
        for i in range(h):
            y = base - i; half = w if i < h - w * 1.4 else max(0, (h - i) / 1.4); mid = x + lean * i
            for X in range(int(mid - half), int(mid + half) + 1):
                if 0 <= X < W and 0 <= y < H:
                    u = (X - mid) / (half + .01)
                    px[X, y] = mix(tone, (255, 255, 255), .72) if u < -.55 else mix(tone, (255, 255, 255), .22) if u < .15 else mix(tone, (40, 6, 60), .32) if u < .7 else mix(tone, (40, 6, 60), .6)
    for a in ((142, 84, 5, 34, .22, (190, 70, 220)), (103, 85, 5, 30, -.28, (190, 70, 220)), (131, 86, 6, 52, .08, c), (113, 87, 6, 44, -.12, c), (122, 88, 8, 64, 0, (255, 104, 182)), (150, 88, 3, 16, .4, c), (94, 88, 3, 15, -.45, c), (22, 86, 3, 13, -.2, (150, 50, 180)), (28, 87, 3, 18, .15, (190, 60, 190)), (66, 87, 2, 10, .1, (150, 50, 180))): crystal(*a)
    for _ in range(26):
        x, y = rnd.randrange(60, W - 3), rnd.randrange(22, 76); px[x, y] = mix(c, (255, 255, 255), rnd.random())

def scene_blue(px, d, c, rnd):              # an iceberg, most of it under water
    ramp(px, 0, 0, W, 46, [(8, 10, 46), (14, 42, 104), (36, 122, 176)]); stars(px, rnd, 46, 34, (190, 240, 255))
    for x in range(W):                      # northern lights
        for k, (b, col) in enumerate(((14, (80, 255, 214)), (21, (90, 190, 255)))):
            y0 = b + 5 * math.sin(x / 15 + k * 2) + 2 * math.sin(x / 6)
            for i in range(11):
                y = int(y0 - i)
                if 0 <= y < 46 and (x + i) % 3: px[x, y] = mix(px[x, y], col, .34 * (1 - i / 11))
    ramp(px, 0, 46, W, H, [(18, 104, 168), (10, 52, 118), (8, 20, 66)])
    ice = [(97, 46), (102, 35), (107, 36), (112, 22), (118, 13), (123, 20), (127, 18), (133, 31), (139, 33), (146, 46)]
    d.polygon(ice, fill=(196, 240, 255)); d.polygon([(118, 13), (123, 20), (121, 46), (146, 46), (139, 33), (133, 31), (127, 18), (123, 20)], fill=(112, 190, 232))
    d.polygon([(112, 22), (118, 13), (116, 30), (109, 46), (102, 46)], fill=(255, 255, 255)); d.line([(127, 18), (130, 34), (126, 46)], fill=(70, 148, 206))
    under = [(92, 47), (151, 47), (147, 60), (140, 72), (131, 84), (123, 93), (115, 86), (106, 74), (97, 63)]
    d.polygon(under, fill=(38, 140, 204)); d.polygon([(120, 47), (151, 47), (147, 60), (140, 72), (131, 84), (123, 93)], fill=(24, 100, 170))
    d.polygon([(97, 47), (114, 47), (108, 66), (100, 60)], fill=(84, 196, 238)); d.line([(120, 47), (124, 70), (123, 92)], fill=(16, 78, 146))
    for x in range(W):                      # the water line
        far = max(.0, min(1, (x - 58) / 34))
        px[x, 46] = mix((24, 110, 170), (206, 250, 255) if (x // 3) % 4 else (90, 200, 236), far)
        if (x // 5) % 3 == 0 and x > 70: px[x, 48] = (70, 180, 226)
    for _ in range(30):
        x, y = rnd.randrange(3, W - 8), rnd.randrange(52, 94); n = rnd.randrange(2, 6)
        if not (92 < x + n and x < 150): d.line([x, y, x + n, y], fill=mix(px[x, y], c, .4))
    for x, y in ((84, 80), (80, 84), (86, 87), (76, 78)): d.line([x, y, x + 3, y], fill=(150, 236, 255)); px[x + 4, y - 1] = px[x + 4, y + 1] = (150, 236, 255)

def scene_bitc(px, d, c, rnd):              # the sun over the dunes
    ramp(px, 0, 0, W, 74, [(24, 10, 52), (92, 26, 74), (206, 78, 56)]); stars(px, rnd, 26, 26, (255, 226, 190))
    halo(px, 116, 42, 25, 56, (255, 150, 60), .55)
    def sun(x, y):
        t = (y - 17) / 50
        if y > 40 and (y - 40) % 5 >= 4 - (y - 40) // 9: return None
        return mix((255, 240, 150), (255, 104, 74), t)
    disc(px, 116, 42, 25, sun)
    def pyramid(x, base, h, a, b):
        for i in range(h):
            y = base - i; half = int((h - i) * 1.15)
            for X in range(x - half, x + half + 1):
                if 0 <= X < W: px[X, y] = a if X < x - half * .1 else b
    pyramid(143, 68, 24, (196, 84, 54), (92, 32, 62)); pyramid(92, 69, 15, (170, 66, 56), (80, 28, 60))
    for x in range(W):
        h1 = int(66 + 3 * math.sin(x / 19 + 1)); h2 = int(76 + 5 * math.sin(x / 27 + 3)); h3 = int(88 + 4 * math.sin(x / 21))
        for y in range(h1, H): px[x, y] = (150, 62, 48) if (y - h1) % 5 or x % 3 else (176, 80, 54)
        for y in range(h2, H): px[x, y] = (96, 36, 52)
        for y in range(h3, H): px[x, y] = (52, 18, 50)
        px[x, h1] = (255, 178, 92); px[x, h2] = (222, 112, 62); px[x, h3] = (140, 58, 58)
    for x, y, h in ((76, 74, 14), (22, 82, 11)):  # cacti
        d.rectangle([x, y - h, x + 2, y], fill=(40, 22, 56)); d.rectangle([x - 4, y - h + 4, x - 3, y - h + 8], fill=(40, 22, 56)); d.line([x - 4, y - h + 8, x, y - h + 8], fill=(40, 22, 56))
        d.rectangle([x + 5, y - h + 2, x + 6, y - h + 6], fill=(40, 22, 56)); d.line([x + 2, y - h + 6, x + 6, y - h + 6], fill=(40, 22, 56)); d.line([x + 2, y - h, x + 2, y], fill=(222, 112, 62))

def scene_own(px, d, c, rnd):               # a planet of your own
    ramp(px, 0, 0, W, H, [(10, 8, 38), (30, 18, 84), (14, 8, 44)])
    for _ in range(620):                    # a nebula
        a = rnd.random(); x = int(a * W); y = int(72 - 46 * a + rnd.gauss(0, 11))
        if 0 <= y < H: px[x, y] = mix(px[x, y], rnd.choice([c, (255, 79, 168), (63, 224, 255)]), .3)
    stars(px, rnd, 80, H - 3, (214, 200, 255))
    halo(px, 118, 47, 22, 46, c, .5)
    def ring(front):
        for i in range(1500):
            a = i / 1500 * 2 * math.pi
            for k, col in ((37, (255, 214, 79)), (35, (255, 173, 61)), (33, (255, 79, 168)), (40, (214, 150, 255))):
                u, v = k * math.cos(a), k * .26 * math.sin(a)
                x, y = 118 + u * .955 - v * -.295, 47 - u * .295 + v * .955
                if (v > 0) == front and 0 <= x < W and 0 <= y < H: px[int(x), int(y)] = col
    ring(False)
    def globe(x, y):
        dx, dy = (x - 118) / 22, (y - 47) / 22; lit = -dx * .62 - dy * .55 + .35
        band = math.sin(dy * 9 + dx * 2 + math.sin(dx * 5) * .6)
        base = (176, 146, 255) if band > .35 else (139, 108, 255) if band > -.4 else (104, 74, 226)
        q = int(lit * 5) + (1 if (lit * 5 % 1) * 16 > BAYER[y % 4][x % 4] else 0)
        return mix(base, (255, 255, 255), .1 * max(0, q - 3)) if q >= 3 else mix(base, (18, 8, 56), (3 - q) * .26)
    disc(px, 118, 47, 22, globe); ring(True)
    disc(px, 80, 22, 5, lambda x, y: (240, 226, 255) if x + y < 101 else (140, 116, 210))

def picture(key):
    im = Image.new("RGB", (W, H)); px = im.load(); d = ImageDraw.Draw(im); c = C[key]
    globals()["scene_" + key](px, d, c, random.Random(4))
    for y in range(H):                      # quiet places for the words: the left side and the last lines
        for x in range(W):
            t = max(0, .62 * (1 - x / 96)) if 22 < y < 64 else max(0, .42 * (1 - x / 96))
            if y > 70: t = max(t, .5 * min(1, (y - 70) / 6))
            t = (int(t * 8) + (1 if (t * 8 % 1) * 16 > BAYER[y % 4][x % 4] else 0)) / 8
            px[x, y] = mix(px[x, y], INK, t)
    frame(d, c, mix(INK, c, .3))
    return im

if __name__ == "__main__":
    keys = ["uah", "cryp", "blue", "bitc"]
    sheet = Image.new("RGB", (W, H * len(keys)))
    for i, key in enumerate(keys):
        sheet.paste(picture(key), (0, H * i))
    sheet.save(sys.argv[1], optimize=True)
