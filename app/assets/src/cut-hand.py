# Cuts the owner's hand photo (pure white backdrop) into a transparent webp for the folder hero.
#   python app/assets/src/cut-hand.py app/assets/src/hand-original.jpg app/assets/hand.webp
# 1) Background = near-white, low-colour pixels: everything connected to the border, plus any enclosed
#    white pocket (between fingers) bigger than a few pixels. Pale skin is never that white and grey-free.
# 2) Edge: the hard mask is shrunk 1 px and softened; edge pixels take the colour of the skin just inside
#    (normalised blur), so no white halo and no dark outline on a dark card.
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W, _ = rgb.shape
mn, mx = rgb.min(axis=2), rgb.max(axis=2)
whiteish = (mn > 228) & ((mx - mn) < 16)

# connected components of white pixels; keep border-touching ones and pockets > 12 px
bg = np.zeros((H, W), bool)
seen = np.zeros((H, W), bool)
for sy in range(H):
    for sx in range(W):
        if not whiteish[sy, sx] or seen[sy, sx]:
            continue
        comp, q, border = [], deque([(sy, sx)]), False
        seen[sy, sx] = True
        while q:
            y, x = q.popleft(); comp.append((y, x))
            if y in (0, H - 1) or x in (0, W - 1): border = True
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < H and 0 <= nx < W and whiteish[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True; q.append((ny, nx))
        if border or len(comp) > 2:
            ys, xs = zip(*comp); bg[list(ys), list(xs)] = True

hand = Image.fromarray((~bg * 255).astype(np.uint8))
alpha = hand.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.9))
a = np.asarray(alpha).astype(np.float32) / 255

# inner colour: normalised blur of the hand pixels that are well inside the mask
inner = np.asarray(hand.filter(ImageFilter.MinFilter(7))).astype(np.float32) / 255
def blur(arr, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2); k /= k.sum()
    tmp = np.apply_along_axis(lambda v: np.convolve(v, k, mode='same'), 1, arr.astype(np.float32))
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode='same'), 0, tmp)
num = np.stack([blur(rgb[..., c] * inner, 3) for c in range(3)], axis=2)
den = blur(inner, 3)[..., None]
fill = np.where(den > 1e-3, num / np.maximum(den, 1e-3), rgb)
edge = (a < 0.999)[..., None] | (np.asarray(hand.filter(ImageFilter.MinFilter(5))) < 255)[..., None]
col = np.where(edge, fill, rgb)

outarr = np.dstack([np.clip(col, 0, 255), a * 255]).astype(np.uint8)
img = Image.fromarray(outarr, 'RGBA')
bbox = img.getbbox()
img = img.crop(bbox)
print('source', W, H, 'hand bbox', bbox, '->', img.size)
img.save(out, 'WEBP', quality=90, method=6)
