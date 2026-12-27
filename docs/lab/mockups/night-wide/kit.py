"""Pixel kit for the wide night scene of the laboratory: 1195 x 422 art pixels, the old 195 px picture is the middle (x 500-694)."""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "../../../../assets/lab/")
W, H, CX = 1195, 422, 500
STAGES = 8  # night-0 ... night-7: the dark building, the ground, and then every floor as it lights up
GROUND = 228  # the bright line of the embankment; the water starts at 233
WATER = 233

mid = np.asarray(Image.open(ART + "night-4.png").convert("RGB")).astype(float)  # the hand-drawn picture: the sky and the water are read from its edges
neon = np.asarray(Image.open(ART + "night-neon.png").convert("RGB")).astype(float)
centre = 255 - (255 - mid) * (255 - neon) / 255


def smooth(a, n):
    k = np.ones(n) / n
    pad = np.pad(a, ((n // 2, n // 2), (0, 0)), mode="edge")
    return np.stack([np.convolve(pad[:, c], k, "valid")[:len(a)] for c in range(3)], 1)


def sky_rows():
    rows = np.median(mid[:, 0:22], 1)
    known = rows[:134]
    fit = [np.polyfit(np.arange(40, 134), known[40:134, c], 1) for c in range(3)]
    out = np.zeros((GROUND, 3))
    out[:134] = known
    for y in range(134, GROUND):
        out[y] = [f[0] * y + f[1] for f in fit]
    return smooth(out, 9)


def water_rows():
    rows = np.median(np.concatenate([mid[WATER:, 0:20], mid[WATER:, 175:195]], 1), 1)
    return smooth(rows, 15)


SKY, SEA = sky_rows(), water_rows()
_r = np.random.default_rng(5)
WAVE = np.array([round(2.1 * np.sin(i / 4.1) + 1.1 * np.sin(i / 1.9 + 1) + _r.uniform(-.7, .7)) for i in range(H - WATER)])
FADE = np.array([.58 * (1 - i / (H - WATER)) ** 1.15 + .05 for i in range(H - WATER)])


def rgb(c):
    if isinstance(c, str):
        c = c.lstrip("#")
        return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], float)
    return np.array(c, float)


def mix(a, b, t):
    return rgb(a) * (1 - t) + rgb(b) * t


FONT = {
    "A": "01110 10001 10001 11111 10001 10001 10001", "B": "11110 10001 10001 11110 10001 10001 11110", "C": "01111 10000 10000 10000 10000 10000 01111",
    "E": "11111 10000 10000 11110 10000 10000 11111", "I": "111 010 010 010 010 010 111", "L": "10000 10000 10000 10000 10000 10000 11111",
    "P": "11110 10001 10001 11110 10000 10000 10000", "R": "11110 10001 10001 11110 10100 10010 10001", "T": "11111 00100 00100 00100 00100 00100 00100",
    "U": "10001 10001 10001 10001 10001 10001 01110", "Y": "10001 10001 01010 00100 00100 00100 00100", "S": "01111 10000 10000 01110 00001 00001 11110",
    "O": "01110 10001 10001 10001 10001 10001 01110", "N": "10001 11001 10101 10011 10001 10001 10001", "D": "11110 10001 10001 10001 10001 10001 11110",
    "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110", "7": "11111 00001 00010 00100 01000 01000 01000",
    "₿": "00100 11110 10001 11110 10001 11110 00100", "-": "000 000 000 111 000 000 000", "+": "00000 00100 00100 11111 00100 00100 00000",
}


class Scene:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.a = np.zeros((GROUND, W, 3))
        self.a[:] = SKY[:, None]
        self.glows = np.zeros((GROUND, W, 3))
        self.windows, self.bright = [], []

    # ---- basics ----
    def rect(self, x, y, w, h, c, alpha=1.0):
        x0, y0, x1, y1 = max(0, int(x)), max(0, int(y)), min(W, int(x + w)), min(GROUND, int(y + h))
        if x1 > x0 and y1 > y0:
            self.a[y0:y1, x0:x1] = self.a[y0:y1, x0:x1] * (1 - alpha) + rgb(c) * alpha

    def px(self, x, y, c, alpha=1.0):
        self.rect(x, y, 1, 1, c, alpha)

    def shade(self, x, y, w, h, top, bottom, alpha=1.0):
        for i in range(int(h)):
            self.rect(x, y + i, w, 1, mix(top, bottom, i / max(1, h - 1)), alpha)

    def line(self, x0, y0, x1, y1, c, alpha=1.0, width=1):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) or 1
        for i in range(n + 1):
            self.rect(round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n), width, width, c, alpha)

    def glow(self, x, y, radius, c, power=.5, ry=None):
        """Light in the air: it is added at the end, over everything."""
        ry = ry or radius
        yy, xx = np.mgrid[0:GROUND, 0:W]
        d = ((xx - x) / radius) ** 2 + ((yy - y) / ry) ** 2
        self.glows += np.exp(-d * 2.2)[..., None] * rgb(c) * power

    def bake(self):
        """Puts the light collected so far on the picture, so that the next things stand in front of it."""
        self.a = 255 - (255 - self.a) * (255 - np.clip(self.glows, 0, 255)) / 255
        self.glows[:] = 0

    def text(self, x, y, s, c, step=None, vertical=False, scale=1):
        cx, cy = x, y
        for ch in s:
            rows = FONT[ch].split()
            wide = len(rows[0])
            for j, row in enumerate(rows):
                for i, bit in enumerate(row):
                    if bit == "1":
                        self.rect(cx + (i + ((5 - wide) // 2 if vertical else 0)) * scale, cy + j * scale, scale, scale, c)
            if vertical: cy += (step or 9) * scale
            else: cx += (wide + 1) * scale

    # ---- things of the night ----
    def stars(self, n, below=150, tint=("#F4F1FF", "#BFEFFF", "#FFC9E6", "#CFE9D8", "#D9CBFF")):
        for _ in range(n):
            x, y = self.r.integers(0, W), int(self.r.beta(1, 1.7) * below)
            if CX - 1 <= x <= CX + 195 and y < 128: continue  # the old stars are there
            c, a = tint[self.r.integers(len(tint))], self.r.choice([.35, .55, .75, 1], p=[.35, .3, .22, .13])
            if a > .7:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): self.px(x + dx, y + dy, c, .1)
            self.px(x, y, c, a)
            if a > .5: self.bright.append((int(x), int(y)))

    def tower(self, x, top, w, body=("#1E1650", "#18123F"), edge="#4A4080", windows=.26, step=(5, 5), light=None, dim=.62, side=True, size=2, base=GROUND):
        """A flat house: a light line on the roof, a lighter left edge and small windows, like those in the old picture."""
        self.shade(x, top, w, base - top, *body)
        self.rect(x, top, w, 1, edge)
        if side:
            self.rect(x, top + 1, 1, base - top - 1, edge, .35)
            self.rect(x + w - max(2, w // 7), top + 1, max(2, w // 7), base - top - 1, "#0A0722", .28)
        light = light or ["#FBBF24", "#3FE0C8", "#FF4FA8", "#8B6CFF", "#3FE0C8", "#FBBF24"]
        for yy in range(top + 5, base - 4, step[1]):
            for xx in range(x + 3, x + w - 3, step[0]):
                if self.r.random() < windows:
                    self.rect(xx, yy, size, 2, light[self.r.integers(len(light))], dim * self.r.uniform(.55, 1))
                    if size == 2 and 0 <= xx < W - 2: self.windows.append((xx, yy, self.a[yy, xx].copy()))

    def tube(self, x, y, w, h, c, halo=9, power=.35):
        """A neon tube: a white-hot middle with its colour around it."""
        self.rect(x, y, w, h, c)
        self.glow(x + w / 2, y + h / 2, max(halo, w * .7), c, power, max(halo, h * .7))

    def lamp(self, x):
        self.rect(x, 177, 2, GROUND - 177, "#2C3BA0")
        self.rect(x - 4, 174, 10, 2, "#3B5FD8")
        self.rect(x - 3, 176, 8, 2, "#67E8F9")
        self.glow(x + 1, 178, 12, "#3FA0FF", .3)

    def seen(self, n=90):
        """The windows nothing stands in front of, picked for the animation."""
        ok = [(int(x), int(y)) for x, y, c in self.windows if np.abs(self.a[y:y + 2, x:x + 2] - c).max() < 26]
        self.r.shuffle(ok)
        return sorted(ok[:n])

    def twinkles(self, n=70):
        ok = [(x, y) for x, y in self.bright if self.a[y, x].min() > 105]
        self.r.shuffle(ok)
        return ok[:n]

    # ---- the end: embankment, water, the old picture in the middle ----
    def finish(self, walk=True, tint=None):
        self.bake()
        top = np.clip(self.a, 0, 255)
        out = np.zeros((H, W, 3))
        out[:GROUND] = top
        for i, c in enumerate(np.median(mid[GROUND:WATER, 0:16], 1)):
            out[GROUND + i] = c
        for x in range(W):  # joints of the slabs, every 14 px as in the middle
            if (x - CX) % 14 == 0: out[GROUND + 1:WATER, x] *= .72
        near = top[GROUND - 26:GROUND].mean(0)  # light of the houses on the slabs
        near = np.stack([np.convolve(np.pad(near[:, c], 14, mode="edge"), np.ones(29) / 29, "valid") for c in range(3)], 1)
        out[GROUND:WATER] += np.clip(near - near.min(0), 0, 90)[None] * .55
        for i in range(H - WATER):
            src = 227 - i
            row = np.roll(top[src], -WAVE[i], 0)
            base = SKY[min(src, 150)]
            out[WATER + i] = SEA[i] + FADE[i] * (row - base) * np.array([.9, .92, 1])
        for _ in range(60):  # quiet glints
            y, x, n = int(WATER + self.r.beta(1, 2.2) * 150), self.r.integers(0, W), self.r.integers(8, 20)
            out[y, x:x + n] += np.array([26, 24, 44]) * (1 - (y - WATER) / 190)
        for y, x in ((258, CX - 38), (258, CX - 118), (258, CX + 214), (258, CX + 296), (258, CX - 210), (258, CX + 402), (258, CX - 330)):
            out[y, x:x + 18] += np.array([40, 38, 66])
        return np.clip(out, 0, 255)

    def quarter(self):
        """The dark houses right behind the laboratory, as in the old picture, now with their outer walls."""
        body = dict(body=("#201A50", "#1B1344"), edge="#4A4080", windows=.2, dim=.5, side=False)
        for x, top, w in ((12, 137, 12), (-14, 163, 26), (14, 172, 14), (-10, 182, 20), (150, 167, 20), (181, 148, 26), (163, 172, 14), (176, 186, 32), (150, 198, 12)):
            self.tower(CX + x, top, w, **body)
        self.lamp(CX + 10); self.lamp(CX + 182)


def old_wave():
    out = []
    for r in range(WATER, H):
        best = (1e9, 0)
        for d in range(-3, 4):
            xs = np.arange(20, 160)
            X, Y = mid[460 - r, xs + d].reshape(-1), mid[r, xs].reshape(-1)
            A = np.stack([X, np.ones_like(X)], 1)
            c = np.linalg.lstsq(A, Y, rcond=None)[0]
            best = min(best, (((A @ c - Y) ** 2).mean(), -d))
        out.append(best[1])
    return np.array(out)


SHIFT = old_wave()


def cutout(name):
    """The laboratory, its sign, the moon and the reflection without the sky and the neighbours: RGBA, 195 x 422."""
    pic = np.asarray(Image.open(ART + name + ".png").convert("RGB")).astype(float)
    yy, xx = np.mgrid[0:H, 0:195]
    solid = np.zeros((H, 195), bool)
    for x0, y0, x1, y1 in ((30, 42, 150, 58), (44, 58, 46, 68), (136, 58, 138, 68), (23, 68, 157, 74), (26, 74, 154, GROUND)): solid[y0:y1, x0:x1] = True
    base = np.concatenate([SKY, np.zeros((H - GROUND, 3))])[:, None]
    diff = np.clip(pic - base - 4, 0, None)
    light = (diff / (255 - base)).max(2) * np.clip((140 - yy) / 30, 0, 1)  # moon, stars and glow are only added light
    alpha = np.where(solid, 1., light)
    colour = np.where(solid[..., None], pic, np.clip(base + diff / np.maximum((diff / (255 - base)).max(2), 1e-6)[..., None], 0, 255))
    edge = np.clip(np.minimum(xx + 1, 195 - xx) / 18, 0, 1)
    alpha[GROUND:WATER] = edge[GROUND:WATER]; colour[GROUND:] = pic[GROUND:]
    sea = SEA[:, None]
    diff = np.clip(pic[WATER:] - sea - 3, 0, None)
    light = (diff / (255 - sea)).max(2)
    x = xx[WATER:] - SHIFT[:, None]
    deep = np.arange(H - WATER)[:, None]
    body = np.clip(np.minimum(x - 25, 154 - x), 0, 1) * (deep < 152)
    side = np.clip(np.minimum(xx[WATER:], 194 - xx[WATER:]) / 10, 0, 1) * np.where((xx[WATER:] < 20) | (xx[WATER:] > 170), 0, 1)
    alpha[WATER:] = np.maximum(body, light * side)
    thin = np.clip(sea + diff / np.maximum(light, 1e-6)[..., None], 0, 255)
    colour[WATER:] = np.where((body > 0)[..., None], pic[WATER:], thin)
    return np.dstack([colour, alpha * 255])


def stage(n):
    """What floor `n` adds when it lights up, to lie over the stages before it as in the game: only the pixels that change."""
    if not n: return cutout("night-0")
    before, now = cutout(f"night-{n - 1}"), cutout(f"night-{n}")
    pics = [np.asarray(Image.open(ART + f"night-{i}.png").convert("RGB")).astype(float) for i in (n - 1, n)]
    out = now.copy()
    glow = np.clip(pics[1] - pics[0] - 2, 0, None)  # in the sky and at the sides: only the new light
    air = now[..., 3] < 254
    air[GROUND:WATER] = False
    a = (glow / (255 - pics[0])).max(2)
    a[now[..., 3] == 0] = 0
    out[air, :3] = np.clip(pics[0] + glow / np.maximum(a, 1e-6)[..., None], 0, 255)[air]
    out[air, 3] = a[air] * 255
    same = np.abs(pics[1] - pics[0]).max(2) < 1
    out[same | (out[..., 3] < 1)] = 0
    return out


def compose(bg):
    """Still picture for a look: the wide background, the laboratory with all its lights, the neon of the roof."""
    a, c = bg.copy(), cutout(f"night-{STAGES - 1}")
    al = c[..., 3:] / 255
    m = a[:, CX:CX + 195] * (1 - al) + c[..., :3] * al
    a[:, CX:CX + 195] = 255 - (255 - m) * (255 - neon) / 255
    return a


def save(a, path):
    Image.fromarray(a.round().astype(np.uint8)).save(path, optimize=True)
