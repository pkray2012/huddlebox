"""Turns Blender's pictures into the files a game ships (pip install pillow).

python tools/scenery/webp.py <picture.png> <out.webp>          a picture
python tools/scenery/webp.py --mask <mask.png> <out.webp>      white where the mask is white, see-through elsewhere
"""
import sys
from PIL import Image

args = [a for a in sys.argv[1:] if a != '--mask']
img = Image.open(args[0])
if '--mask' in sys.argv:
    mask = img.convert('L')
    img = Image.new('RGBA', mask.size, 'white')
    img.putalpha(mask)
    img.save(args[1], lossless=True, method=6, exact=True)
else:
    img.convert('RGB').save(args[1], quality=88, method=6)
