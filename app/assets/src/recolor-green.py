# Turns the blue in the 3D objects green to match the green theme (owner, 8 Dec): only bluish pixels
# change hue; the orange accents, the whites and the light and shade stay exactly as generated.
#   python app/assets/src/recolor-green.py app/assets/obj-*.webp
import sys
from PIL import Image

SHIFT = -47          # PIL hue units (0-255): royal blue ~160 -> the dashboard's emerald ~113 (#0a7a55)
DARKEN = 0.46        # the stronger the colour, the deeper it goes, so blue's brightness doesn't turn neon
for path in sys.argv[1:]:
    im = Image.open(path).convert('RGBA')
    alpha = im.getchannel('A')
    h, s, v = im.convert('RGB').convert('HSV').split()
    hp, sp, vp = h.load(), s.load(), v.load()
    for y in range(im.height):
        for x in range(im.width):
            if 125 <= hp[x, y] <= 195 and sp[x, y] > 18:
                hp[x, y] = (hp[x, y] + SHIFT) % 256
                vp[x, y] = round(vp[x, y] * (1 - DARKEN * sp[x, y] / 255))
    out = Image.merge('HSV', (h, s, v)).convert('RGB')
    out.putalpha(alpha)
    out.save(path, 'WEBP', quality=86, method=6)
    print('green:', path)
