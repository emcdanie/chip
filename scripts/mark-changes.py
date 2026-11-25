#!/usr/bin/env python3
"""Every change is marked on the picture (Elleta, 25 Nov 2026).

Given a before and an after picture of the same page at the same width, this measures what changed and writes
<after>-marked.png: a pink dashed outline around each change (BELLA's --color-border-accent-1: pink-500 on light
pictures, pink-300 on dark), a numbered note beside each outline saying what changed, and a <after>-marked.json
sidecar with each mark's box and note for the card. Nothing differs: no picture is written and the sidecar says
"No visible change". Why: she was spending most of her review time hunting for what changed.

How it measures (image-based only; comparing two live builds of a page through the DOM is out of scope):
- Rows are matched between before and after first, so content that only moved down (a taller section above it)
  is not marked; rows that exist only in the after are "added", rows only in the before are "removed".
- Matched blocks are compared pixel by pixel with a small tolerance; changed pixels are counted per 8px cell, a
  cell needs a few changed pixels (single antialias pixels are ignored), and nearby cells merge into a few boxes.
- --ignore x,y,w,h leaves out a region that moves on every shot (a clock, a "Checked 16:03" time).
- At most --max boxes (6): the closest boxes merge until it fits.

Usage:
  python3 scripts/mark-changes.py BEFORE.png AFTER.png [--note "zoom tools moved top right" ...]
      [--out OUT.png] [--replace] [--ignore x,y,w,h ...] [--tolerance 24] [--max 6] [--theme auto|light|dark]
  --note is given once per mark, in reading order (top to bottom, then left to right); a mark with no note is
  numbered only and the sidecar lists it as "changed region" (or "added", "removed") for the card to fill.
  --replace writes the marked picture over AFTER (the card keeps its name and its before pairing).
Fonts: Lexend if installed (else BELLA's own Lexend), else Geist; numbers in Geist Mono.
A note with no free space beside its outline keeps its number there and its words go in a strip under the picture.
Python with Pillow (installed on this Mac) because CHIP's Node has nothing that draws text into a picture.
"""
import argparse
import difflib
import glob
import json
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

# BELLA tokens/bella.css: --color-border-accent-1 is --color-brand-pink-500 (light) and pink-300 (dark);
# note text is --color-brand-stone-900 on white, the number white on the pink.
PINK = {'light': (0xCF, 0x5A, 0x95), 'dark': (0xE5, 0x8B, 0xBB)}
INK = (0x1F, 0x1B, 0x18)
PAPER = (255, 255, 255)
CELL = 8


def find_font(names, bella_globs):
    home = os.path.expanduser('~')
    for d in (os.path.join(home, 'Library/Fonts'), '/Library/Fonts', '/System/Library/Fonts'):
        for n in names:
            hits = sorted(glob.glob(os.path.join(d, n)))
            if hits:
                return hits[0]
    bella = os.environ.get('BELLA_DIR') or os.path.join(home, 'DEV', 'bella-parts')
    for g in bella_globs:
        hits = sorted(glob.glob(os.path.join(bella, g)))
        if hits:
            return hits[0]
    return None


def fonts(size):
    text = find_font(['Lexend*.ttf', 'Lexend*.otf'], ['.storybook/public/fonts/Lexend-Variable-latin.woff2', 'storybook-static/fonts/Lexend-Variable-latin.woff2']) \
        or find_font(['Geist-Medium.ttf', 'Geist-Regular.ttf', 'Geist*.ttf'], [])
    num = find_font(['GeistMono-Bold*.ttf', 'GeistMono-SemiBold*.ttf', 'GeistMono*.ttf'], ['storybook-static/fonts/GeistMono-SemiBold.woff2', '.storybook/public/fonts/GeistMono-SemiBold.woff2']) \
        or find_font(['Geist-Bold.ttf'], []) or text

    def load(path, s, weight=None):
        if not path:
            return ImageFont.load_default()
        f = ImageFont.truetype(path, s)
        if weight:
            try:
                f.set_variation_by_axes([weight])
            except Exception:
                pass
        return f
    return load(text, size, 500), load(num, size), text, num


def rows_of(img):
    w = img.width
    b = img.tobytes()
    stride = w * 3
    return [b[i * stride:(i + 1) * stride] for i in range(img.height)]


def background(img):
    small = img.resize((max(1, img.width // 4), max(1, img.height // 4)), Image.NEAREST)
    return max(small.getcolors(small.width * small.height), key=lambda c: c[0])[1]


def changed_mask(before, after, tolerance):
    """A black-and-white mask the size of the after: white where a pixel changed. Also the added and removed rows."""
    W, H = after.size
    mask = Image.new('L', (W, H), 0)
    added, removed = [], []
    rb, ra = rows_of(before), rows_of(after)
    sm = difflib.SequenceMatcher(None, rb, ra, autojunk=False)
    bg = background(after)

    def diff(a_crop, b_crop, jitter=True):
        # a pixel changed only when nothing within 1px of it matches, looked at both ways (after against before, and
        # before against after, so a thin stroke that was removed still counts): text that re-rendered half a pixel
        # over (antialiasing) is not a change, a real edit is
        shifts = ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)) if jitter else ((0, 0),)

        def one_way(x, y):
            best = None
            for dx, dy in shifts:
                d = ImageChops.difference(x, ImageChops.offset(y, dx, dy)).split()
                m = ImageChops.lighter(ImageChops.lighter(d[0], d[1]), d[2])
                best = m if best is None else ImageChops.darker(best, m)
            return best
        both = ImageChops.lighter(one_way(a_crop, b_crop), one_way(b_crop, a_crop)) if jitter else one_way(a_crop, b_crop)
        return both.point(lambda v: 255 if v > tolerance else 0)

    def pick(moved, stayed):
        # per 8px column strip, whichever reading explains the strip better: the content moved with the rows, or it
        # stayed where it was (a side menu); a pixel-by-pixel best of both would hide things that disappeared
        out = moved.copy()
        for x in range(0, moved.width, CELL):
            box = (x, 0, min(moved.width, x + CELL), moved.height)
            m, s_ = moved.crop(box), stayed.crop(box)
            if s_.histogram()[255] < m.histogram()[255]:
                out.paste(s_, box[:2])
        return out

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            continue
        if tag == 'delete':
            removed.append((j1, i1, i2))
            continue
        a_crop = after.crop((0, j1, W, j2))
        n = j2 - j1
        # what stayed put (a side menu beside content that moved) is compared at its own place as well
        same_y = Image.new('RGB', (W, n), bg)
        if j1 < before.height:
            same_y.paste(before.crop((0, j1, W, min(j2, before.height))), (0, 0))
        if tag == 'replace':
            src = Image.new('RGB', (W, n), bg)
            src.paste(before.crop((0, i1, W, min(i2, i1 + n))), (0, 0))
            mask.paste(pick(diff(a_crop, src), diff(a_crop, same_y)), (0, j1))
            if n > i2 - i1:
                added.append((j1 + (i2 - i1), j2))
            elif i2 - i1 > n:
                removed.append((j2, i1 + n, i2))
        else:  # insert
            mask.paste(pick(diff(a_crop, Image.new('RGB', (W, n), bg), jitter=False), diff(a_crop, same_y)), (0, j1))
            added.append((j1, j2))
    return mask, added, removed


def cells(mask, min_px):
    W, H = mask.size
    cw, ch = (W + CELL - 1) // CELL, (H + CELL - 1) // CELL
    padded = Image.new('L', (cw * CELL, ch * CELL), 0)
    padded.paste(mask, (0, 0))
    mean = padded.resize((cw, ch), Image.BOX)  # mean of 255s: count = mean * CELL^2 / 255
    limit = max(1, int(min_px * 255 / (CELL * CELL)))
    data = mean.load()
    return {(x, y) for y in range(ch) for x in range(cw) if data[x, y] >= limit}, cw, ch


def components(on, reach):
    """Groups of changed cells within `reach` cells of each other."""
    left, groups = set(on), []
    while left:
        seed = left.pop()
        stack, g = [seed], [seed]
        while stack:
            x, y = stack.pop()
            for dx in range(-reach, reach + 1):
                for dy in range(-reach, reach + 1):
                    p = (x + dx, y + dy)
                    if p in left:
                        left.remove(p)
                        stack.append(p)
                        g.append(p)
        groups.append(g)
    return groups


def gap(a, b):
    dx = max(0, max(a[0], b[0]) - min(a[2], b[2]))
    dy = max(0, max(a[1], b[1]) - min(a[3], b[3]))
    return max(dx, dy)


def union(a, b):
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def measure(before, after, tolerance=24, min_px=3, merge=24, max_boxes=6, ignore=()):
    """The changed regions of `after` as boxes [x0, y0, x1, y1] with a kind (changed, added, removed)."""
    before, after = before.convert('RGB'), after.convert('RGB')
    if before.width != after.width:
        raise SystemExit(f'before is {before.width}px wide and after {after.width}px: take both at the same width')
    mask, added, removed = changed_mask(before, after, tolerance)
    if ignore:
        d = ImageDraw.Draw(mask)
        for x, y, w, h in ignore:
            d.rectangle((x, y, x + w - 1, y + h - 1), fill=0)
    on, _, _ = cells(mask, min_px)
    boxes = []
    for g in components(on, max(1, merge // CELL)):
        xs, ys = [p[0] for p in g], [p[1] for p in g]
        # tighten the cell box to the changed pixels inside it
        cell_box = (min(xs) * CELL, min(ys) * CELL, min(after.width, (max(xs) + 1) * CELL), min(after.height, (max(ys) + 1) * CELL))
        bb = mask.crop(cell_box).getbbox()
        if bb:
            boxes.append([cell_box[0] + bb[0], cell_box[1] + bb[1], cell_box[0] + bb[2], cell_box[1] + bb[3]])
    # boxes that touch or sit within `merge` px of each other become one
    merged = True
    while merged:
        merged = False
        for i in range(len(boxes)):
            for j in range(i + 1, len(boxes)):
                if gap(boxes[i], boxes[j]) <= merge:
                    boxes[i] = list(union(boxes[i], boxes[j]))
                    del boxes[j]
                    merged = True
                    break
            if merged:
                break
    # a speck or a hairline (a border that grew with the page, one antialiased pixel) is not a change she looks for
    boxes = [b for b in boxes if (b[2] - b[0]) * (b[3] - b[1]) >= 30 and min(b[2] - b[0], b[3] - b[1]) > 2 and not (min(b[2] - b[0], b[3] - b[1]) <= 3 and max(b[2] - b[0], b[3] - b[1]) < 40)]
    out = []
    for b in boxes:
        inside_added = any(b[1] >= a0 - 1 and b[3] <= a1 + 1 for a0, a1 in added)
        # a box where the after shows only plain background: something was there and is gone
        crop = after.crop(tuple(b))
        blank = ImageChops.difference(crop, Image.new('RGB', crop.size, background(after))).convert('L').point(lambda v: 255 if v > tolerance else 0).histogram()[255] < 20
        out.append({'box': b, 'kind': 'removed' if blank else 'added' if inside_added else 'changed'})
    # rows only the before has: marked as a thin line where they were, as wide as what was removed; removed blank
    # space is not a change (the content below just moved up)
    bg = background(before)
    for y, i1, i2 in removed:
        if any(o['box'][1] - 4 <= y <= o['box'][3] + 4 for o in out):
            continue
        gone = before.crop((0, i1, before.width, i2))
        here = Image.new('RGB', gone.size, bg)  # what the after holds at the same place (a side menu that stayed)
        if i1 < after.height:
            here.paste(after.crop((0, i1, after.width, min(i2, after.height))), (0, 0))
        not_bg = ImageChops.difference(gone, Image.new('RGB', gone.size, bg)).convert('L')
        not_here = ImageChops.difference(gone, here).convert('L')
        bb = ImageChops.darker(not_bg, not_here).point(lambda v: 255 if v > tolerance else 0).getbbox()
        if bb and (bb[2] - bb[0]) * (bb[3] - bb[1]) >= 30:
            out.append({'box': [bb[0], max(0, y - 2), bb[2], min(after.height, y + 2)], 'kind': 'removed', 'removedRows': i2 - i1})
    while len(out) > max_boxes:
        best = None
        for i in range(len(out)):
            for j in range(i + 1, len(out)):
                g = gap(out[i]['box'], out[j]['box'])
                if best is None or g < best[0]:
                    best = (g, i, j)
        _, i, j = best
        kinds = {out[i]['kind'], out[j]['kind']}
        out[i] = {'box': list(union(out[i]['box'], out[j]['box'])), 'kind': kinds.pop() if len(kinds) == 1 else 'changed'}
        del out[j]
    out.sort(key=lambda o: (o['box'][1] // 40, o['box'][0]))
    return out


# The sidecar <after>-marked.json is CHIP's live-marks contract (25 Nov: the marks are pins laid over the plain after,
# not only baked in): contract 'chip-marks/1', image {width, height} of the after in pixels, marks [{n, box [x0, y0,
# x1, y1] in that image's pixels (x1, y1 exclusive), note, kind changed|added|removed, noteGiven}], line, and picture
# (the baked -marked.png, kept as the fallback) when there are marks.
CONTRACT = 'chip-marks/1'
DEFAULT_NOTE = {'changed': 'changed region', 'added': 'added', 'removed': 'removed'}


def intersects(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def place_note(size, box, taken, busy, W, H, pad):
    """A spot beside `box` for a note of `size`, in free space: off every outline and other note first, then over as
    little of the page's own content as possible (busy: white where the picture is not plain background)."""
    w, h = size
    x0, y0, x1, y1 = box
    cy = (y0 + y1) // 2 - h // 2
    cands = [
        (x1 + pad, y0), (x0 - pad - w, y0), (x0, y0 - pad - h), (x0, y1 + pad),
        (x1 + pad, cy), (x0 - pad - w, cy), (x1 + pad, y1 - h), (x0 - pad - w, y1 - h),
        (x1 - w, y0 - pad - h), (x1 - w, y1 + pad),
    ]
    step = h + 4
    more = []
    for k in (1, -1, 2, -2, 3, -3):  # slid along the side, when the spot right beside it is taken
        more += [(cx_, cy_ + k * step) for cx_, cy_ in cands[:2] + cands[4:6]]
        more += [(cx_ + k * (w // 2), cy_) for cx_, cy_ in cands[2:4]]
    scored = []
    for i, (x, y) in enumerate(cands + more):
        r = (x, y, x + w, y + h)
        inside = 0 <= x and 0 <= y and x + w <= W and y + h <= H
        hits = sum(1 for t in taken if intersects(r, t))
        cover = busy.crop((max(0, x), max(0, y), min(W, x + w), min(H, y + h))).histogram()[255] if inside else 0
        scored.append((0 if inside else 1, hits, cover // 40, i, r, inside and not hits and cover <= 0.08 * w * h))
    scored.sort(key=lambda t: t[:4])
    return scored[0][4], scored[0][5]


def draw(after, marks, notes, theme='auto'):
    img = after.convert('RGB').copy()
    W, H = img.size
    if theme == 'auto':
        small = img.convert('L').resize((32, 32), Image.BOX)
        theme = 'dark' if sum(small.getdata()) / 1024 < 100 else 'light'
    pink = PINK[theme]
    scale = 2 if W >= 2000 else 1
    stroke, dash, space, inset = 3 * scale, 10 * scale, 6 * scale, 5 * scale
    text_font, num_font, *_ = fonts(15 * scale)
    bg = background(img)
    # the page's own content, grown by a few px so the gaps inside a word count as taken too
    busy = ImageChops.difference(img, Image.new('RGB', img.size, bg)).convert('L').point(lambda v: 255 if v > 8 else 0).filter(ImageFilter.MaxFilter(7))
    d = ImageDraw.Draw(img)
    outlines = []
    for m in marks:
        x0, y0, x1, y1 = m['box']
        r = (max(1, x0 - inset), max(1, y0 - inset), min(W - 2, x1 + inset), min(H - 2, y1 + inset))
        outlines.append(r)
        m['outline'] = list(r)
    for r in outlines:  # dashed rectangle, one dash pattern per side
        x0, y0, x1, y1 = r
        for (ax, ay, bx, by) in ((x0, y0, x1, y0), (x1, y0, x1, y1), (x1, y1, x0, y1), (x0, y1, x0, y0)):
            length = max(abs(bx - ax), abs(by - ay))
            t = 0
            while t < length:
                e = min(t + dash, length)
                sx = ax + (bx - ax) * t / length if length else ax
                sy = ay + (by - ay) * t / length if length else ay
                ex = ax + (bx - ax) * e / length if length else ax
                ey = ay + (by - ay) * e / length if length else ay
                d.line((sx, sy, ex, ey), fill=pink, width=stroke)
                t += dash + space
    taken = [(r[0] - stroke, r[1] - stroke, r[2] + stroke, r[3] + stroke) for r in outlines]
    pad_x, pad_y, badge = 8 * scale, 5 * scale, 22 * scale

    def pill(x, y, n, text, h):
        tw = d.textbbox((0, 0), text, font=text_font)[2]
        w = badge + 6 * scale + tw + pad_x * 2
        d.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=PAPER, outline=pink, width=2 * scale)
        cx, cy = x + pad_x // 2 + badge // 2 + 2 * scale, y + h // 2
        dot(cx, cy, n)
        d.text((cx + badge // 2 + 6 * scale, cy), text, font=text_font, fill=INK, anchor='lm')
        return w

    def dot(cx, cy, n):
        d.ellipse((cx - badge // 2, cy - badge // 2, cx + badge // 2, cy + badge // 2), fill=pink)
        d.text((cx, cy), n, font=num_font, fill=PAPER if theme == 'light' else INK, anchor='mm')

    legend = []
    th = d.textbbox((0, 0), 'Hg', font=text_font)[3]
    h = max(badge, th) + pad_y * 2
    for i, m in enumerate(marks):
        n, text = str(i + 1), m['note']
        w = badge + 6 * scale + d.textbbox((0, 0), text, font=text_font)[2] + pad_x * 2
        rect, free = place_note((w, h), m['outline'], taken, busy, W, H, 6 * scale)
        if not free:
            # no free space beside it: the number alone beside the outline, the words in a strip under the picture
            b = badge + 4 * scale
            brect, bfree = place_note((b, b), m['outline'], taken, busy, W, H, 4 * scale)
            if bfree or brect[1] >= 0:
                x, y = max(0, min(W - b, brect[0])), max(0, min(H - b, brect[1]))
                taken.append((x, y, x + b, y + b))
                m['notePlace'] = [x, y, x + b, y + b]
                m['noteIn'] = 'strip'
                dot(x + b // 2, y + b // 2, n)
                legend.append((n, text))
                continue
        x, y = max(0, min(W - w, rect[0])), max(0, min(H - h, rect[1]))
        taken.append((x, y, x + w, y + h))
        m['notePlace'] = [x, y, x + w, y + h]
        pill(x, y, n, text, h)
    if legend:
        gapx, margin = 8 * scale, 16 * scale
        rows, row, used = [], [], margin
        for n, text in legend:
            w = badge + 6 * scale + d.textbbox((0, 0), text, font=text_font)[2] + pad_x * 2
            if row and used + w > W - margin:
                rows.append(row)
                row, used = [], margin
            row.append((n, text))
            used += w + gapx
        rows.append(row)
        strip = margin * 2 + len(rows) * h + (len(rows) - 1) * gapx
        bigger = Image.new('RGB', (W, H + strip), PAPER)
        bigger.paste(img, (0, 0))
        img = bigger
        d = ImageDraw.Draw(img)
        d.line((0, H, W, H), fill=pink, width=scale)
        y = H + margin
        for row in rows:
            x = margin
            for n, text in row:
                x += pill(x, y, n, text, h) + gapx
            y += h + gapx
    return img


def mark(before_path, after_path, out=None, notes=(), replace=False, **kw):
    theme = kw.pop('theme', 'auto')
    before, after = Image.open(before_path), Image.open(after_path)
    marks = measure(before, after, **kw)
    for i, m in enumerate(marks):
        m['n'] = i + 1
        m['note'] = notes[i] if i < len(notes) and notes[i] else DEFAULT_NOTE[m['kind']]
        m['noteGiven'] = i < len(notes) and bool(notes[i])
    stem = os.path.splitext(after_path)[0]
    out = after_path if replace else (out or f'{stem}-marked.png')
    side = os.path.splitext(out)[0] + ('-marked.json' if replace else '.json')
    # the data contract the Needs you card reads (server/lib/review-fixes.mjs marksOf): CONTRACT names the shape
    record = {'contract': CONTRACT, 'image': {'width': after.width, 'height': after.height},
              'before': os.path.basename(before_path), 'after': os.path.basename(after_path), 'width': after.width,
              'height': after.height, 'beforeHeight': before.height, 'marks': marks,
              'line': 'No visible change' if not marks else f'{len(marks)} change{"s" if len(marks) != 1 else ""} marked'}
    if marks:
        draw(after, marks, notes, theme).save(out, optimize=True)
        record['picture'] = os.path.basename(out)
    with open(side, 'w') as f:
        json.dump(record, f, indent=2)
    return record, out, side


def main(argv=None):
    p = argparse.ArgumentParser(description='Mark what changed between a before and an after picture.')
    p.add_argument('before')
    p.add_argument('after')
    p.add_argument('--out')
    p.add_argument('--note', action='append', default=[])
    p.add_argument('--replace', action='store_true')
    p.add_argument('--ignore', action='append', default=[], help='x,y,w,h')
    p.add_argument('--tolerance', type=int, default=24)
    p.add_argument('--min-px', type=int, default=3)
    p.add_argument('--merge', type=int, default=24)
    p.add_argument('--max', type=int, default=6)
    p.add_argument('--theme', default='auto', choices=['auto', 'light', 'dark'])
    a = p.parse_args(argv)
    ignore = [tuple(int(v) for v in s.split(',')) for s in a.ignore]
    record, out, side = mark(a.before, a.after, a.out, a.note, a.replace, tolerance=a.tolerance, min_px=a.min_px,
                             merge=a.merge, max_boxes=a.max, ignore=ignore, theme=a.theme)
    if record['marks']:
        print(f'{out}: {record["line"]}')
        for m in record['marks']:
            x0, y0, x1, y1 = m['box']
            print(f'  {m["n"]} · {m["note"]}  ({m["kind"]}, {x1 - x0}x{y1 - y0} at {x0},{y0})')
    else:
        print(f'{a.after}: No visible change')
    print(f'sidecar: {side}')


if __name__ == '__main__':
    main(sys.argv[1:])
