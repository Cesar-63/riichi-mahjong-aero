"""Sound track for the scene, made from scratch with numpy: room tone, evening
cicadas (higurashi) and far crows through the windows, tile clacks, kan slams,
pencil, stingers on the calls and a soft piano. Reads salida/eventos.json
(written by the scene) and writes salida/audio.wav (48 kHz, stereo)."""
import json
import wave

import numpy as np

SR = 48000
LEN = 60.0
N = int(SR * LEN)
rng = np.random.default_rng(7)
L = np.zeros(N)
R = np.zeros(N)


def add(sig, t, gain=1.0, pan=0.0):
    """Mix a mono signal at time t (s); pan -1 left .. 1 right."""
    i = int(t * SR)
    if i >= N:
        return
    sig = sig[: N - i]
    gl = np.cos((pan + 1) * np.pi / 4) * gain
    gr = np.sin((pan + 1) * np.pi / 4) * gain
    L[i:i + len(sig)] += sig * gl
    R[i:i + len(sig)] += sig * gr


def env(n, attack=0.002, decay=0.1):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(attack, 1e-5)) * np.exp(-t / decay)


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    # y[n] = (1-a) x[n] + a y[n-1], done with a cumulative trick in blocks
    y = np.empty_like(x)
    acc = 0.0
    b = 1 - a
    for k in range(0, len(x), 4096):
        seg = x[k:k + 4096]
        out = np.empty_like(seg)
        for j, v in enumerate(seg):
            acc = b * v + a * acc
            out[j] = acc
        y[k:k + 4096] = out
    return y


def fft_filter(x, lo, hi):
    """Brick-ish band pass in the frequency domain (fine for noise beds)."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    m = np.ones_like(f)
    if lo:
        m *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
    if hi:
        m *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m, len(x))


def reverb(x, seconds=1.3, mix=0.25, seed=3):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    ir = r.standard_normal(n) * np.exp(-np.arange(n) / SR / (seconds / 5))
    ir = fft_filter(ir, 200, 6000)
    ir /= np.sqrt(np.sum(ir ** 2))
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - mix) + wet * mix


# ------------------------------------------------------------------ sounds
def clack(strength=1.0, seed=0):
    r = np.random.default_rng(seed)
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for f, d, a in [(2400, 0.012, 1), (3700, 0.008, 0.7), (5200, 0.005, 0.5), (1350, 0.02, 0.5)]:
        f *= 1 + (r.random() - 0.5) * 0.12
        s += a * np.sin(2 * np.pi * f * t) * np.exp(-t / d)
    click = r.standard_normal(n) * np.exp(-t / 0.002)
    thump = np.sin(2 * np.pi * 180 * t) * np.exp(-t / 0.015) * 0.6
    return (s * 0.5 + click * 0.35 + thump) * strength * 0.5


def whoosh(dur=0.6, lo=300, hi=3000, gain=0.3, attack=0.12, seed=0):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = fft_filter(r.standard_normal(n), lo, hi)
    x /= np.abs(x).max() + 1e-9
    e = np.minimum(t / attack, 1) * np.exp(-np.maximum(t - attack, 0) / (dur * 0.35))
    return x * e * gain


def kan_slam():
    s = clack(1.6, 11)
    for k in range(3):
        s2 = clack(0.8, 20 + k)
        d = int((0.018 + k * 0.012) * SR)
        s[d:] += s2[: len(s) - d]
    n = len(s)
    t = np.arange(n) / SR
    s += np.sin(2 * np.pi * 95 * t) * np.exp(-t / 0.05) * 0.9
    return s


def pencil(dur, seed=0):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = fft_filter(r.standard_normal(n), 2500, 9000)
    strokes = 0.55 + 0.45 * np.abs(np.sin(2 * np.pi * (6 + 3 * r.random()) * t + r.random() * 3))
    fade = np.minimum(1, t / 0.03) * np.minimum(1, (dur - t) / 0.05)
    return noise * strokes * fade * 0.12


def boom(f0=55, dur=2.2, gain=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f0 * t * (1 - 0.15 * t / dur)) * np.exp(-t / 0.6)
    s += 0.3 * np.sin(2 * np.pi * f0 * 2 * t) * np.exp(-t / 0.3)
    shimmer = fft_filter(rng.standard_normal(n), 5000, 12000) * np.exp(-t / 0.5) * 0.18
    return (s + shimmer) * gain * 0.55


def chime(freqs, dur=3.0, gain=0.3):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for k, f in enumerate(freqs):
        dt = k * 0.06
        tt = np.clip(t - dt, 0, None)
        s += np.sin(2 * np.pi * f * tt) * np.exp(-tt / 1.1) * (t >= dt) * (1 + 0.3 * np.sin(2 * np.pi * 5 * tt))
        s += 0.25 * np.sin(2 * np.pi * f * 2.76 * tt) * np.exp(-tt / 0.3) * (t >= dt)
    return s * gain / len(freqs)


def piano(f, dur=2.5, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for h, a in [(1, 1.0), (2, 0.45), (3, 0.22), (4, 0.12), (5, 0.06)]:
        s += a * np.sin(2 * np.pi * f * h * t * (1 + 0.0004 * h * h)) * np.exp(-t * (0.8 + h * 0.6))
    s *= np.minimum(1, t / 0.004)
    return s * vel * 0.12


def higurashi(dur=3.2, seed=0):
    """The evening cicada: a falling series of bright 'ke-ke-ke'."""
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    rate = 9.0 + r.random() * 1.5
    carrier = 4300 + 300 * r.random()
    f = carrier * (1 - 0.12 * t / dur)
    ph = 2 * np.pi * np.cumsum(f) / SR
    pulses = np.clip(np.sin(2 * np.pi * rate * t), 0, None) ** 3
    shape = np.minimum(1, t / 0.3) * np.exp(-t / (dur * 0.6))
    s = np.sin(ph) * (0.6 + 0.4 * np.sin(ph * 0.5)) * pulses * shape
    return s * 0.08


def crow(seed=0):
    r = np.random.default_rng(seed)
    out = []
    for k in range(2 + int(r.random() * 2)):
        n = int(0.32 * SR)
        t = np.arange(n) / SR
        f0 = 520 + r.random() * 60
        ph = 2 * np.pi * np.cumsum(f0 * (1 - 0.18 * t / 0.32)) / SR
        saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
        s = fft_filter(saw, 700, 2600) * np.sin(np.pi * t / 0.32) ** 0.6
        out.append(s)
        out.append(np.zeros(int((0.18 + r.random() * 0.1) * SR)))
    return np.concatenate(out) * 0.05


# ------------------------------------------------------------------ beds
t_all = np.arange(N) / SR
room = fft_filter(rng.standard_normal(N), 40, 400) * 0.03
wind = fft_filter(rng.standard_normal(N), 150, 1800) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * t_all + 1)) * 0.012
L += room + wind * 1.3
R += room * 0.9 + wind * 0.6

for k, t0 in enumerate([0.8, 4.5, 9.0, 16.5, 22.0, 33.0, 40.0, 46.5, 53.0, 57.0]):
    add(higurashi(3.0 + (k % 3) * 0.6, k), t0, gain=0.9 if t0 < 8 or t0 > 50 else 0.45, pan=-0.75)
for k, t0 in enumerate([2.6, 27.5, 49.0, 55.5]):
    add(crow(k), t0, gain=0.8, pan=-0.6 + 0.2 * (k % 2))

# ------------------------------------------------------------------ events
ev = json.load(open('salida/eventos.json'))['events']
for k, e in enumerate(ev):
    kind, t0 = e['kind'], e['t']
    if kind == 'clack':
        add(clack(1.0, k), t0 - 0.01, pan=0.1)
    elif kind == 'flip':
        add(clack(0.6, k), t0 - 0.01, pan=0.25)
    elif kind == 'kan':
        add(kan_slam(), t0 - 0.01, pan=0.15)
    elif kind == 'reveal':
        for j in range(5):
            add(clack(0.9, 100 + j), t0 - 0.24 + j * 0.05, pan=-0.1 + j * 0.05)
    elif kind == 'write':
        add(pencil(e['dur'], k), t0, gain=1.0, pan=-0.2)
    elif kind == 'call':
        add(boom(55, 2.0, 0.9), t0 - 0.05)
        add(chime([880, 1320], 1.6, 0.25), t0, pan=0.2)
    elif kind == 'aura':  # a tile lifted by the player's aura: soft shimmer, pitched by who it is
        base = [1568, 2093, 2637] if e.get('who') == 'K' else [1760, 2217, 2960]
        add(chime(base, 1.2, 0.07), t0, pan=0.2 if e.get('who') == 'K' else -0.2)
        add(whoosh(0.7, 1500, 6000, 0.08, seed=k), t0, pan=0.1)
    elif kind == 'slam':  # tsumo: the tile slammed on the felt, a gust of air
        add(kan_slam() * 1.4, t0 - 0.005, pan=0.0)
        add(boom(62, 1.2, 1.1), t0)
        add(whoosh(0.9, 200, 2500, 0.45, attack=0.01, seed=k), t0)
    elif kind == 'win':
        add(boom(41, 3.5, 1.4), t0 - 0.05)
        add(chime([587.3, 740, 880, 1174.7, 1480], 4.0, 0.6), t0 + 0.05)
# a couple of extra tiles being straightened in the opening
for k, t0 in enumerate([7.4, 8.9, 11.7]):
    add(clack(0.5, 300 + k), t0, pan=-0.3)
# the circle round the 0 and the silence after it
add(boom(49, 3.0, 0.7), 44.55)

# ------------------------------------------------------------------ music
NOTE = lambda m: 440 * 2 ** ((m - 69) / 12)
music = np.zeros(N)


def mput(sig, t0, gain=1.0):
    i = int(t0 * SR)
    sig = sig[: N - i]
    music[i:i + len(sig)] += sig * gain


chords = [[50, 57, 61, 64, 69], [47, 54, 57, 62, 66], [43, 50, 54, 57, 62], [45, 52, 57, 61, 64]]  # Dmaj9-ish, Bm7, Gmaj7, A
melody = [(0, 78), (1.5, 76), (2.25, 74), (3, 73), (4.5, 71), (6, 74), (7.5, 73), (8.25, 71), (9, 69), (10.5, 73)]
beat = 0.5


def phrase(t0, bars=4, gain=1.0, with_melody=True):
    for b in range(bars):
        c = chords[b % 4]
        tb = t0 + b * 3.0
        for k, m in enumerate(c):
            mput(piano(NOTE(m), 3.2, 0.7 if k else 1.0), tb + k * beat * 0.5, gain)
        mput(piano(NOTE(c[0] - 12), 3.5, 0.8), tb, gain)
    if with_melody:
        for dt, m in melody:
            mput(piano(NOTE(m), 2.0, 0.9), t0 + dt, gain * 0.9)


phrase(0.6, 4, 0.9)            # opening, until the draw
mput(piano(NOTE(50), 4, 0.6), 12.6, 0.6)
# under the notebook: sparse high notes
for k, m in enumerate([81, 78, 76, 73, 74]):
    mput(piano(NOTE(m), 2.2, 0.5), 38.0 + k * 1.4, 0.7)
phrase(47.6, 4, 0.85)          # the ending
mput(piano(NOTE(62), 5, 0.9), 59.6, 0.0)
music = reverb(music, 2.2, 0.35)
music *= np.clip(np.where(t_all > 59.0, (60 - t_all) / 1.0, 1), 0, 1)
L += music * 0.9
R += music * 0.9

# ------------------------------------------------------------------ master
Ls, Rs = reverb(L, 0.9, 0.16, 1), reverb(R, 0.9, 0.16, 2)
fade_in = np.clip(t_all / 1.0, 0, 1)
fade_out = np.clip((60 - t_all) / 0.8, 0, 1)
Ls *= fade_in * fade_out
Rs *= fade_in * fade_out
rms = np.sqrt((Ls ** 2 + Rs ** 2).mean() / 2)
Ls, Rs = Ls / rms * 0.09, Rs / rms * 0.09
Ls, Rs = np.tanh(Ls * 1.6) / 1.6 * 1.1, np.tanh(Rs * 1.6) / 1.6 * 1.1  # soft limiter
peak = max(np.abs(Ls).max(), np.abs(Rs).max())
Ls, Rs = Ls / max(peak, 0.95) * 0.95, Rs / max(peak, 0.95) * 0.95
pcm = (np.stack([Ls, Rs], 1) * 32767).astype('<i2')
with wave.open('salida/audio.wav', 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('salida/audio.wav', pcm.shape)
