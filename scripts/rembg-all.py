"""
Run rembg (deep-learning BG removal) on the original JPEGs for all 6 new products.
Outputs clean transparent PNGs into the product image folders.

Run from project root:
    python scripts/rembg-all.py
"""
from rembg import remove
from PIL import Image
from pathlib import Path

ORIG = Path('assets/images/products/_originals')
OUT  = Path('assets/images/products')

PRODUCTS = [
    'cent-piping-tee',
    'skeleton-zip-hoodie',
    'cent-graphic-tee',
    'running-graphic-tee',
    'no-hard-feelings-longsleeve',
    'pantone-tee',
]

for slug in PRODUCTS:
    src_dir = ORIG / slug
    out_dir = OUT / slug
    jpgs = sorted(src_dir.glob('*.jpg'))
    if not jpgs:
        print(f'  ⚠  No originals found for {slug}')
        continue
    print(f'\n── {slug} ──')
    for jpg in jpgs:
        out_png = out_dir / jpg.with_suffix('.png').name
        print(f'  {jpg.name} → {out_png.name}...', end=' ', flush=True)
        img = Image.open(jpg).convert('RGBA')
        result = remove(img)
        result.save(out_png, optimize=True)
        print('done')

print('\n✅ All done — run node reupload-all.mjs next.')
