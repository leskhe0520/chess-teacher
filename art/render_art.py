#!/usr/bin/env python3
"""체스 말·판 그림을 만든다. 결과: ../js/art.js (webp data URI)
  말: pieces.c (레이마칭 3D 렌더 — 회양목 백, 흑단 흑) → 200×268, 4×4 슈퍼샘플
  판: 단풍나무(밝은 칸)·호두나무(어두운 칸) 나뭇결 1024×1024"""
import base64, io, json, pathlib, subprocess, numpy as np, cv2
from PIL import Image
HERE = pathlib.Path(__file__).parent
W, H, SS = 200, 268, 4

def uri(im, q):
    b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, alpha_quality=92); return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()

# ── 말 ──
subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-o', '/tmp/pieces', str(HERE / 'pieces.c'), '-lm'], check=True)
pieces, shadows = {}, {}
sheet = Image.new('RGBA', (W * 6, H * 2), (0, 0, 0, 0))
for j, c in enumerate('wb'):
    for i, p in enumerate('pnbrqk'):
        subprocess.run(['/tmp/pieces', p, c, str(W), str(H), str(SS), '/tmp/piece.raw', '34'], check=True)
        im = Image.fromarray(np.fromfile('/tmp/piece.raw', np.uint8).reshape(H, W, 4), 'RGBA')
        sh = np.fromfile('/tmp/piece.raw.sh', np.uint8).reshape(H, W)
        pieces[c + p] = uri(im, 88)
        if c == 'w':   # 그림자는 모양만 같으면 되므로 백 것 하나만
            shadows[p] = uri(Image.fromarray(np.dstack([np.zeros((H, W, 3), np.uint8), sh]), 'RGBA'), 70)
        both = Image.fromarray(np.dstack([np.zeros((H, W, 3), np.uint8), sh]), 'RGBA'); both.alpha_composite(im)
        sheet.alpha_composite(both, (i * W, j * H))
sheet.save(HERE / 'preview-pieces.png')

# ── 판 ──
def noise(h, w, fy, fx, oct=4, seed=0):
    r = np.random.default_rng(seed); o = np.zeros((h, w), np.float32); a = 1; t = 0
    for i in range(oct):
        g = r.random((max(2, int(fy * 2 ** i)) + 3, max(2, int(fx * 2 ** i)) + 3)).astype(np.float32)
        o += a * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC); t += a; a *= .5
    return o / t
def mix(a, b, t): t = t[..., None]; return a * (1 - t) + b * t
def col(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32) ** 2.2
def wood(h, w, lo, mid, hi, scale, seed, warp=.5, fibk=.24, ringk=.5, porek=.18):
    x = np.linspace(0, scale, w, dtype=np.float32)[None].repeat(h, 0)
    u = x + warp * (noise(h, w, 1.3, 2.2, 3, seed) - .5) * 3
    ring = (.5 + .5 * np.sin(u * 6.283 + 2.2 * noise(h, w, 1, scale * 1.2, 2, seed + 1) * 6)) ** 1.7
    fib = noise(h, w, 5, w / 5, 2, seed + 2); pore = noise(h, w, h / 60, w / 2.2, 1, seed + 3)
    c = mix(np.broadcast_to(col(mid), (h, w, 3)), np.broadcast_to(col(hi), (h, w, 3)), np.clip(noise(h, w, 2, 4, 3, seed + 4) * 1.5 - .3, 0, 1))
    c = mix(c, np.broadcast_to(col(lo), (h, w, 3)), ring * ringk)
    return c * (1 - fibk / 2 + fibk * fib)[..., None] * (1 - porek * np.clip((pore - .72) * 5, 0, 1))[..., None]
def srgb(a): return (np.clip(a, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)

N = 1024; q = N // 8
img = np.zeros((N, N, 3), np.float32)
for r in range(8):
    for f in range(8):
        light = (r + f) % 2 == 0
        seed = r * 8 + f
        if light: t = wood(q, q * 3, '#dcbd8c', '#efd9ad', '#f7e6c4', 1.6, 100 + seed, .25, .06, .30, .04)   # 단풍나무
        else: t = wood(q, q * 3, '#5d3519', '#8a5a33', '#a06d43', 2.0, 300 + seed, .35, .10, .45, .12)        # 호두나무
        off = (seed * 37) % (q * 2); t = t[:, off:off + q]
        if (r + f) % 2: t = t.transpose(1, 0, 2)                                                  # 칸마다 결 방향 교차
        img[r * q:(r + 1) * q, f * q:(f + 1) * q] = t
# 칸 사이 가는 홈 + 살짝 볼록한 마감 + 비네팅
y, x = np.mgrid[0:N, 0:N].astype(np.float32)
gx = np.minimum(x % q, q - x % q); gy = np.minimum(y % q, q - y % q); g = np.minimum(gx, gy)
img *= (1 - .22 * np.exp(-(g / 1.2) ** 2))[..., None]
img *= (1 + .05 * np.exp(-((g - 3) / 2) ** 2))[..., None]
img *= (1 - .10 * (((x - N / 2) / N) ** 2 + ((y - N / 2) / N) ** 2) * 2)[..., None]
# 바니시 광택 (왼쪽 위에서 오는 은은한 빛)
img += (.035 * np.exp(-(((x - 300) / 520) ** 2 + ((y - 250) / 420) ** 2)))[..., None]
board = Image.fromarray(srgb(img), 'RGB')
board.save(HERE / 'preview-board.png')

art = {'pieces': pieces, 'shadows': shadows, 'board': uri(board, 82), 'aspect': H / W, 'top': .98 / 1.34}
(HERE.parent / 'js' / 'art.js').write_text('// art/render_art.py로 만든 그림 (손으로 고치지 말 것)\nexport default ' + json.dumps(art) + ';\n')
print('pieces KB', sum(len(v) for v in pieces.values()) // 1024, 'shadows KB', sum(len(v) for v in shadows.values()) // 1024, 'board KB', len(art['board']) // 1024)
