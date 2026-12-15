# Paints closed-eye texture variants by drawing in the straight-on face render and
# writing each drawn pixel back to the texel it samples (decoded from the UV probe passes).
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage

N = 2048
# Per character: screen-space eye ellipses (cx, cy, rx, ry) in the 1280x720 probe render,
# the y (relative, -1..1) of the closed lid line, lash colour.
EYES = {  # chibi faces, probe: FY=0.15 DIST=0.85 FOV=22 node uvprobe.mjs
    'kaika':   dict(eyes=[(385, 488, 162, 130), (925, 492, 162, 130)], lid=0.25, lw=6.0, lash=(52, 30, 28), smile=False),
    'shizuka': dict(eyes=[(318, 497, 142, 108), (937, 500, 138, 108)], lid=0.15, lw=6.0, lash=(44, 40, 58), smile=False, texclean=40),
}

def decode(c):
    co = np.asarray(Image.open(f'caras/{c}_coarse.png').convert('RGB')).astype(np.float64) / 255
    fi = np.asarray(Image.open(f'caras/{c}_fine.png').convert('RGB')).astype(np.float64) / 255
    out = []
    for ch in (0, 1):
        k = np.round(co[..., ch] * 16 - fi[..., ch])
        out.append(np.clip((k + fi[..., ch]) / 16, 0, 0.99999))
    return np.stack(out, -1)  # H, W, (u, v)

def paint(c, mode):
    cfg = EYES[c]
    uv = decode(c)
    tex = np.asarray(Image.open(f'caras/{c}_tex0.png').convert('RGB')).astype(np.float64)
    H, W = uv.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    skins = []
    acc = np.zeros((N, N, 3)); wsum = np.zeros((N, N)); touched = np.zeros((N, N), bool)
    for (cx, cy, rx, ry) in cfg['eyes']:
        nx = (xx - cx) / rx; ny = (yy - cy) / ry
        r = np.sqrt(nx ** 2 + ny ** 2)
        inside = r < 1.0
        tx = (uv[..., 0] * N).astype(int); ty = (uv[..., 1] * N).astype(int)
        # keep only pixels whose texels belong to the main texel clusters of this eye (drops hair strands in front)
        m = np.zeros((N, N), bool); m[ty[inside], tx[inside]] = True
        lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=4))
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep_labels = [i + 1 for i, s in enumerate(sizes) if s > cfg.get('keep', 0.12) * sizes.max()]
        texcol = tex[ty, tx]
        lum = texcol.mean(-1)
        # skin: texels sampled by a ring below/around the eye, bright and not too saturated
        ring = (r > 1.05) & (r < 1.45) & (ny > 0.2)
        cand = texcol[ring & (lum > 150)]
        skin = np.median(cand, 0) if len(cand) > 20 else np.array([240, 205, 185.])
        skins.append(skin)
        print(c, (cx, cy), 'clusters', n, 'kept', len(keep_labels), 'skin', skin.round())
        ok = inside & np.isin(lab[ty, tx], keep_labels)
        # target colour per pixel
        if mode == 'closed':
            lid_y = cfg['lid'] + 0.18 * nx ** 2          # lid curve, ends drop slightly
            d = (ny - lid_y) * ry                          # px from the lid line
            lash = np.clip(1 - (np.abs(d) - cfg.get('lw', 3.5)) / 2.5, 0, 1) * (np.abs(nx) < 0.97)
            lash *= np.clip((1 - np.abs(nx)) * 6, 0, 1) ** 0.5
            # thicker outer corner flick
            col = skin[None, :] * (1 - lash[..., None]) + np.array(cfg['lash'])[None, :] * lash[..., None]
            col = col.reshape(H, W, 3)
            # a hint of crease shadow just above the lid
            sh = np.clip(1 - np.abs(d + 9) / 6, 0, 1) * 0.10
            col = col * (1 - sh[..., None])
        else:  # 'smile': ^ ^ arcs
            arc = cfg['lid'] - 0.55 * (1 - nx ** 2)
            d = (ny - arc) * ry
            lash = np.clip(1 - (np.abs(d) - cfg.get('lw', 3.5)) / 2.5, 0, 1) * (np.abs(nx) < 0.85)
            col = skin[None, None, :] * (1 - lash[..., None]) + np.array(cfg['lash'])[None, None, :] * lash[..., None]
        # feather the edge into the original texture
        a = np.clip((1 - r) / 0.12, 0, 1)
        orig = texcol
        final = orig * (1 - a[..., None]) + col * a[..., None]
        sel = ok
        np.add.at(acc, (ty[sel], tx[sel]), final[sel])
        np.add.at(wsum, (ty[sel], tx[sel]), 1)
        touched[ty[sel], tx[sel]] = True
    skin_all = np.mean(skins, 0)
    out = tex.copy()
    out[touched] = acc[touched] / wsum[touched][:, None]
    # leftover iris/eye-white texels next to the painted area (not seen by the probe): bluish or greenish -> skin
    near = ndimage.binary_dilation(touched, iterations=14) & ~touched
    r_, g_, b_ = tex[..., 0], tex[..., 1], tex[..., 2]
    # bluish/greenish (iris) or white, unsaturated (eye white) texels
    odd = near & ((b_ > r_ + 4) | (g_ > r_ + 8) | ((tex.mean(-1) > 215) & (b_ > r_ - 12)))
    out[odd] = skin_all
    print('cleaned', int(odd.sum()))
    # texture-space cleanup around each iris island: leftover eye white and eye outline -> skin (keeps the new lid line)
    if cfg.get('texclean') and mode == 'closed':
        iris = (tex[..., 2] > tex[..., 0] + 40) & (tex[..., 2] > 120)
        lab, n = ndimage.label(ndimage.binary_dilation(iris, iterations=3))
        sizes = ndimage.sum(iris, lab, range(1, n + 1))
        lash = np.array(cfg['lash'], float)
        newline = touched & (np.abs(out - lash).sum(-1) < 120)
        for i in np.nonzero(sizes > 300)[0]:
            ys, xs = np.nonzero(lab == i + 1)
            pad = cfg['texclean']
            y0, y1, x0, x1 = max(ys.min() - pad, 0), ys.max() + pad, max(xs.min() - pad, 0), xs.max() + pad
            reg = out[y0:y1, x0:x1]; org = tex[y0:y1, x0:x1]
            lum = org.mean(-1); sat = org.max(-1) - org.min(-1)
            eye = ((org[..., 2] > org[..., 0] + 4) | ((lum > 215) & (sat < 30)) | ((lum < 120) & (org[..., 2] >= org[..., 0] - 10)))
            eye &= ~newline[y0:y1, x0:x1]
            reg[eye] = skin_all
            print('texclean', i, int(eye.sum()))
    # fill texel holes inside the touched area (screen undersampling) from neighbours
    hole = ndimage.binary_closing(touched, iterations=3) & ~touched
    if hole.any():
        filled = out.copy()
        for _ in range(4):
            blur = np.stack([ndimage.uniform_filter(np.where(touched, filled[..., i], 0), 3) for i in range(3)], -1)
            cnt = ndimage.uniform_filter(touched.astype(float), 3)
            fill = hole & (cnt > 0)
            filled[fill] = blur[fill] / cnt[fill][:, None]
            touched = touched | fill; hole = hole & ~fill
        out = filled
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(f'escena/modelos/{c}_{mode}.png')
    print('saved', c, mode)

for c in (sys.argv[1:] or EYES):
    paint(c, 'closed')
    if c == 'kaika':
        paint(c, 'smile')
