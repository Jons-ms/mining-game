"""Draws the cat of the laboratory: assets/lab/cat.png. Cells of 32 x 26 native pixels, 4 steps in a row, one row for every pose (ROWS).

The cat looks to the left; the page (lab-cat.js) turns it round, moves it and puts it on the floor, into the lift or on the sofa.
A pose is drawn as plain shapes without an edge, the dark edge is put around it at the end, so every step has the same clean outline.
Run from anywhere: python3 docs/lab/mockups/cat/cat.py [file] (needs Pillow).
"""
import math, os, sys
from PIL import Image
W, H, STEPS = 32, 26, 4
GROUND = 24                                                            # the lowest row of the paws
INK = {'o': '#1A0F3C', 'G': '#F79B3E', 'g': '#CF6A22', 'l': '#FFC06C', 'w': '#FFF1DC', 's': '#EBC9A8', 'p': '#FF86B4', 'e': '#23123F', 'E': '#8DF7C0',
       'n': '#E8587E', 'c': '#3FE0FF', 't': '#FFE07A', 'P': '#C94F9B', 'Q': '#F07FC0', 'q': '#8E3275', 'z': '#CFE4FF', 'x': '#FFFFFF', 'h': '#FF5E9C', 'H': '#FFC2DA'}


class Pose:
    def __init__(self):
        self.d = {}

    def p(self, x, y, c):
        self.d[round(x), round(y)] = c

    def r(self, x, y, w, h, c):
        for j in range(h):
            for i in range(w):
                self.p(x + i, y + j, c)

    def grid(self, x, y, rows):
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                if c != '.':
                    self.p(x + i, y + j, c)

    def oval(self, cx, cy, rx, ry, c='G'):
        for y in range(H):
            for x in range(W):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                    self.p(x, y, c)

    def way(self, points, c='G', tip='w'):
        """A tail 2 pixels thick along the points; its end is light."""
        steps = []
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            n = max(abs(bx - ax), abs(by - ay), 1) * 2
            steps += [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(int(n))]
        steps.append(points[-1])
        for i, (x, y) in enumerate(steps):
            ink = tip if i > len(steps) - 5 else 'g' if (i // 4) % 3 == 2 else c
            self.p(x, y, ink); self.p(x + 1, y, ink)

    def edged(self):
        out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        put = lambda x, y, c: 0 <= x < W and 0 <= y < H and out.putpixel((x, y), tuple(int(INK[c][i:i + 2], 16) for i in (1, 3, 5)) + (255,))
        self.d = {(x, y): c for (x, y), c in self.d.items() if y <= GROUND}
        for x, y in self.d:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if (x + dx, y + dy) not in self.d:
                    put(x + dx, y + dy, 'o')
        for (x, y), c in self.d.items():
            put(x, y, c)
        return out


EYES = {'open': ('GxeGGGxeG', 'GeeGGGeeG'), 'shut': ('GGGGGGGGG', 'eeeGGGeee'), 'glad': ('GeGGGGGeG', 'eGeGGGeGe'), 'asleep': ('eGeGGGeGe', 'GeGGGGGeG')}


def head(g, x, y, eyes='open', ear=0, tongue=False):
    """The face looks at the player. (x, y): its left upper corner without the ears, 11 x 7."""
    high, low = EYES[eyes]
    g.grid(x, y - 2, ('G.........G' if not ear else '..........G', 'GpG.....GpG' if not ear else 'GGG.....GpG'))
    g.grid(x, y, ('GGGGgGgGGGG', 'GGGGgGgGGGG', 'GGGGGGGGGGG', f'G{high}G', f'G{low}G', 'gGGwwnwwGGg', '.GwwwewwwG.'))
    if tongue:
        g.r(x + 5, y + 6, 1, 2, 'p')


def collar(g, x, y, w=7):
    g.r(x, y, w, 1, 'c'); g.p(x + w // 2, y + 1, 't')


def back_of_head(g, x, y, ear=0):
    g.grid(x, y - 2, ('G.........G' if not ear else 'G..........', 'GGG.....GGG'))
    g.grid(x, y, ('GGGgGgGgGGG', 'GGGgGgGgGGG', 'GGGGgGgGGGG', 'GGGGGGGGGGG', 'GGGGGGGGGGG', '.GGGGGGGGG.'))


def walk(f):
    g, up = Pose(), (0, 1, 0, 1)[f]
    y = 11 + up
    g.way([(23, y + 2), (26, y), (27, y - 4), (26 + (f in (1, 2)), y - 8)])
    for x, lift, c in ((11, (0, 1, 2, 1)[f], 'g'), (20, (2, 1, 0, 1)[f], 'g')):    # the far legs
        shift = (-2, 0, 2, 0)[f]
        g.r(x + shift, 18, 2, GROUND - 18 + 1 - (lift == 1), c)
    g.oval(16.5, y + 4.5, 7.6, 4.2); g.r(11, y + 1, 11, 4, 'G')
    for x in (14, 17, 20):
        g.r(x, y, 1, 4, 'g')
    g.r(12, y + 7, 9, 1, 'w')
    for x in (10, 21):                                                 # the near legs
        shift = (2, 0, -2, 0)[f]
        g.r(x + shift, y + 6, 2, GROUND - y - 6 + 1 - (f == 3), 'G'); g.r(x + shift, GROUND - (f == 3), 2, 1, 'w')
    head(g, 2, y - 3)
    collar(g, 5, y + 4, 6)
    return g


def sit(f, eyes=None, ear=0):
    g = Pose()
    g.way([(18, 23), (22, 23), (24, 21), (24 + (f in (1, 2)), 18 - (f == 2))])
    g.oval(13.5, 20, 6.4, 5.2); g.oval(13.5, 16.5, 4.6, 4)
    g.r(9, 21, 1, 2, 'g'); g.r(18, 20, 1, 3, 'g')
    g.oval(13.5, 18, 2.6, 3.4, 'w')
    g.r(11, 20, 2, 5, 'G'); g.r(15, 20, 2, 5, 'G'); g.r(13, 21, 2, 4, 's'); g.r(10, GROUND, 3, 1, 'w'); g.r(15, GROUND, 3, 1, 'w')
    head(g, 8, 8, eyes or ('open', 'open', 'open', 'shut')[f], ear)
    collar(g, 10, 15, 8)
    return g


def wash(f):
    """Licks its paw."""
    g = Pose()
    g.way([(18, 23), (22, 23), (24, 21), (24, 18)])
    g.oval(13.5, 20, 6.4, 5.2); g.oval(13.5, 16.5, 4.6, 4); g.oval(13.5, 19, 2.6, 3.4, 'w')
    g.r(18, 20, 1, 3, 'g'); g.r(15, 20, 2, 5, 'G'); g.r(15, GROUND, 3, 1, 'w'); g.r(10, GROUND, 3, 1, 'w')
    dy = (0, 1, 0, 1)[f]
    head(g, 8, 8 + dy, 'glad' if f % 2 else 'shut', 0, f % 2 == 1)
    collar(g, 11, 15 + dy, 7)
    g.r(9, 15, 2, 4, 'G'); g.r(9, 13 + (f % 2), 3, 2, 'w')
    return g


def curl(g, x, base, f):
    """Asleep, rolled up: the back goes up and down with the breath."""
    b = (0, 0, 1, 1)[f]
    for j, (left, wide) in enumerate(((7, 11), (5, 15), (4, 17), (3, 19), (3, 19), (3, 19), (3, 19), (3, 19), (4, 17))):
        g.r(x + left, base - 8 - b + j, wide, 1, 'G')
    if b:
        g.r(x + 4, base, 17, 1, 'G')
    for i, low in ((11, 4), (14, 5), (17, 4)):
        g.r(x + i, base - 8 - b, 1, low, 'g')
    for i in range(14):                                                # the tail lies around it
        c = 'w' if i > 10 else 'g' if i % 5 == 4 else 'G'
        g.p(x + 21 - i, base, c); g.p(x + 21 - i, base - 1, c); g.p(x + 21 - i, base - 2, 'g' if i <= 10 else 'G')
    g.r(x - 1, base - 6, 11, 7, 'g'); g.r(x, base - 7, 9, 1, 'g')      # the edge between the head and the body
    g.r(x - 1, base - 7, 1, 7, 'G')
    head(g, x - 2, base - 6, 'asleep')


def sleep(f):
    g = Pose(); curl(g, 5, GROUND, f)
    return g


def glad(f):
    """It is being stroked: the eyes are closed, the head goes into the hand."""
    g = Pose(); up = (0, 1, 1, 0)[f]
    g.way([(18, 23), (22, 23), (24, 20), (25, 15), (24 + (f % 2), 11)])
    g.oval(13.5, 20, 6.4, 5.2); g.oval(13.5, 16.5, 4.6, 4); g.oval(13.5, 18, 2.6, 3.4, 'w')
    g.r(9, 21, 1, 2, 'g'); g.r(18, 20, 1, 3, 'g'); g.r(11, 20, 2, 5, 'G'); g.r(15, 20, 2, 5, 'G'); g.r(13, 21, 2, 4, 's'); g.r(10, GROUND, 3, 1, 'w'); g.r(15, GROUND, 3, 1, 'w')
    head(g, 8, 8 - up, 'glad')
    for x in (9, 17):
        g.p(x, 13 - up, 'p')
    collar(g, 10, 15 - up, 8)
    return g


def pillow(g, y):
    """Its own place on the back of the sofa: a small cushion."""
    g.r(4, y, 23, 5, 'P'); g.r(3, y + 1, 25, 3, 'P'); g.r(5, y, 21, 1, 'Q'); g.r(4, y + 1, 2, 1, 'Q'); g.r(3, y + 3, 25, 1, 'q'); g.r(4, y + 4, 23, 1, 'q')
    for x in (10, 15, 20):
        g.p(x, y + 2, 'q')


def cushion(f):
    g = Pose(); pillow(g, 19)
    return g


def watch(f):
    """On the sofa, with its back to the player: looks at the city. The tail hangs down over the back of the sofa."""
    g = Pose(); pillow(g, 19)
    g.r(8, 17, 14, 3, 'G')
    g.oval(14.5, 13, 6.2, 5.6); g.r(9, 14, 12, 4, 'G')
    for y, w in ((10, 3), (12, 5), (14, 5)):
        g.r(15 - w // 2 - 1, y, w, 1, 'g')
    back_of_head(g, 9, 3, f == 3)
    g.r(11, 9, 8, 1, 'c')
    s = (0, 1, 2, 1)[f]
    g.way([(17, 16), (20, 17), (21 + s * .5, 20), (21 + s, 22), (22 + s * 2, 24)])
    return g


def nap(f):
    g = Pose(); pillow(g, 19); curl(g, 5, 19, f)
    return g


def signs(f):
    """What flies over it: a heart, a smaller one, the sign of sleep, a paw."""
    g = Pose()
    if f == 0:
        g.grid(11, 8, ('.hh.hh.', 'hHhhhhh', 'hhhhhhh', '.hhhhh.', '..hhh..', '...h...'))
    elif f == 1:
        g.grid(12, 9, ('hh.hh', 'hHhhh', '.hhh.', '..h..'))
    elif f == 2:
        g.grid(13, 9, ('zzzz', '..z.', '.z..', 'zzzz'))
    else:
        g.grid(11, 8, ('..GG.GG..', '..GG.GG..', 'GG.....GG', 'GG.GGG.GG', '..GGGGG..', '.GGGGGGG.', '.GGG.GGG.'))
    return g


def held(f):
    """Lifted by the scruff: long and soft, the paws and the tail hang down and swing."""
    g = Pose(); s = (-1, 0, 1, 0)[f]
    g.way([(15, 18), (18 + s, 20), (20 + s * 2, 22)] if f != 1 else [(15, 18), (19, 20), (21, 21)])
    for x, low in ((10, 23), (16, 24)):                                # the hind legs
        g.r(x + (s if low == 23 else 0), 18, 3, low - 18, 'G'); g.r(x + (s if low == 23 else 0), low - 1, 3, 1, 'w')
    g.r(10, 9, 9, 10, 'G'); g.oval(14.4, 17, 5, 3.6)
    g.r(12, 11, 5, 8, 'w'); g.r(13, 18, 3, 2, 'w')
    for y in (12, 15):
        g.r(10, y, 1, 1, 'g'); g.r(18, y, 1, 1, 'g')
    for x in (8, 18):                                                  # the front legs
        g.r(x, 11, 2, 5 + (x == 8 and f == 2) + (x == 18 and f == 0), 'G'); g.r(x, 15 + (x == 8 and f == 2) + (x == 18 and f == 0), 2, 1, 'w')
    head(g, 9, 3, 'shut' if f == 3 else 'open')
    collar(g, 11, 10, 7)
    return g


ROWS = (walk, sit, wash, sleep, glad, watch, nap, cushion, signs, held)

if __name__ == '__main__':
    sheet = Image.new('RGBA', (W * STEPS, H * len(ROWS)), (0, 0, 0, 0))
    for r, pose in enumerate(ROWS):
        for f in range(STEPS):
            sheet.paste(pose(f).edged(), (f * W, r * H))
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..', 'assets', 'lab', 'cat.png')
    sheet.save(out, optimize=True)
