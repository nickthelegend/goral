#!/usr/bin/env python3
"""Mixes the music bed for the Goral film: EQ, then ducking under the voice.

Measured on Nov 29 2026, the raw MusicGen bed had about 15 dB more energy under 150 Hz than in the mids, with
-17.6 dB RMS of sub-40 Hz rumble that phones and laptops can't play. Whisper heard no vocal-like content in it,
only its usual "So" on silence. So:
  1. high-pass at 45 Hz (drops the rumble), shelf -7 dB under 140 Hz, +2 dB around 3 kHz for air;
  2. a voice track built from index.html's <audio id="voNN"> placements (start, file);
  3. the bed ducks under that voice with sidechaincompress, so it can sit louder between lines.
Writes assets/music/bed-mix.wav and prints the band levels before and after.
Usage: python3 scripts/mix-bed.py   (from film/)
Copyright (c) 2026 Nivesh Gajengi. MIT License."""
import re
import subprocess
from pathlib import Path

FILM = Path(__file__).resolve().parent.parent
html = (FILM / "index.html").read_text()
dur = float(re.search(r'id="root"[^>]*data-duration="([\d.]+)"', html).group(1))
voices = [(float(m.group(2)), m.group(1)) for m in re.finditer(r'<audio id="vo\d+"[^>]*?src="([^"]+)"[^>]*?data-start="([\d.]+)"', html)]
assert voices, "no voice clips found in index.html"

inputs = ["-i", str(FILM / "assets/music/bed-long.wav")]
for _, src in voices:
    inputs += ["-i", str(FILM / src)]
parts = []
for i, (start, _) in enumerate(voices, start=1):
    ms = int(start * 1000)
    parts.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms}[v{i}]")
mix = "".join(f"[v{i}]" for i in range(1, len(voices) + 1))
parts.append(f"{mix}amix=inputs={len(voices)}:normalize=0,apad,atrim=0:{dur}[vox]")
parts.append("[0:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=45:poles=2,lowshelf=f=140:g=-7,equalizer=f=3000:t=q:w=1:g=2,atrim=0:" + str(dur) + "[eq]")
parts.append("[vox]asplit=2[sc][vo]")
parts.append("[eq][sc]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=450:makeup=1[duck]")
parts.append("[vo]anullsink")
out = FILM / "assets/music/bed-mix.wav"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(parts), "-map", "[duck]", "-c:a", "pcm_s16le", str(out)], check=True)


def band(path, f):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", f + ",astats=metadata=0", "-f", "null", "-"], capture_output=True, text=True)
    lines = [l for l in r.stderr.splitlines() if "RMS level dB" in l]
    return lines[-1].split()[-1] if lines else "?"


for name, f in [("<40 Hz", "lowpass=f=40"), ("40-150", "highpass=f=40,lowpass=f=150"), ("150-800", "highpass=f=150,lowpass=f=800"), ("800-3k", "highpass=f=800,lowpass=f=3000"), (">3k", "highpass=f=3000")]:
    print(f"{name:8} raw {band(FILM / 'assets/music/bed.wav', f):>8} dB   mixed {band(out, f):>8} dB")
print(f"wrote {out} ({len(voices)} voice clips as the sidechain, {dur} s)")
