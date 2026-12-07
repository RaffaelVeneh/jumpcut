"""Generate the Jumpcut app icon (build/icon.ico + build/icon.png).

Requires Pillow. Run from the repository root:
    python scripts/make-icon.py
"""

from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")
os.makedirs(BUILD, exist_ok=True)

SIZE = 1024
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Warm gradient background, drawn in horizontal bands.
top = (255, 132, 92)
bottom = (255, 82, 48)
for y in range(SIZE):
    t = y / (SIZE - 1)
    color = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
    draw.line([(0, y), (SIZE, y)], fill=color)

# Rounded square mask with a small margin, so it looks intentional on any shell.
mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle((32, 32, SIZE - 32, SIZE - 32), radius=236, fill=255)
img.putalpha(mask)

# Soft top highlight.
highlight = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
hd = ImageDraw.Draw(highlight)
hd.ellipse((-220, -430, SIZE + 220, 430), fill=(255, 255, 255, 40))
highlight = highlight.filter(ImageFilter.GaussianBlur(80))
img = Image.alpha_composite(img, Image.composite(highlight, Image.new("RGBA", (SIZE, SIZE)), mask))
draw = ImageDraw.Draw(img)

# Play triangle.
triangle = [(322, 262), (322, 762), (790, 512)]
draw.polygon(triangle, fill=(16, 10, 8, 255))

# The jump cut: a slice through the mark, wide enough to survive 16 px. Draw it
# row by row with the exact background gradient so the gap reads as a clean cut.
def gradient_at(y: int) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, y / (SIZE - 1)))
    return tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))


def edge_x(y: int, x_top: int, x_bottom: int) -> int:
    t = (y - 180) / (844 - 180)
    return int(x_top + (x_bottom - x_top) * t)


for y in range(245, 780):
    left = edge_x(y, 448, 360)
    right = edge_x(y, 512, 296)
    draw.line([(left, y), (right, y)], fill=gradient_at(y) + (255,))

# A restrained inner edge along the cut.
draw.line([(475, 300), (355, 760)], fill=(255, 151, 121, 255), width=5)

img = img.resize((512, 512), Image.LANCZOS)
img.save(os.path.join(BUILD, "icon.png"))

ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
img.save(os.path.join(BUILD, "icon.ico"), format="ICO", sizes=ico_sizes)
print("Wrote build/icon.png and build/icon.ico")
