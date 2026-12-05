"""Remove backgrounds from white product images using rembg (deep-learning model)."""
from rembg import remove
from PIL import Image
from pathlib import Path

IMAGES = [
    'assets/images/products/running-graphic-tee/running-graphic-tee-white-front.png',
    'assets/images/products/running-graphic-tee/running-graphic-tee-white-back.png',
    'assets/images/products/running-graphic-tee/running-graphic-tee-white-side.png',
    'assets/images/products/no-hard-feelings-longsleeve/no-hard-feelings-longsleeve-white-front.png',
    'assets/images/products/no-hard-feelings-longsleeve/no-hard-feelings-longsleeve-white-back.png',
    'assets/images/products/no-hard-feelings-longsleeve/no-hard-feelings-longsleeve-white-side.png',
    'assets/images/products/pantone-tee/pantone-tee-white-front.png',
    'assets/images/products/pantone-tee/pantone-tee-white-back.png',
    'assets/images/products/pantone-tee/pantone-tee-white-side.png',
]

for p in IMAGES:
    path = Path(p)
    print(f'Processing {path.name}...', end=' ', flush=True)
    img = Image.open(path).convert('RGBA')
    out = remove(img)
    out.save(path, optimize=True)
    print('done')

print('\nAll done.')
