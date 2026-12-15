#!/usr/bin/env python3
"""Recreate the MyHub "M1" monogram as a clean original render.

The uploaded file is a watermarked preview of a logo sold on scalebranding.com,
so instead of editing that file we draw the same M+1 lockup concept from scratch:
a serif M whose right stem doubles as the "1" (the 1's foot is aligned onto the
M's right stem so both glyphs merge into one mark).

This script renders font candidates to a comparison sheet.
"""
from PIL import Image, ImageDraw, ImageFont

CANDIDATES = [
    ("dejavu", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
    ("liberation", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"),
    ("noto", "/usr/share/fonts/truetype/noto-serif-sc/NotoSerifSC-ExtraBold.ttf"),
]

SIZE = 900  # font size for the preview pass


def ink_bbox(img: Image.Image):
    """Bounding box of dark pixels on a grayscale image."""
    return img.point(lambda p: 255 - p).getbbox()


def dark_run(img: Image.Image, y: int, x_from: int, x_to: int):
    """Contiguous run of dark columns around x range at row y. Returns (x0, x1) or None."""
    px = img.load()
    cols = [x for x in range(x_from, x_to) if px[x, y] < 128]
    if not cols:
        return None
    return cols[0], cols[-1]


def render_lockup(font_path: str, one_scale: float = 1.0):
    font = ImageFont.truetype(font_path, SIZE)
    one_font = ImageFont.truetype(font_path, int(SIZE * one_scale))
    ascent, descent = font.getmetrics()
    baseline = ascent + descent // 3

    # --- render M alone, find its right stem ---
    m_canvas = Image.new("L", (SIZE * 3, SIZE * 3), 255)
    d = ImageDraw.Draw(m_canvas)
    d.text((SIZE // 2, baseline), "M", font=font, fill=0, anchor="ls")
    mb = ink_bbox(m_canvas)
    mid_y = (mb[1] + mb[3]) // 2
    # right stem = contiguous dark run touching the right edge of the ink at mid height
    run = dark_run(m_canvas, mid_y, mb[2] - SIZE // 4, mb[2] + 2)
    rs_center = (run[0] + run[1]) / 2 if run else (mb[0] + mb[2]) / 2

    # --- render 1 alone, find its foot-serif center ---
    one_canvas = Image.new("L", (SIZE * 3, SIZE * 3), 255)
    d = ImageDraw.Draw(one_canvas)
    d.text((SIZE // 2, baseline), "1", font=one_font, fill=0, anchor="ls")
    ob = ink_bbox(one_canvas)
    foot_y = ob[3] - int((ob[3] - ob[1]) * 0.06)  # a row near the very bottom
    frun = dark_run(one_canvas, foot_y, ob[0], ob[1] + SIZE)
    foot_center = (frun[0] + frun[1]) / 2 if frun else (ob[0] + ob[2]) / 2

    # --- compose: place 1 so its foot center sits on the M's right stem center ---
    W, H = SIZE * 5, SIZE * 2
    canvas = Image.new("L", (W, H), 255)
    d = ImageDraw.Draw(canvas)
    m_pos = (SIZE, baseline)
    d.text(m_pos, "M", font=font, fill=0, anchor="ls")
    mbb = ink_bbox(canvas)
    # canvas position of the one so its foot_center lands on rs_center
    one_draw_x = int(round(m_pos[0] + (rs_center - foot_center)))
    d.text((one_draw_x, baseline), "1", font=one_font, fill=0, anchor="ls")

    bbox = ink_bbox(canvas)
    return canvas.crop(bbox)


tiles = []
for name, path in CANDIDATES[:1]:  # dejavu is the closest match to the original's weight
    for one_scale in (1.0, 0.97, 0.94):
        img = render_lockup(path, one_scale)
        tiles.append((f"{name}-{int(one_scale * 100)}", img))
        print(f"{name}-{int(one_scale * 100)}: aspect {img.width / img.height:.3f} ({img.width}x{img.height})")

H = 700
sheet_tiles = []
for name, img in tiles:
    scale = H / img.height
    sheet_tiles.append((name, img.resize((int(img.width * scale), H), Image.LANCZOS)))

pad = 60
total_w = sum(t.width for _, t in sheet_tiles) + pad * (len(sheet_tiles) + 1)
sheet = Image.new("RGB", (total_w, H + 160), "white")
x = pad
d = ImageDraw.Draw(sheet)
for name, t in sheet_tiles:
    sheet.paste(t.convert("RGB"), (x, 80))
    d.text((x + t.width // 2 - 40, 20), name, fill=(120, 120, 120))
    x += t.width + pad
sheet.save("/home/z/my-project/scripts/m1-candidates.png")
print("saved /home/z/my-project/scripts/m1-candidates.png")

# ---------------------------------------------------------------------------
# Final render: --final  → 512x512 square icon for MyHub
# ---------------------------------------------------------------------------
import sys

if "--final" in sys.argv:
    HI = 2400  # render huge, downscale for crisp edges
    global_ctx = {"one_scale": 0.97}
    font = ImageFont.truetype(CANDIDATES[0][1], HI)
    one_font = ImageFont.truetype(CANDIDATES[0][1], int(HI * 0.97))
    ascent, descent = font.getmetrics()
    baseline = ascent + descent // 3

    def ink_bbox2(img):
        return img.point(lambda p: 255 - p).getbbox()

    def dark_run2(img, y, x_from, x_to):
        px = img.load()
        cols = [x for x in range(x_from, x_to) if px[x, y] < 128]
        return (cols[0], cols[-1]) if cols else None

    m_canvas = Image.new("L", (HI * 3, HI * 3), 255)
    ImageDraw.Draw(m_canvas).text((HI // 2, baseline), "M", font=font, fill=0, anchor="ls")
    mb = ink_bbox2(m_canvas)
    mid_y = (mb[1] + mb[3]) // 2
    run = dark_run2(m_canvas, mid_y, mb[2] - HI // 4, mb[2] + 2)
    rs_center = (run[0] + run[1]) / 2 if run else (mb[0] + mb[2]) / 2

    one_canvas = Image.new("L", (HI * 3, HI * 3), 255)
    ImageDraw.Draw(one_canvas).text((HI // 2, baseline), "1", font=one_font, fill=0, anchor="ls")
    ob = ink_bbox2(one_canvas)
    foot_y = ob[3] - int((ob[3] - ob[1]) * 0.06)
    frun = dark_run2(one_canvas, foot_y, ob[0], ob[1] + HI)
    foot_center = (frun[0] + frun[1]) / 2 if frun else (ob[0] + ob[2]) / 2

    canvas = Image.new("L", (HI * 6, HI * 2), 255)
    d = ImageDraw.Draw(canvas)
    m_pos = (HI, baseline)
    d.text(m_pos, "M", font=font, fill=0, anchor="ls")
    one_draw_x = int(round(m_pos[0] + (rs_center - foot_center)))
    d.text((one_draw_x, baseline), "1", font=one_font, fill=0, anchor="ls")

    lockup = canvas.crop(ink_bbox2(canvas))
    print(f"final lockup: {lockup.width}x{lockup.height}")

    # place on a square white canvas: mark fills 88% of the width, centered
    target = 512
    inner = int(target * 0.88)
    scale = inner / lockup.width
    lw, lh = int(lockup.width * scale), int(lockup.height * scale)
    mark = lockup.resize((lw, lh), Image.LANCZOS)
    square = Image.new("RGB", (target, target), "white")
    square.paste(mark.convert("RGB"), ((target - lw) // 2, (target - lh) // 2))
    square.save("/home/z/my-project/public/hub-icon-default.png", optimize=True)
    print("saved /home/z/my-project/public/hub-icon-default.png (512x512)")
