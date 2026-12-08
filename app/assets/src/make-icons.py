# the owner's logo (a dark squircle with a peeling lined sheet, on a white backdrop with a soft shadow)
# -> every app icon. The artwork is used as is: only cropped, masked and resized, never redrawn.
#   python app/assets/src/make-icons.py app/assets/src/logo.png [--green]
# --green: the same artwork in green shades (owner, 8 Dec): every grey is mapped by its lightness onto a
# green ramp, so the cover, the rim, the sheet, its lines and the curl keep their exact light and shade.
import sys
from PIL import Image, ImageDraw

SRC = sys.argv[1]
OUT = 'app/assets/'
RADIUS = 0.262   # measured: the corner arc meets the diagonal 34 px in on a 446 px squircle
im = Image.open(SRC).convert('RGB')
W, H = im.size
px = im.load()
lum = lambda x, y: sum(px[x, y]) / 3

# 1) Find the squircle's real edges (the soft shadow around it is grey, the body is near black,
#    the sheet is light grey against a white backdrop).
dark = [(x, y) for y in range(0, H, 2) for x in range(0, W, 2) if lum(x, y) < 90]
xs = [p[0] for p in dark]; ys = [p[1] for p in dark]
cx, cy = (min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2
span = max(xs) - min(xs)
left = next(x for x in range(W) if lum(x, cy + span // 4) < 100)
bottom = next(y for y in range(H - 1, -1, -1) if lum(cx, y) < 100)
right = next(x for x in range(W - 1, -1, -1) if lum(x, bottom - span // 5) < 100)
top = next(y for y in range(H) if lum(cx + span // 6, y) < 225)
box = (left, top, right + 1, bottom + 1)
sq = im.crop(box)

GREEN_RAMP = [(0, (3, 30, 20)), (34, (9, 58, 39)), (60, (18, 92, 61)), (120, (62, 140, 102)),
              (200, (205, 231, 216)), (230, (226, 242, 233)), (255, (246, 251, 248))]
def to_green(img):
    lut = []
    for ch in range(3):
        for v in range(256):
            for (a, ca), (b, cb) in zip(GREEN_RAMP, GREEN_RAMP[1:]):
                if a <= v <= b:
                    t = (v - a) / (b - a) if b > a else 0
                    lut.append(round(ca[ch] + (cb[ch] - ca[ch]) * t)); break
    gray = img.convert('L')
    return Image.merge('RGB', [gray.point(lut[i * 256:(i + 1) * 256]) for i in range(3)])
if '--green' in sys.argv:
    sq = to_green(sq)

def mask(n, ss=4):
    big = Image.new('L', (n * ss, n * ss), 0)
    i = (n * 0.004 + 0.5) * ss   # a hair inside the edge, so no backdrop pixel survives
    ImageDraw.Draw(big).rounded_rectangle((i, i, n * ss - 1 - i, n * ss - 1 - i), radius=RADIUS * n * ss, fill=255)
    return big.resize((n, n), Image.LANCZOS)

def masked(n):
    art = sq.resize((n, n), Image.LANCZOS).convert('RGBA')
    art.putalpha(mask(n))
    return art

def full_bleed(n):
    # For iOS and Android masks: the corners outside the squircle take the colour found by walking
    # in along the diagonal to the artwork, so no white or empty corner ever shows.
    art = sq.resize((n, n), Image.LANCZOS)
    m = mask(n)
    a, mp, out = art.load(), m.load(), art.copy()
    o = out.load()
    for y in range(n):
        for x in range(n):
            if mp[x, y] == 255:
                continue
            sx = 1 if x < n / 2 else -1
            sy = 1 if y < n / 2 else -1
            tx, ty = x, y
            while 0 <= tx < n and 0 <= ty < n and mp[tx, ty] < 255:
                tx += sx; ty += sy
            tx = min(max(tx, 0), n - 1); ty = min(max(ty, 0), n - 1)
            o[x, y] = a[tx, ty]
    return out

masked(512).save(OUT + 'icon-512.png', optimize=True)
masked(192).save(OUT + 'icon-192.png', optimize=True)
masked(32).save(OUT + 'favicon-32.png', optimize=True)
full_bleed(180).save(OUT + 'apple-touch-icon.png', optimize=True)
full_bleed(512).save(OUT + 'icon-maskable-512.png', optimize=True)
masked(1024).save(OUT + 'src/logo-clean-1024.png', optimize=True)
print('squircle box', box)
