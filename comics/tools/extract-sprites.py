#!/usr/bin/env python3
"""
Extracts crisp transparent-background PNG sprites from flat-backdrop ligne claire plates.
- Border-seeded BFS flood-fill removes the outer flat paper backdrop cleanly.
- Optional --strip-holes removes enclosed interior background pockets (e.g., between legs/arms)
  that match the backdrop color tightly, while protecting upper clothing/faces.
- Optional --strip-ground removes flat pale floor shadow ovals below feet.

Usage:
  python3 comics/tools/extract-sprites.py <input> <output.png> [--max-dim 560] [--tol 36] [--character]
"""
import sys
import os
import collections
from PIL import Image


def extract_sprite(src_path, dst_path, max_dim=560, tol=36, is_character=False):
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size
    px = im.load()

    # Sample background color from outer border (median per channel)
    samples = []
    for cx, cy in [(4, 4), (w - 5, 4), (4, h - 5), (w - 5, h - 5),
                   (w // 2, 4), (4, h // 2), (w - 5, h // 2)]:
        r, g, b, _ = px[cx, cy]
        samples.append((r, g, b))
    br = sorted(c[0] for c in samples)[len(samples) // 2]
    bg = sorted(c[1] for c in samples)[len(samples) // 2]
    bb = sorted(c[2] for c in samples)[len(samples) // 2]

    def color_dist(r, g, b):
        return max(abs(r - br), abs(g - bg), abs(b - bb))

    def is_pale_ground_oval(r, g, b):
        # Soft neutral/warm beige-taupe floor shadow puddle printed under feet on reference plates.
        # Capped below bright ivory (>230) so Bram's matte-ivory shoes stay 100% solid.
        return (172 <= r <= 232 and 162 <= g <= 224 and 144 <= b <= 210 and max(r, g, b) - min(r, g, b) <= 34)

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q = collections.deque()

    def seed(x, y):
        idx = y * w + x
        if visited[idx]:
            return
        r, g, b, _ = px[x, y]
        if color_dist(r, g, b) <= tol:
            visited[idx] = 1
            bg_mask[idx] = 1
            q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    # Near the bottom (feet/paws zone), flood through the pale floor shadow oval right up to the dark shoe outline
                    match = color_dist(r, g, b) <= tol or (is_character and ny > int(h * 0.85) and is_pale_ground_oval(r, g, b))
                    if match:
                        visited[idx] = 1
                        bg_mask[idx] = 1
                        q.append((nx, ny))

    # For character plates, also remove enclosed backdrop triangles between legs / inner arms
    # by scanning connected components in the lower 58% that tightly match the paper cream color.
    if is_character:
        comp_vis = bytearray(w * h)
        y_start = int(h * 0.42)
        for y in range(y_start, h):
            row = y * w
            for x in range(w):
                idx = row + x
                if bg_mask[idx] or comp_vis[idx]:
                    continue
                r, g, b, _ = px[x, y]
                if color_dist(r, g, b) <= 18:
                    # BFS this tight cream component
                    comp = []
                    cq = collections.deque([(x, y)])
                    comp_vis[idx] = 1
                    min_y = y
                    max_y = y
                    touches_dark = 0
                    while cq:
                        cx, cy = cq.popleft()
                        comp.append((cx, cy))
                        if cy < min_y:
                            min_y = cy
                        if cy > max_y:
                            max_y = cy
                        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                            if 0 <= nx < w and 0 <= ny < h:
                                nidx = ny * w + nx
                                if bg_mask[nidx]:
                                    continue
                                if not comp_vis[nidx]:
                                    nr, ng, nb, _ = px[nx, ny]
                                    if color_dist(nr, ng, nb) <= 22:
                                        comp_vis[nidx] = 1
                                        cq.append((nx, ny))
                                    elif nr < 90 and ng < 90 and nb < 90:
                                        touches_dark += 1
                    # Between-the-legs pockets are tall vertical gaps (height >= 12% of image) in the lower half;
                    # short horizontal shapes at the bottom (like Bram's matte-ivory shoes) are preserved 100% intact.
                    if len(comp) >= 120 and min_y >= int(h * 0.52) and max_y >= int(h * 0.82) and (max_y - min_y) >= int(h * 0.12):
                        for cx, cy in comp:
                            bg_mask[cy * w + cx] = 1

    # Clear background pixels
    for y in range(h):
        row = y * w
        for x in range(w):
            if bg_mask[row + x]:
                px[x, y] = (0, 0, 0, 0)

    # Soft 1px edge defringe around silhouette boundary
    defringe = []
    for y in range(1, h - 1):
        row = y * w
        for x in range(1, w - 1):
            if bg_mask[row + x]:
                continue
            if (bg_mask[row + x - 1] or bg_mask[row + x + 1] or
                    bg_mask[row - w + x] or bg_mask[row + w + x]):
                r, g, b, a = px[x, y]
                d = color_dist(r, g, b)
                if d < tol * 1.9:
                    alpha = int(max(0, min(255, ((d - tol * 0.65) / (tol * 1.25)) * 255)))
                    defringe.append((x, y, (r, g, b, alpha)))
    for x, y, rgba in defringe:
        px[x, y] = rgba

    # Trim transparent bounding box with 8px padding
    bbox = im.getbbox()
    if bbox:
        x0, y0, x1, y1 = bbox
        pad = 8
        x0 = max(0, x0 - pad)
        y0 = max(0, y0 - pad)
        x1 = min(w, x1 + pad)
        y1 = min(h, y1 + pad)
        im = im.crop((x0, y0, x1, y1))

    cw, ch = im.size
    if max(cw, ch) > max_dim:
        scale = max_dim / float(max(cw, ch))
        im = im.resize((max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))), Image.LANCZOS)

    os.makedirs(os.path.dirname(os.path.abspath(dst_path)), exist_ok=True)
    im.save(dst_path, "PNG", optimize=True)
    print(f"Extracted {dst_path} ({im.size[0]}x{im.size[1]}, bg=({br},{bg},{bb}))")


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) < 2:
        print("Usage: extract-sprites.py <input> <output.png> [--max-dim 560] [--tol 36] [--character]")
        sys.exit(1)
    src, dst = args[0], args[1]
    max_dim = 560
    tol = 36
    is_char = False
    i = 2
    while i < len(args):
        if args[i] == "--max-dim":
            max_dim = int(args[i + 1])
            i += 2
        elif args[i] == "--tol":
            tol = int(args[i + 1])
            i += 2
        elif args[i] == "--character":
            is_char = True
            i += 1
        else:
            i += 1
    extract_sprite(src, dst, max_dim=max_dim, tol=tol, is_character=is_char)
