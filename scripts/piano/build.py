# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Builds src/vendor/piano-salamander.js from the Salamander Grand Piano recordings.

Usage: python scripts/piano/build.py <folder>   (after pip install -r scripts/piano/requirements.txt)

The recordings (about 120 MB) are downloaded into <folder>, or used from there.

The app plays the piano as loudly as its music asks whichever recording it uses, so a
softly struck string would sound muffled at that loudness. The recordings are therefore
of medium to very hard playing, with treble added. Most of their sound is between
500 and 1000 Hz, which can seem tinny, so that range is turned down and the rest up.
"""
import base64
import io
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import soundfile as sf
from scipy.signal import lfilter, resample_poly

SOURCE = "https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/3382bf9496bba2486f5ab0de55a264d1dfc38404/Samples/"
OUT = pathlib.Path(__file__).resolve().parents[2] / "src/vendor/piano-salamander.js"

# How hard the key was struck, of 1 to 16, softest first. src/audio-sampler.js chooses between them.
LAYERS = (8, 12, 16)
# Every third semitone was recorded, and each recording serves the notes either side.
PITCHES = range(30, 97, 3)
NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")

RATE = 44100
SHELF_DB, SHELF_HZ = 7, 1800
# The balance of low, middle and high, chosen by ear: dB at each frequency, applied after the shelf.
BALANCE = {150: 4, 350: 3, 700: -5, 1400: 1, 2800: 6, 6000: 10}
FADE_SECS = 0.4
PEAK = 0.97
# soundfile's scale from 0 (320 kbps) to 1; this gives about 57 kbps for one channel.
MP3_COMPRESSION = 0.9

# Loudness in dB at middle C, and its change with each semitone up: the trend of the FluidR3
# piano, which the orchestral instruments' levels in src/audio-sampler.js were set against.
MIDDLE_C_DB, DB_PER_SEMITONE = -14.9, -0.026


def seconds(pitch):
    return 5.5 if pitch < 60 else 4.5 if pitch < 78 else 3


def recording(folder, pitch, layer):
    name = f"{NAMES[pitch % 12]}{pitch // 12 - 1}v{layer}.flac"
    path = folder / name
    if not path.exists():
        with urllib.request.urlopen(SOURCE + urllib.parse.quote(name), timeout=60) as response:
            path.write_bytes(response.read())
    sound, rate = sf.read(path, always_2d=True)
    common = math.gcd(RATE, rate)
    return resample_poly(sound[:, 0], RATE // common, rate // common)


def onset(sound):
    return int(np.argmax(abs(sound) > abs(sound).max() * 0.02))


def k_weighted(sound):
    """The ear's sensitivity, by the two filters of ITU-R BS.1770."""
    k, q = math.tan(math.pi * 1681.974450955533 / RATE), 0.7071752369554196
    high = 10 ** (3.999843853973347 / 20)
    band, a0 = high ** 0.4996667741545416, 1 + k / q + k * k
    sound = lfilter([(high + band * k / q + k * k) / a0, 2 * (k * k - high) / a0, (high - band * k / q + k * k) / a0],
                    [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], sound)
    k, q = math.tan(math.pi * 38.13547087602444 / RATE), 0.5003270373238773
    a0 = 1 + k / q + k * k
    return lfilter([1, -2, 1], [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], sound)


def loudness(sound):
    start = onset(sound)
    return math.sqrt((k_weighted(sound)[start:start + int(0.8 * RATE)] ** 2).mean())


def add_treble(sound):
    """A high shelf, from Robert Bristow-Johnson's Audio EQ Cookbook."""
    a, w = 10 ** (SHELF_DB / 40), 2 * math.pi * SHELF_HZ / RATE
    c, s = math.cos(w), math.sqrt(2 * a) * math.sin(w)
    b = [a * ((a + 1) + (a - 1) * c + s), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - s)]
    d = [(a + 1) - (a - 1) * c + s, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - s]
    return lfilter(np.array(b) / d[0], np.array(d) / d[0], sound)


def balance(sound):
    n = 2 * len(sound)
    frequencies = np.maximum(np.fft.rfftfreq(n, 1 / RATE), 1)
    gains = np.interp(np.log(frequencies), np.log(list(BALANCE)), list(BALANCE.values()))
    return np.fft.irfft(np.fft.rfft(sound, n) * 10 ** (gains / 20), n)[:len(sound)]


def prepare(folder, pitch, layer):
    sound = recording(folder, pitch, layer)
    start = max(0, onset(sound) - int(0.003 * RATE))
    sound = sound[start:start + int(seconds(pitch) * RATE)]
    fade = int(FADE_SECS * RATE)
    sound[-fade:] *= np.linspace(1, 0, fade) ** 2
    rise = int(0.001 * RATE)
    sound[:rise] *= np.linspace(0, 1, rise)
    sound = balance(add_treble(sound))
    wanted = 10 ** ((MIDDLE_C_DB + DB_PER_SEMITONE * (pitch - 60)) / 20)
    return sound * wanted / loudness(sound)


def zone(pitch, sound):
    mp3 = io.BytesIO()
    sf.write(mp3, sound, RATE, format="MP3", subtype="MPEG_LAYER_III", compression_level=MP3_COMPRESSION, bitrate_mode="CONSTANT")
    return {
        "originalPitch": pitch * 100, "coarseTune": 0, "fineTune": 0,
        "keyRangeLow": 0 if pitch == PITCHES[0] else pitch - 1,
        "keyRangeHigh": 127 if pitch == PITCHES[-1] else pitch + 1,
        "loopStart": 0, "loopEnd": 0, "sampleRate": RATE, "ahdsr": False,
        "file": base64.b64encode(mp3.getvalue()).decode(),
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    strikes = [(pitch, layer) for layer in LAYERS for pitch in PITCHES]
    with ThreadPoolExecutor(8) as pool:
        sounds = list(pool.map(lambda s: prepare(folder, *s), strikes))
    scale = PEAK / max(abs(sound).max() for sound in sounds)
    layers = [{"zones": [zone(p, s * scale) for (p, l), s in zip(strikes, sounds) if l == layer]} for layer in LAYERS]
    OUT.write_text(
        "// SPDX-FileCopyrightText: Alexander Holm\n"
        "// SPDX-License-Identifier: CC-BY-3.0\n"
        "// Salamander Grand Piano V3, adapted by scripts/piano/build.py. See THIRD_PARTY_NOTICES.md.\n"
        "var _piano_salamander=" + json.dumps({"level": round(1 / scale, 2), "layers": layers}, separators=(",", ":")) + ";\n")
    print(f"{OUT.name}: {OUT.stat().st_size / 1e6:.2f} MB")


main()
