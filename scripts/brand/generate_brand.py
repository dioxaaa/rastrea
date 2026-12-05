#!/usr/bin/env python3
"""Generate RASTREA brand assets (robot mark SVGs + PWA/touch PNG icons).

The robot geometry is defined once below and emitted both as SVG and as
rasterized PNGs, so every icon size matches the in-app mark exactly.
Pure standard library (no Pillow/cairo needed).

Usage: python3 scripts/brand/generate_brand.py   (run from the repo root)
"""
import math
import os
import re
import struct
import zlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUBLIC = os.path.join(ROOT, "public")

# Brand palette (sampled from the hand-drawn RASTREA logo)
INK = "#2B271D"       # outline ink
OLIVE = "#848043"     # helmet / body
OLIVE_DK = "#6E6B37"  # jaw / arms / visor frame
MOSS = "#7F8B4B"      # ear fins
RUST = "#9C6233"      # weathered patches
BRASS = "#C2A24C"     # chest plate / ear discs
GLASS = "#A9C9BD"     # visor glass
GLARE = "#E4EFE9"
PAPER = "#F3EEDF"     # warm off-white badge
SW = 3.2              # outline stroke width (in 128-unit space)


# ---------------------------------------------------------------------------
# Geometry helpers (all output: SVG path strings with M/L/C/Z only)
# ---------------------------------------------------------------------------
def rect(x, y, w, h, r=0):
    if r <= 0:
        return f"M{x} {y}L{x+w} {y}L{x+w} {y+h}L{x} {y+h}Z"
    k = r * 0.5523
    return (
        f"M{x+r} {y}L{x+w-r} {y}C{x+w-r+k} {y} {x+w} {y+r-k} {x+w} {y+r}"
        f"L{x+w} {y+h-r}C{x+w} {y+h-r+k} {x+w-r+k} {y+h} {x+w-r} {y+h}"
        f"L{x+r} {y+h}C{x+r-k} {y+h} {x} {y+h-r+k} {x} {y+h-r}"
        f"L{x} {y+r}C{x} {y+r-k} {x+r-k} {y} {x+r} {y}Z"
    )


def ellipse(cx, cy, rx, ry=None):
    ry = rx if ry is None else ry
    kx, ky = rx * 0.5523, ry * 0.5523
    return (
        f"M{cx+rx} {cy}C{cx+rx} {cy+ky} {cx+kx} {cy+ry} {cx} {cy+ry}"
        f"C{cx-kx} {cy+ry} {cx-rx} {cy+ky} {cx-rx} {cy}"
        f"C{cx-rx} {cy-ky} {cx-kx} {cy-ry} {cx} {cy-ry}"
        f"C{cx+kx} {cy-ry} {cx+rx} {cy-ky} {cx+rx} {cy}Z"
    )


# Each shape: (path, fill or None, stroke width or 0)
ROBOT = [
    # ear fins
    ("M36 42C24 34 15 24 11 10C24 15 34 25 41 37Z", MOSS, SW),
    ("M92 42C104 34 113 24 117 10C104 15 94 25 87 37Z", MOSS, SW),
    # arms
    (rect(22, 90, 15, 28, 6), OLIVE_DK, SW),
    (rect(91, 90, 15, 28, 6), OLIVE_DK, SW),
    # body
    (rect(35, 86, 58, 40, 9), OLIVE, SW),
    ("M78 90L90 90L90 112L80 108Z", RUST, 0),
    (rect(54, 93, 20, 25, 3), BRASS, SW),
    (ellipse(64, 102, 4.2), INK, 0),
    ("M61.6 103.5L59.8 112.5L68.2 112.5L66.4 103.5Z", INK, 0),
    (ellipse(40.5, 92, 1.5), INK, 0),
    (ellipse(87.5, 92, 1.5), INK, 0),
    (ellipse(40.5, 120, 1.5), INK, 0),
    (ellipse(87.5, 120, 1.5), INK, 0),
    # neck + jaw
    (rect(52, 80, 24, 8, 2), OLIVE_DK, SW),
    ("M33 70L95 70L90 83L38 83Z", OLIVE_DK, SW),
    # helmet dome
    ("M25 63C25 36 43 19 64 19C85 19 103 36 103 63Z", OLIVE, SW),
    ("M41 33C49 26 58 23 67 23L65 41L45 44Z", RUST, 0),
    ("M86 30C93 36 97 43 99 52L88 50Z", RUST, 0),
    ("M64 20L64 47", None, 2.2),
    (ellipse(57, 28, 1.4), INK, 0),
    (ellipse(71, 28, 1.4), INK, 0),
    (ellipse(57, 40, 1.4), INK, 0),
    (ellipse(71, 40, 1.4), INK, 0),
    # ear discs
    (ellipse(25, 61, 8), BRASS, SW),
    (ellipse(103, 61, 8), BRASS, SW),
    (ellipse(25, 61, 2.6), INK, 0),
    (ellipse(103, 61, 2.6), INK, 0),
    # goggles
    (rect(27, 47, 74, 26, 11), OLIVE_DK, SW),
    (rect(34, 52, 60, 16, 7), GLASS, 2.4),
    ("M39 55L50 55L46 58L38 58Z", GLARE, 0),
    (ellipse(52, 60.5, 3.4, 4.8), INK, 0),
    (ellipse(76, 60.5, 3.4, 4.8), INK, 0),
]

# Sketched "authorization graph" sketch behind the robot on app icons
GRAPH_LINES = "M14 116L40 104M88 104L114 116M40 104L64 122L88 104"


def svg_shapes(shapes):
    out = []
    for d, fill, sw in shapes:
        attrs = [f'd="{d}"', f'fill="{fill or "none"}"']
        if sw:
            attrs += [f'stroke="{INK}"', f'stroke-width="{sw}"',
                      'stroke-linejoin="round"', 'stroke-linecap="round"']
        out.append(f"    <path {' '.join(attrs)} />")
    return "\n".join(out)


def write_svgs():
    mark = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="RASTREA">\n'
        "  <g>\n" + svg_shapes(ROBOT) + "\n  </g>\n</svg>\n"
    )
    with open(os.path.join(PUBLIC, "rastrea-mark.svg"), "w") as f:
        f.write(mark)

    # Favicon: robot on a warm paper rounded square
    icon = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">\n'
        f'  <rect width="128" height="128" rx="26" fill="{PAPER}" />\n'
        '  <g transform="translate(9 5) scale(0.86)">\n'
        + svg_shapes(ROBOT) + "\n  </g>\n</svg>\n"
    )
    with open(os.path.join(PUBLIC, "icon.svg"), "w") as f:
        f.write(icon)


# ---------------------------------------------------------------------------
# Minimal rasterizer: flatten paths -> scanline fill, strokes -> capsules
# ---------------------------------------------------------------------------
def parse_path(d):
    toks = re.findall(r"[MLCZ]|-?\d*\.?\d+", d)
    polys, cur, i, pos = [], [], 0, (0.0, 0.0)
    while i < len(toks):
        t = toks[i]
        if t == "M":
            if cur:
                polys.append((cur, False))
            pos = (float(toks[i + 1]), float(toks[i + 2]))
            cur = [pos]
            i += 3
        elif t == "L":
            pos = (float(toks[i + 1]), float(toks[i + 2]))
            cur.append(pos)
            i += 3
        elif t == "C":
            p1 = (float(toks[i + 1]), float(toks[i + 2]))
            p2 = (float(toks[i + 3]), float(toks[i + 4]))
            p3 = (float(toks[i + 5]), float(toks[i + 6]))
            p0 = pos
            for s in range(1, 17):
                u = s / 16
                a, b, c, e = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3
                cur.append((a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0],
                            a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]))
            pos = p3
            i += 7
        elif t == "Z":
            polys.append((cur, True))
            cur = []
            i += 1
        else:
            i += 1
    if cur:
        polys.append((cur, False))
    return polys


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[k:k + 2], 16) for k in (0, 2, 4))


class Canvas:
    def __init__(self, size, ss=4):
        self.n = size * ss
        self.size, self.ss = size, ss
        self.r = bytearray(self.n * self.n)
        self.g = bytearray(self.n * self.n)
        self.b = bytearray(self.n * self.n)
        self.a = bytearray(self.n * self.n)

    def fill_poly(self, pts, color):
        r, g, b = hex_rgb(color)
        n = self.n
        ys = [p[1] for p in pts]
        y0, y1 = max(0, int(min(ys))), min(n - 1, int(max(ys)) + 1)
        m = len(pts)
        for y in range(y0, y1 + 1):
            sy = y + 0.5
            xs = []
            for k in range(m):
                (ax, ay), (bx, by) = pts[k], pts[(k + 1) % m]
                if (ay <= sy < by) or (by <= sy < ay):
                    xs.append(ax + (sy - ay) * (bx - ax) / (by - ay))
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                xa = max(0, int(math.ceil(xs[k] - 0.5)))
                xb = min(n, int(math.floor(xs[k + 1] - 0.5)) + 1)
                if xb > xa:
                    o, ln = y * n + xa, xb - xa
                    self.r[o:o + ln] = bytes([r]) * ln
                    self.g[o:o + ln] = bytes([g]) * ln
                    self.b[o:o + ln] = bytes([b]) * ln
                    self.a[o:o + ln] = b"\xff" * ln

    def stroke(self, pts, closed, width, color):
        hw = width / 2
        seq = pts + [pts[0]] if closed else pts
        for (ax, ay), (bx, by) in zip(seq, seq[1:]):
            dx, dy = bx - ax, by - ay
            ln = math.hypot(dx, dy)
            if ln < 1e-6:
                continue
            nx, ny = -dy / ln * hw, dx / ln * hw
            self.fill_poly([(ax + nx, ay + ny), (bx + nx, by + ny),
                            (bx - nx, by - ny), (ax - nx, ay - ny)], color)
        for (px, py) in seq:
            self.fill_poly([(px + hw * math.cos(t * math.pi / 6), py + hw * math.sin(t * math.pi / 6))
                            for t in range(12)], color)

    def draw(self, shapes, scale, ox, oy):
        f = self.ss * scale
        for d, fill, sw in shapes:
            for pts, closed in parse_path(d):
                tp = [(ox * self.ss + x * f, oy * self.ss + y * f) for x, y in pts]
                if fill:
                    self.fill_poly(tp, fill)
                if sw:
                    self.stroke(tp, closed, sw * f, INK)

    def png(self, path):
        s, ss, n = self.size, self.ss, self.n
        area = ss * ss
        raw = bytearray()
        for y in range(s):
            raw.append(0)
            rows = [(y * ss + j) * n for j in range(ss)]
            for x in range(s):
                tr = tg = tb = ta = 0
                for ro in rows:
                    o = ro + x * ss
                    for k in range(o, o + ss):
                        a = self.a[k]
                        if a:
                            tr += self.r[k]; tg += self.g[k]; tb += self.b[k]; ta += a
                if ta:
                    cnt = ta / 255
                    raw += bytes((int(tr / cnt + 0.5), int(tg / cnt + 0.5),
                                  int(tb / cnt + 0.5), int(ta / area + 0.5)))
                else:
                    raw += b"\x00\x00\x00\x00"

        def chunk(tag, data):
            c = struct.pack(">I", len(data)) + tag + data
            return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

        with open(path, "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n")
            f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", s, s, 8, 6, 0, 0, 0)))
            f.write(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
            f.write(chunk(b"IEND", b""))


def app_icon(size, name, radius_ratio, robot_ratio, ss=4):
    c = Canvas(size, ss)
    bg = [(rect(0, 0, 128, 128, 128 * radius_ratio) if radius_ratio else rect(0, 0, 128, 128), PAPER, 0)]
    c.draw(bg, size / 128, 0, 0)
    scale = size * robot_ratio / 128
    off = (size - 128 * scale) / 2
    c.draw([(GRAPH_LINES, None, 1.6)], scale, off, off)
    c.draw(ROBOT, scale, off, off - size * 0.02)
    c.png(os.path.join(PUBLIC, name))
    print("wrote", name)


if __name__ == "__main__":
    write_svgs()
    print("wrote rastrea-mark.svg, icon.svg")
    app_icon(180, "apple-touch-icon.png", 0, 0.80)          # iOS masks corners itself
    app_icon(192, "pwa-192x192.png", 0.20, 0.82)
    app_icon(512, "pwa-512x512.png", 0.20, 0.82, ss=3)
    app_icon(512, "pwa-maskable-512x512.png", 0, 0.62, ss=3)  # within 80% safe zone
