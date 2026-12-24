"""Paints the icon of the game: Rusty's mask and scarf in true pixels before the soft lights of the first world.
Run from the project's folder: python3 tools/sprites/icon.py"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import pixel

GRID = 80            # pixels across the icon
SIZE = GRID * 12     # painted large, then made smaller for each file
MASTER = Path('docs/design/pixel/hero/RUSTY.png')
CROP = tuple(int(v) for v in sys.argv[2:6]) if len(sys.argv) > 5 else (290, 60, 850, 620)
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('public')

left, top, right, bottom = CROP
pitch = (right - left) / GRID
sprite, (x, y, px, py) = pixel.cut(Image.open(MASTER).convert('RGB'), pitch)
at = lambda v, o, p: int(round((v - o) / p))
hero = Image.new('RGBA', (GRID, GRID))
hero.paste(sprite, (-at(left, x, px), -at(top, y, py)))

world = Image.open('src/art/pixel/worlds/01-slums.jpg').convert('RGB')
w, h = world.size
back = world.crop((0, int(h * .12), w, int(h * .12) + w)).resize((SIZE, SIZE), Image.LANCZOS).filter(ImageFilter.GaussianBlur(SIZE / 130))
back = ImageEnhance.Color(ImageEnhance.Brightness(back).enhance(.95)).enhance(1.25)
# A warm lamp behind him, so that the dark outline of the mask stands out at any size.
glow = Image.new('L', (SIZE, SIZE))
ImageDraw.Draw(glow).ellipse([SIZE * v for v in (.2, .02, .98, .8)], fill=205)
back = Image.composite(Image.new('RGB', back.size, (255, 196, 92)), back, glow.filter(ImageFilter.GaussianBlur(SIZE / 10)))
big = hero.resize((SIZE, SIZE), Image.NEAREST)
back.paste(big, (0, 0), big)
for side in (180, 192, 512):
    back.resize((side, side), Image.LANCZOS).save(OUT / f'icon-{side}.png', optimize=True)
