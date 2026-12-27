"""
The three upper floors of the laboratory light up too: Дизайн, Аукціон and Ринок монет.
`python3 floors.py` reads assets/lab/night-4.png (the hand-drawn stages 0-4) and writes night-5.png,
night-6.png and night-7.png: one more lit floor on every stage, with its glow on the wall and in the water.
The window of a floor is 26 x 19 art pixels, three of them in a row; the wall between floors repeats every 31 px,
so the glow that the floor of the servers casts (night-3 minus night-2) is moved up and re-coloured for every floor.
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "../../../../assets/lab/")
H, W = 422, 195
GROUND, WATER = 228, 233
PITCH = 31                       # one floor of the building
BAYS = (33, 64, 95)              # the left pixel of the glass of every window
BW, BH = 26, 19                  # the glass of one window
SERVERS = 171                    # the top row of the glass of the floor of the servers
FLOORS = (140, 109, 78)          # Дизайн, Аукціон, Ринок монет


def rgb(c):
    c = c.lstrip("#")
    return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], float)


def mix(a, b, t):
    return rgb(a) * (1 - t) + rgb(b) * t


class Bay:
    """One window: 26 x 19 pixels of its own, drawn and then laid into the picture."""

    def __init__(self, wall, floor_c, light, dark):
        self.a = np.zeros((BH, BW, 3))
        self.wall, self.dark, self.light = rgb(wall), rgb(dark), rgb(light)
        for y in range(BH):
            self.a[y] = mix(wall, floor_c, min(1, max(0, (y - 2) / (BH - 3))))
        self.a[0] = rgb(wall) * .88
        self.a[BH - 1] = rgb(floor_c) * .72
        self.a[1, 2:BW - 2] = self.light                      # the lamp under the ceiling
        self.a[2, 2:BW - 2] = rgb(wall) * .55 + self.light * .45

    def rect(self, x, y, w, h, c, alpha=1.0):
        x0, y0, x1, y1 = max(0, x), max(0, y), min(BW, x + w), min(BH, y + h)
        if x1 > x0 and y1 > y0:
            self.a[y0:y1, x0:x1] = self.a[y0:y1, x0:x1] * (1 - alpha) + (rgb(c) if isinstance(c, str) else c) * alpha

    def px(self, x, y, c, alpha=1.0):
        self.rect(x, y, 1, 1, c, alpha)

    def finish(self):
        """The side walls are a little darker, and the frame of the window stands in the middle of the glass."""
        self.a[:, 0:2] *= .93
        self.a[:, BW - 2:] *= .93
        self.a[1:BH - 1, 12] = self.a[1:BH - 1, 12] * .66 + rgb("#2A4A96") * .34
        return np.clip(self.a, 0, 255)


# ---- Дизайн: easels, the press and the shelf of skins ----
def design(n):
    b = Bay("#7A52C8", "#5A36A4", "#E6C8FF", "#2E1A62")
    DARK, PINK, CYAN, GOLD = "#2E1A62", "#FF7AC8", "#68EAF8", "#FFD24A"
    if n == 0:                                   # a drawing board with a sheet, paint in tins
        b.rect(3, 9, 9, 2, DARK)                 # the board
        b.rect(4, 11, 2, 7, DARK); b.rect(9, 11, 2, 7, DARK)
        b.rect(4, 6, 7, 3, "#F2E6FF"); b.px(6, 7, PINK); b.px(8, 7, CYAN)
        b.rect(15, 13, 8, 5, DARK)               # the table with the tins
        for i, c in enumerate((PINK, CYAN, GOLD, "#8CF0B4")): b.px(16 + i * 2, 12, c)
    elif n == 1:                                 # the press: a body with an arm and a light of its own
        b.rect(4, 8, 7, 10, DARK); b.rect(6, 5, 3, 3, DARK)
        b.rect(5, 10, 5, 3, PINK, .85); b.px(7, 6, "#FFFFFF")
        b.rect(15, 10, 8, 8, DARK)               # the second machine, with a strip of lights
        for i in range(3): b.px(17 + i * 2, 12, CYAN)
        b.rect(16, 15, 6, 1, GOLD, .8)
    else:                                        # the sofa by the window and the shelf of skins
        b.rect(3, 11, 9, 7, DARK); b.rect(3, 9, 9, 2, "#9A6AE0")
        b.rect(15, 6, 8, 2, DARK); b.rect(15, 11, 8, 2, DARK)
        for i, c in enumerate((PINK, CYAN, GOLD, PINK, "#8CF0B4", CYAN)):
            b.px(16 + (i % 3) * 3, 5 + (i // 3) * 5, c); b.px(17 + (i % 3) * 3, 5 + (i // 3) * 5, c)
        b.rect(16, 15, 7, 3, DARK)
    return b.finish()


# ---- Аукціон: the rostrum, the lot and the rows of chairs ----
def auction(n):
    b = Bay("#C07A2E", "#8E5216", "#FFE3A8", "#3E2008")
    DARK, PINK, CYAN, WHITE = "#3E2008", "#FF7AC8", "#68EAF8", "#FFF4D8"
    if n == 0:                                   # rows of chairs, a lamp over them
        for row in range(3):
            y = 10 + row * 3
            for x in (3, 8, 13, 18):
                b.rect(x, y, 3, 2, DARK)
        b.rect(10, 4, 5, 1, WHITE); b.px(12, 5, WHITE)
    elif n == 1:                                 # the rostrum with the hammer, the lot shines above it
        b.rect(7, 11, 11, 7, DARK)
        b.rect(9, 7, 7, 4, PINK, .9); b.rect(10, 8, 5, 2, WHITE, .8)
        b.rect(4, 9, 2, 5, DARK); b.px(5, 8, GOLD_ := "#FFD24A")
        b.rect(19, 13, 4, 5, DARK)
    else:                                        # the board of the bids and the chairs in front of it
        b.rect(3, 5, 10, 7, DARK)
        for row in range(3):
            b.rect(4, 6 + row * 2, 5, 1, CYAN if row else "#FFD24A")
            b.rect(10, 6 + row * 2, 2, 1, PINK)
        for x in (3, 8, 13, 18):
            b.rect(x, 15, 3, 3, DARK)
        b.rect(16, 7, 7, 4, DARK); b.px(19, 8, WHITE)
    return b.finish()


# ---- Ринок монет: counters with coins, a chart and the lounge ----
def market(n):
    b = Bay("#4C56C8", "#2E3494", "#C8D8FF", "#1A1A5E")
    DARK, GOLD, CYAN, PINK = "#1A1A5E", "#FFD24A", "#68EAF8", "#FF7AC8"
    if n == 0:                                   # the counter, three towers of coins on it
        b.rect(2, 13, 21, 5, DARK)
        for i, c in enumerate((GOLD, CYAN, PINK)):
            for k in range(3 + i % 2):
                b.rect(4 + i * 7, 12 - k * 2, 4, 1, c)
        b.rect(2, 11, 21, 1, "#6A74E0")
    elif n == 1:                                 # the screen with the price going up, the desk under it
        b.rect(3, 4, 20, 8, DARK)
        for i, (x, y) in enumerate(((5, 10), (7, 9), (9, 9), (11, 7), (13, 8), (15, 6), (17, 5), (19, 5))):
            b.px(x, y, CYAN); b.px(x + 1, y, CYAN)
        b.rect(5, 5, 4, 1, GOLD)
        b.rect(2, 14, 21, 4, DARK); b.rect(6, 13, 3, 1, GOLD); b.rect(14, 13, 3, 1, PINK)
    else:                                        # the lounge of the market: a sofa, a table and the lamps
        b.rect(3, 12, 8, 6, DARK); b.rect(3, 10, 8, 2, "#6A74E0")
        b.rect(14, 12, 9, 2, "#6A74E0"); b.rect(15, 14, 7, 4, DARK)
        for i, c in enumerate((GOLD, CYAN, PINK)): b.rect(15 + i * 3, 10, 2, 2, c)
        b.px(7, 5, "#FFF4D8"); b.px(18, 5, "#FFF4D8")
        b.rect(6, 6, 3, 1, "#A8B4FF", .8); b.rect(17, 6, 3, 1, "#A8B4FF", .8)
    return b.finish()


ROOMS = {140: ("#E0A8FF", design), 109: ("#FFC87A", auction), 78: ("#A8C0FF", market)}


def halo():
    """The light that the floor of the servers throws on the wall, without its windows: a shape to move and re-colour."""
    a2 = np.asarray(Image.open(ART + "night-2.png").convert("RGB")).astype(float)
    a3 = np.asarray(Image.open(ART + "night-3.png").convert("RGB")).astype(float)
    d = np.clip(a3 - a2, 0, None)[:GROUND]
    for x in BAYS:
        d[SERVERS - 1:SERVERS + BH + 1, x - 1:x + BW + 1] = 0
    return d.max(2)


def wave():
    """How far every row of the water is moved aside, read from the picture itself (the same way as kit.py)."""
    mid = np.asarray(Image.open(ART + "night-4.png").convert("RGB")).astype(float)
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


def lit(base, top, tint, room):
    """One more floor alight: the windows, the glow on the wall around them and the answer of the water."""
    out = base.copy()
    shape = np.roll(HALO, top - SERVERS, axis=0)
    shape[GROUND - (SERVERS - top):] = 0
    out[:GROUND] = np.clip(out[:GROUND] + shape[..., None] * rgb(tint) / 255 * .78, 0, 255)
    for i, x in enumerate(BAYS):
        out[top:top + BH, x:x + BW] = room(i)
    added = np.clip(out[:GROUND] - base[:GROUND], 0, None)
    for r in range(WATER, H):
        src = 460 - r
        if 0 <= src < GROUND:
            k = (.58 * (1 - (r - WATER) / (H - WATER)) ** 1.15 + .05) * .85
            out[r] = np.clip(out[r] + np.roll(added[src], int(SHIFT[r - WATER]), axis=0) * k, 0, 255)
    return out


HALO, SHIFT = halo(), wave()

if __name__ == "__main__":
    picture = np.asarray(Image.open(ART + "night-4.png").convert("RGB")).astype(float)
    for n, top in enumerate(FLOORS, 5):
        tint, room = ROOMS[top]
        picture = lit(picture, top, tint, room)
        Image.fromarray(picture.round().astype(np.uint8)).save(ART + f"night-{n}.png", optimize=True)
        print("night-%d.png: the floor at %d is alight" % (n, top))
