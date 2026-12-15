#!/usr/bin/env python3
"""Render the MyHub 'M1' monogram logo (bold serif M with an integrated 1),
inspired by the user's reference image. Drawn large (2048px) then LANCZOS-
downscaled to 512px for a crisp, watermark-free result."""
from PIL import Image, ImageDraw, ImageFont

CANVAS = 2048
FONT_PATH = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"

# ---- tunables (tuned by visual iteration) ----
M_SIZE = 1150          # font size of the M
M_CX = 940             # M horizontal center
M_BASE_Y = 1690        # M baseline y
ONE_SIZE = 1110        # font size of the 1 (slightly smaller so its flag tucks neatly)
ONE_DY = 0             # same baseline as the M (clean bottom edge)
STEM_OVERLAP = 0.62    # 0=1 sits just right of M; 1=1 stem fully centered on M's right stem

def main():
    img = Image.new("RGB", (CANVAS, CANVAS), "white")
    d = ImageDraw.Draw(img)

    fM = ImageFont.truetype(FONT_PATH, M_SIZE)
    f1 = ImageFont.truetype(FONT_PATH, ONE_SIZE)

    # ---- draw the M ----
    mb = d.textbbox((0, 0), "M", font=fM)  # (l, t, r, b) around origin
    mw = mb[2] - mb[0]
    m_x = M_CX - mw / 2 - mb[0]
    m_y = M_BASE_Y - mb[3]
    d.text((m_x, m_y), "M", font=fM, fill="black")

    # ---- find the M's right stem x-center ----
    # scan a row near the baseline for the rightmost black run
    y_scan = M_BASE_Y - 60
    row = [img.getpixel((x, y_scan)) for x in range(CANVAS)]
    xs = [x for x, p in enumerate(row) if p[0] < 128]
    if not xs:
        raise SystemExit("M not rendered?")
    # rightmost contiguous run = right stem
    stem_r = xs[-1]
    stem_l = stem_r
    while stem_l - 1 in set(xs):
        stem_l -= 1
    stem_cx = (stem_l + stem_r) / 2
    stem_w = stem_r - stem_l

    # ---- draw the 1, its stem centered on the M's right stem ----
    ob = d.textbbox((0, 0), "1", font=f1)
    ow = ob[2] - ob[0]
    # the digit's stem is right-of-center within its advance; find it by
    # measuring a probe render of just the stem (scan widest run near baseline)
    probe = Image.new("L", (CANVAS, CANVAS), 0)
    pd = ImageDraw.Draw(probe)
    pd.text((100, 100), "1", font=f1, fill=255)
    pb = probe.getbbox()
    # find the digit's stem = rightmost column-run with many black pixels
    # (the stem is the tallest feature of a "1")
    col_counts = {}
    for x in range(pb[0], pb[2]):
        c = sum(1 for y in range(pb[1], pb[3]) if probe.getpixel((x, y)) > 128)
        if c:
            col_counts[x] = c
    max_c = max(col_counts.values())
    stem_cols = [x for x, c in col_counts.items() if c > max_c * 0.75]
    p_stem_cx = sum(stem_cols) / len(stem_cols)  # in probe coords

    one_x = stem_cx - p_stem_cx + 100 - (100)  # shift digit so probe-stem lands on M stem
    one_x += (100 - 100)  # probe pen origin was 100
    one_x = stem_cx - (p_stem_cx - 100)  # pen x such that digit stem cx == M stem cx
    one_y = M_BASE_Y - ob[3] + ONE_DY
    d.text((one_x, one_y), "1", font=f1, fill="black")

    # ---- trim to content with even padding, square ----
    inv = Image.new("L", (CANVAS, CANVAS), 0)
    idraw = ImageDraw.Draw(inv)
    idraw.text((m_x, m_y), "M", font=fM, fill=255)
    idraw.text((one_x, one_y), "1", font=f1, fill=255)
    bbox = inv.getbbox()
    pad = int(CANVAS * 0.10)
    l, t, r, b = bbox
    side = max(r - l, b - t)
    cx, cy = (l + r) / 2, (t + b) / 2
    l2, t2 = int(cx - side / 2 - pad), int(cy - side / 2 - pad)
    r2, b2 = int(cx + side / 2 + pad), int(cy + side / 2 + pad)
    # clamp into canvas (shift instead of clipping if needed)
    if l2 < 0: r2 -= l2; l2 = 0
    if t2 < 0: b2 -= t2; t2 = 0
    if r2 > CANVAS: l2 -= (r2 - CANVAS); r2 = CANVAS
    if b2 > CANVAS: t2 -= (b2 - CANVAS); b2 = CANVAS
    img = img.crop((l2, t2, r2, b2)).resize((512, 512), Image.LANCZOS)

    out = "/home/z/my-project/scripts/m1-monogram.png"
    img.save(out)
    print("saved", out, "stem_cx=", stem_cx, "stem_w=", stem_w)

if __name__ == "__main__":
    main()
