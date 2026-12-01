#!/usr/bin/env python3
"""
VidGen 3D — Pure-Python Foley, Adaptive Underscore & Loudness Mastering Engine.

Dependencies: Python 3.12 stdlib + numpy + scipy + system ffmpeg ONLY.
Zero pydub / soundfile / librosa.

Synthesizes deterministic Foley cues + multi-act procedural underscore with
automatic VO sidechain ducking and punchline mute windows, then masters to
-14.0 LUFS (broadcast) or -11.0 LUFS (mobile-hot) via two-pass ffmpeg loudnorm.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any

np: Any = None
signal: Any = None


def _ensure_dsp() -> None:
    global np, signal
    if np is None:
        import numpy as _np
        from scipy import signal as _signal
        np = _np
        signal = _signal


PROFILES: dict[str, dict[str, float]] = {
    "broadcast": {"I": -14.0, "LRA": 2.5, "TP": -1.0},
    "mobile-hot": {"I": -11.0, "LRA": 3.0, "TP": -1.0},
}

DEFAULT_CUE_DURATIONS: dict[str, float] = {
    "whip_whoosh": 0.34,
    "metal_clang": 0.58,
    "spark_crackle": 0.65,
    "wood_thud": 0.26,
    "comic_pop": 0.16,
    "cash_ching": 0.68,
    "hologram_hum": 1.80,
    "bass_impact": 0.78,
    "riser": 1.50,
    "crowd_murmur": 2.00,
    "footstep": 0.14,
    "paper_rustle": 0.42,
    "phone_ping": 0.36,
    "racket_hit": 0.22,
    "door_creak": 0.72,
    "sparkle_chime": 0.65,
}

AMBIENCE_STYLES = (
    "city_street",
    "tropical_beach",
    "cafe_crowd",
    "nature_day",
    "night_crickets",
    "rain_ambience",
)


def db_to_lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def safe_sos_bandpass(low_hz: float, high_hz: float, sr: int, order: int = 3) -> np.ndarray:
    nyq = 0.5 * sr
    lo = max(20.0, min(low_hz, nyq * 0.92)) / nyq
    hi = max(lo + 0.01, min(high_hz, nyq * 0.98)) / nyq
    return signal.butter(order, [lo, hi], btype="bandpass", output="sos")


def safe_sos_lowpass(cutoff_hz: float, sr: int, order: int = 3) -> np.ndarray:
    nyq = 0.5 * sr
    wn = max(20.0, min(cutoff_hz, nyq * 0.96)) / nyq
    return signal.butter(order, wn, btype="lowpass", output="sos")


def safe_sos_highpass(cutoff_hz: float, sr: int, order: int = 3) -> np.ndarray:
    nyq = 0.5 * sr
    wn = max(20.0, min(cutoff_hz, nyq * 0.95)) / nyq
    return signal.butter(order, wn, btype="highpass", output="sos")


def apply_fade(buf: np.ndarray, sr: int, fade_in_s: float = 0.004, fade_out_s: float = 0.012) -> np.ndarray:
    n = len(buf)
    fi = min(n // 2, max(1, int(fade_in_s * sr)))
    fo = min(n // 2, max(1, int(fade_out_s * sr)))
    out = buf.copy()
    if fi > 1:
        ramp = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fi)))
        out[:fi] *= ramp[:, None] if out.ndim == 2 else ramp
    if fo > 1:
        ramp = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
        out[-fo:] *= ramp[:, None] if out.ndim == 2 else ramp
    return out


def pan_mono_to_stereo(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    """Equal-power stereo pan (-1.0 left to +1.0 right)."""
    p = float(np.clip(pan, -1.0, 1.0))
    angle = (p + 1.0) * (math.pi / 4.0)
    left = mono * math.cos(angle)
    right = mono * math.sin(angle)
    return np.stack([left, right], axis=1).astype(np.float32)


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    white = rng.standard_normal(n).astype(np.float64)
    # 1/f spectral shaping via FFT
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n)
    scale = np.ones_like(freqs)
    scale[1:] = 1.0 / np.sqrt(freqs[1:])
    pink = np.fft.irfft(spec * scale, n=n)
    mx = np.max(np.abs(pink)) + 1e-9
    return (pink / mx).astype(np.float32)


# ---------------------------------------------------------------------------
# Deterministic Foley Synthesizers (11 required VidGen 3D cues)
# ---------------------------------------------------------------------------

def synth_whip_whoosh(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    u = t / max(dur, 1e-6)
    noise = pink_noise(n, rng)
    # Time-varying dual-band air rush
    low_band = signal.sosfilt(safe_sos_bandpass(240 * pitch, 900 * pitch, sr), noise)
    mid_band = signal.sosfilt(safe_sos_bandpass(800 * pitch, 2800 * pitch, sr), noise)
    high_band = signal.sosfilt(safe_sos_bandpass(2200 * pitch, 6500 * pitch, sr), noise)
    w_low = np.sin(math.pi * u) ** 1.2
    w_mid = np.exp(-0.5 * ((u - 0.45) / 0.22) ** 2)
    w_high = np.exp(-0.5 * ((u - 0.55) / 0.14) ** 2)
    # Subtle resonant air core pitch sweep
    f_core = (220.0 + 700.0 * np.sin(math.pi * u) ** 2) * pitch
    core = 0.22 * np.sin(2.0 * math.pi * np.cumsum(f_core) / sr) * w_mid
    mono = (0.55 * low_band * w_low + 0.85 * mid_band * w_mid + 0.55 * high_band * w_high + core)
    # Dynamic pan sweep across the whip
    p0 = float(np.clip(pan - 0.35, -0.9, 0.9))
    p1 = float(np.clip(pan + 0.35, -0.9, 0.9))
    p_curve = np.linspace(p0, p1, n)
    ang = (p_curve + 1.0) * (math.pi / 4.0)
    stereo = np.stack([mono * np.cos(ang), mono * np.sin(ang)], axis=1)
    mx = np.max(np.abs(stereo)) + 1e-9
    return apply_fade((stereo / mx * 0.85).astype(np.float32), sr, 0.015, 0.04)


def synth_metal_clang(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Inharmonic metallic modes
    modes = [
        (390.0, 1.00, 6.5),
        (742.0, 0.78, 8.2),
        (1188.0, 0.62, 10.0),
        (1845.0, 0.50, 13.5),
        (2690.0, 0.38, 17.0),
        (3910.0, 0.24, 22.0),
        (5120.0, 0.15, 28.0),
    ]
    sig = np.zeros(n, dtype=np.float64)
    for freq, amp, decay in modes:
        f = freq * pitch * (1.0 + rng.uniform(-0.015, 0.015))
        phase = rng.uniform(0.0, 2.0 * math.pi)
        sig += amp * np.sin(2.0 * math.pi * f * t + phase) * np.exp(-decay * t)
    # FM metallic ring bite on impact
    mod = 2.4 * np.exp(-38.0 * t) * np.sin(2.0 * math.pi * 1610.0 * pitch * t)
    sig += 0.55 * np.sin(2.0 * math.pi * 620.0 * pitch * t + mod) * np.exp(-14.0 * t)
    # Crisp transient strike noise
    click = rng.standard_normal(n) * np.exp(-160.0 * t)
    click = signal.sosfilt(safe_sos_highpass(1200.0, sr), click)
    mono = np.tanh((sig * 0.55 + click * 0.85) * 1.4)
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.88).astype(np.float32), sr, 0.001, 0.04), pan)


def synth_spark_crackle(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    impulses = np.zeros(n, dtype=np.float64)
    count = max(8, int(dur * 65))
    idxs = rng.integers(0, max(1, n - 40), size=count)
    for idx in idxs:
        amp = rng.uniform(0.25, 1.0) * (1.0 if rng.random() > 0.5 else -1.0)
        burst_len = int(rng.integers(6, 36))
        end = min(n, idx + burst_len)
        bt = np.arange(end - idx) / sr
        f_arc = rng.uniform(2400.0, 7500.0) * pitch
        impulses[idx:end] += amp * np.sin(2.0 * math.pi * f_arc * bt) * np.exp(-320.0 * bt)
    # Continuous sizzle bed
    sizzle = signal.sosfilt(safe_sos_bandpass(3200.0 * pitch, 9500.0, sr), rng.standard_normal(n))
    env = np.sin(math.pi * np.linspace(0.0, 1.0, n)) ** 0.5
    mono = (impulses + 0.28 * sizzle) * env
    mono = np.tanh(mono * 1.5)
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.82).astype(np.float32), sr, 0.005, 0.03), pan)


def synth_wood_thud(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Pitch-dropping hollow wood resonance
    f_body = (64.0 + 95.0 * np.exp(-42.0 * t)) * pitch
    body = np.sin(2.0 * math.pi * np.cumsum(f_body) / sr) * np.exp(-16.0 * t)
    # Woody mid resonant knock
    knock = 0.5 * np.sin(2.0 * math.pi * 340.0 * pitch * t) * np.exp(-42.0 * t)
    knock += 0.3 * np.sin(2.0 * math.pi * 620.0 * pitch * t) * np.exp(-68.0 * t)
    click = signal.sosfilt(safe_sos_bandpass(500.0 * pitch, 2400.0 * pitch, sr), rng.standard_normal(n)) * np.exp(-140.0 * t)
    mono = np.tanh((body + knock + 0.9 * click) * 1.3)
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.90).astype(np.float32), sr, 0.001, 0.025), pan)


def synth_comic_pop(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    u = t / max(dur, 1e-6)
    # Classic cartoon upward pitch chirp
    freq = (180.0 + 780.0 * (u ** 1.35)) * pitch
    phase = 2.0 * math.pi * np.cumsum(freq) / sr
    env = np.sin(math.pi * np.clip(u * 1.15, 0.0, 1.0)) ** 0.7 * np.exp(-14.0 * t)
    blip = np.sin(phase) + 0.18 * np.sin(2.0 * phase)
    click = rng.standard_normal(n) * np.exp(-260.0 * t) * 0.25
    mono = blip * env + click
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.86).astype(np.float32), sr, 0.001, 0.015), pan)


def synth_cash_ching(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Mechanical drawer clack + bright dual register bell
    drawer_t = np.exp(-90.0 * t)
    drawer = signal.sosfilt(safe_sos_bandpass(900.0, 3400.0, sr), rng.standard_normal(n)) * drawer_t * 0.45
    t_bell = np.maximum(0.0, t - 0.035)
    gate = (t >= 0.035).astype(np.float64)
    bell = (
        1.0 * np.sin(2.0 * math.pi * 2560.0 * pitch * t_bell) * np.exp(-5.2 * t_bell)
        + 0.72 * np.sin(2.0 * math.pi * 3920.0 * pitch * t_bell) * np.exp(-6.4 * t_bell)
        + 0.45 * np.sin(2.0 * math.pi * 5180.0 * pitch * t_bell) * np.exp(-8.5 * t_bell)
        + 0.28 * np.sin(2.0 * math.pi * 7650.0 * pitch * t_bell) * np.exp(-12.0 * t_bell)
    ) * gate
    mono = drawer + bell * 0.85
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.85).astype(np.float32), sr, 0.002, 0.05), pan)


def synth_hologram_hum(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Warm detuned cyan sci-fi chordal hum + slow LFO shimmer
    lfo = 1.0 + 0.14 * np.sin(2.0 * math.pi * 4.5 * t)
    f0 = 146.83 * pitch  # D3
    left = (
        0.50 * np.sin(2.0 * math.pi * f0 * t)
        + 0.35 * np.sin(2.0 * math.pi * (f0 * 1.498) * t + 0.4)
        + 0.22 * np.sin(2.0 * math.pi * (f0 * 3.01) * t) * lfo
        + 0.12 * np.sin(2.0 * math.pi * (f0 * 6.02) * t) * lfo
    )
    right = (
        0.50 * np.sin(2.0 * math.pi * (f0 * 1.003) * t + 0.2)
        + 0.35 * np.sin(2.0 * math.pi * (f0 * 1.502) * t + 1.1)
        + 0.22 * np.sin(2.0 * math.pi * (f0 * 2.995) * t) * lfo
        + 0.12 * np.sin(2.0 * math.pi * (f0 * 5.99) * t) * lfo
    )
    air = signal.sosfilt(safe_sos_bandpass(1800.0, 5200.0, sr), pink_noise(n, rng)) * 0.08 * lfo
    stereo = np.stack([left + air, right - air], axis=1)
    mx = np.max(np.abs(stereo)) + 1e-9
    return apply_fade((stereo / mx * 0.72).astype(np.float32), sr, 0.12, 0.18)


def synth_bass_impact(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    f_sub = (32.0 + 78.0 * np.exp(-18.0 * t)) * pitch
    sub = np.sin(2.0 * math.pi * np.cumsum(f_sub) / sr) * np.exp(-3.8 * t)
    chest = 0.65 * np.sin(2.0 * math.pi * 115.0 * pitch * t) * np.exp(-16.0 * t)
    punch = signal.sosfilt(safe_sos_lowpass(1600.0, sr), rng.standard_normal(n)) * np.exp(-35.0 * t)
    mono = np.tanh((sub * 1.15 + chest + 0.75 * punch) * 1.5)
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.94).astype(np.float32), sr, 0.002, 0.06), pan)


def synth_riser(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    u = t / max(dur, 1e-6)
    # Rising harmonic tension + swept air hiss
    f1 = (110.0 * (2.0 ** (2.2 * u))) * pitch
    f2 = f1 * 1.5
    tonal = (0.55 * np.sin(2.0 * math.pi * np.cumsum(f1) / sr) + 0.35 * np.sin(2.0 * math.pi * np.cumsum(f2) / sr))
    noise = pink_noise(n, rng)
    low_n = signal.sosfilt(safe_sos_bandpass(300.0, 1200.0, sr), noise)
    hi_n = signal.sosfilt(safe_sos_bandpass(1600.0, 6800.0, sr), noise)
    air = low_n * (1.0 - u) * 0.4 + hi_n * (u ** 1.6) * 0.9
    env = (u ** 1.8)
    mono = (tonal * 0.6 + air * 0.75) * env
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.84).astype(np.float32), sr, 0.05, 0.015), pan)


def synth_crowd_murmur(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    ch = []
    for _ in range(2):
        base = pink_noise(n, rng)
        # Vocal-tract formant bands modulated by asynchronous chatter envelopes
        f1 = signal.sosfilt(safe_sos_bandpass(320.0 * pitch, 750.0 * pitch, sr), base)
        f2 = signal.sosfilt(safe_sos_bandpass(950.0 * pitch, 2100.0 * pitch, sr), base)
        mod1 = 0.65 + 0.35 * np.sin(2.0 * math.pi * rng.uniform(2.5, 4.8) * t + rng.uniform(0, 6.28))
        mod2 = 0.65 + 0.35 * np.sin(2.0 * math.pi * rng.uniform(4.2, 7.5) * t + rng.uniform(0, 6.28))
        ch.append(0.65 * f1 * mod1 + 0.45 * f2 * mod2)
    stereo = np.stack(ch, axis=1)
    mx = np.max(np.abs(stereo)) + 1e-9
    return apply_fade((stereo / mx * 0.65).astype(np.float32), sr, 0.15, 0.20)


def synth_footstep(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Heel strike + toe scuff ~35ms later
    heel = np.sin(2.0 * math.pi * 88.0 * pitch * t) * np.exp(-48.0 * t)
    scuff_n = signal.sosfilt(safe_sos_bandpass(450.0, 2600.0, sr), rng.standard_normal(n))
    t_toe = np.maximum(0.0, t - 0.032)
    toe_env = (t >= 0.032).astype(np.float64) * np.exp(-55.0 * t_toe)
    mono = 0.75 * heel + 0.55 * scuff_n * np.exp(-80.0 * t) + 0.42 * scuff_n * toe_env
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.78).astype(np.float32), sr, 0.002, 0.015), pan)


def synth_paper_rustle(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    raw = rng.standard_normal(n)
    crisp = signal.sosfilt(safe_sos_bandpass(1600.0 * pitch, 6800.0 * pitch, sr), raw)
    # 3 crisp paper fold bursts
    env = (
        np.exp(-0.5 * ((t - dur * 0.22) / (dur * 0.12)) ** 2)
        + 0.85 * np.exp(-0.5 * ((t - dur * 0.56) / (dur * 0.14)) ** 2)
        + 0.55 * np.exp(-0.5 * ((t - dur * 0.80) / (dur * 0.10)) ** 2)
    )
    mono = crisp * env
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.72).astype(np.float32), sr, 0.006, 0.025), pan)


def synth_phone_ping(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    f1 = 987.77 * pitch  # B5
    f2 = 1318.51 * pitch  # E6
    part1 = np.sin(2.0 * math.pi * f1 * t) * np.exp(-14.0 * t)
    t2 = np.maximum(0.0, t - 0.075)
    part2 = (t >= 0.075).astype(np.float64) * (
        np.sin(2.0 * math.pi * f2 * t2) + 0.3 * np.sin(4.0 * math.pi * f2 * t2)
    ) * np.exp(-10.0 * t2)
    mono = 0.65 * part1 + 0.85 * part2
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.80).astype(np.float32), sr, 0.002, 0.03), pan)


def synth_racket_hit(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Taut string twang + cork snap
    f_str = (340.0 + 180.0 * np.exp(-45.0 * t)) * pitch
    twang = np.sin(2.0 * math.pi * np.cumsum(f_str) / sr) * np.exp(-26.0 * t)
    snap = signal.sosfilt(safe_sos_bandpass(900.0, 4200.0, sr), rng.standard_normal(n)) * np.exp(-75.0 * t)
    mono = 0.75 * twang + 0.65 * snap
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.84).astype(np.float32), sr, 0.001, 0.02), pan)


def synth_door_creak(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    u = t / max(dur, 1e-6)
    f = (280.0 + 210.0 * np.sin(math.pi * u) + 55.0 * np.sin(28.0 * u)) * pitch
    ph = 2.0 * math.pi * np.cumsum(f) / sr
    saw = np.sin(ph) + 0.45 * np.sin(2.0 * ph) + 0.25 * np.sin(3.0 * ph)
    grit = signal.sosfilt(safe_sos_bandpass(600.0, 2400.0, sr), saw)
    env = np.sin(math.pi * u) ** 0.7
    mono = grit * env
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.72).astype(np.float32), sr, 0.02, 0.04), pan)


def synth_sparkle_chime(dur: float, sr: int, pitch: float, pan: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    notes = [1046.5, 1318.5, 1568.0, 2093.0, 2637.0]
    mono = np.zeros(n, dtype=np.float64)
    for i, f0 in enumerate(notes):
        delay = i * 0.055
        td = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        mono += active * np.sin(2.0 * math.pi * f0 * pitch * td) * np.exp(-8.5 * td)
    mx = np.max(np.abs(mono)) + 1e-9
    return pan_mono_to_stereo(apply_fade((mono / mx * 0.76).astype(np.float32), sr, 0.002, 0.05), pan)


CUE_SYNTHS = {
    "whip_whoosh": synth_whip_whoosh,
    "metal_clang": synth_metal_clang,
    "spark_crackle": synth_spark_crackle,
    "wood_thud": synth_wood_thud,
    "comic_pop": synth_comic_pop,
    "cash_ching": synth_cash_ching,
    "hologram_hum": synth_hologram_hum,
    "bass_impact": synth_bass_impact,
    "riser": synth_riser,
    "crowd_murmur": synth_crowd_murmur,
    "footstep": synth_footstep,
    "paper_rustle": synth_paper_rustle,
    "phone_ping": synth_phone_ping,
    "racket_hit": synth_racket_hit,
    "door_creak": synth_door_creak,
    "sparkle_chime": synth_sparkle_chime,
}


# ---------------------------------------------------------------------------
# Continuous Stereo Environmental Ambience ("Soundings") Beds
# ---------------------------------------------------------------------------

def synth_ambience_bed(style: str, dur: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a lush, stereo environmental room-tone / background ambience bed."""
    n = max(128, int(round(dur * sr)))
    t = np.linspace(0.0, dur, n, endpoint=False)
    ch = []

    if style == "city_street":
        for _ in range(2):
            p = pink_noise(n, rng)
            rumble = signal.sosfilt(safe_sos_bandpass(70.0, 420.0, sr), p)
            air = signal.sosfilt(safe_sos_bandpass(450.0, 2400.0, sr), p)
            swell = 0.72 + 0.28 * np.sin(2.0 * math.pi * rng.uniform(0.18, 0.34) * t + rng.uniform(0, 6.28))
            ch.append(0.75 * rumble * swell + 0.32 * air)
    elif style == "tropical_beach":
        for _ in range(2):
            p = pink_noise(n, rng)
            surf_low = signal.sosfilt(safe_sos_bandpass(120.0, 900.0, sr), p)
            surf_foam = signal.sosfilt(safe_sos_bandpass(1200.0, 5200.0, sr), p)
            wave_lfo = 0.48 + 0.52 * (0.5 + 0.5 * np.sin(2.0 * math.pi * 0.16 * t + rng.uniform(0, 0.5))) ** 1.8
            ch.append(0.72 * surf_low * wave_lfo + 0.36 * surf_foam * (wave_lfo ** 1.4))
    elif style == "cafe_crowd":
        for _ in range(2):
            p = pink_noise(n, rng)
            f1 = signal.sosfilt(safe_sos_bandpass(280.0, 820.0, sr), p)
            f2 = signal.sosfilt(safe_sos_bandpass(950.0, 2300.0, sr), p)
            m1 = 0.65 + 0.35 * np.sin(2.0 * math.pi * rng.uniform(1.8, 3.2) * t + rng.uniform(0, 6.28))
            m2 = 0.65 + 0.35 * np.sin(2.0 * math.pi * rng.uniform(3.4, 5.8) * t + rng.uniform(0, 6.28))
            ch.append(0.70 * f1 * m1 + 0.38 * f2 * m2)
    elif style == "nature_day":
        for _ in range(2):
            p = pink_noise(n, rng)
            breeze = signal.sosfilt(safe_sos_bandpass(220.0, 1800.0, sr), p)
            gust = 0.55 + 0.45 * np.sin(2.0 * math.pi * rng.uniform(0.14, 0.25) * t + rng.uniform(0, 6.28))
            sig = 0.72 * breeze * gust
            # Gentle distant bird chirps
            num_chirps = max(1, int(dur * 0.7))
            for _c in range(num_chirps):
                tc = rng.uniform(0.2, max(0.3, dur - 0.3))
                td = t - tc
                env = np.exp(-0.5 * (td / 0.045) ** 2)
                f_bird = rng.uniform(2600.0, 3900.0) + 450.0 * np.sin(2.0 * math.pi * 18.0 * td)
                sig += 0.14 * np.sin(2.0 * math.pi * f_bird * np.maximum(0.0, td)) * env
            ch.append(sig)
    elif style == "night_crickets":
        for _ in range(2):
            p = pink_noise(n, rng)
            night_air = signal.sosfilt(safe_sos_bandpass(120.0, 650.0, sr), p) * 0.35
            f_cr = rng.uniform(4100.0, 4450.0)
            trill = (0.5 + 0.5 * np.sin(2.0 * math.pi * 36.0 * t)) * (
                np.maximum(0.0, np.sin(2.0 * math.pi * rng.uniform(1.1, 1.5) * t + rng.uniform(0, 6.28))) ** 4
            )
            crickets = 0.48 * np.sin(2.0 * math.pi * f_cr * t) * trill
            ch.append(night_air + crickets)
    elif style == "rain_ambience":
        for _ in range(2):
            p = pink_noise(n, rng)
            steady = signal.sosfilt(safe_sos_bandpass(350.0, 5800.0, sr), p)
            low_pat = signal.sosfilt(safe_sos_bandpass(100.0, 420.0, sr), p)
            ch.append(0.68 * steady + 0.42 * low_pat)
    else:
        raise ValueError(f"Unknown ambience style: {style!r}. Supported: {', '.join(AMBIENCE_STYLES)}")

    stereo = np.stack(ch, axis=1)
    mx = np.max(np.abs(stereo)) + 1e-9
    return apply_fade((stereo / mx * 0.55).astype(np.float32), sr, 0.25, 0.30)


# ---------------------------------------------------------------------------
# Adaptive Multi-Act Procedural Underscore + Sidechain Ducking
# ---------------------------------------------------------------------------

def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def synth_act_bed(style: str, dur: float, sr: int, bpm: float, rng: np.random.Generator) -> np.ndarray:
    n = max(64, int(round(dur * sr)))
    if style == "none" or dur <= 0.05:
        return np.zeros((n, 2), dtype=np.float32)

    t = np.linspace(0.0, dur, n, endpoint=False)
    beat_s = 60.0 / max(60.0, min(180.0, bpm))
    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)

    if style == "pizzicato":
        # Jaunty C-minor / G-major mischievous pizzicato + muted bass + rim pulse
        chord_roots = [48, 43, 44, 43]  # C3, G2, Ab2, G2
        arp_intervals = [0, 7, 12, 15, 12, 7, 10, 7]
        step_s = beat_s * 0.5  # eighth notes
        steps = int(math.ceil(dur / step_s))
        for k in range(steps):
            start_i = int(k * step_s * sr)
            if start_i >= n:
                break
            note_len = min(n - start_i, int(0.32 * sr))
            nt = np.arange(note_len) / sr
            bar = (k // 8) % len(chord_roots)
            midi = chord_roots[bar] + 12 + arp_intervals[k % len(arp_intervals)]
            freq = midi_to_hz(midi)
            # Warm plucked triangle/sine hybrid
            pluck = (
                0.70 * np.sin(2.0 * math.pi * freq * nt)
                + 0.25 * np.sin(2.0 * math.pi * 2.0 * freq * nt) * np.exp(-16.0 * nt)
                + 0.12 * np.sin(2.0 * math.pi * 3.0 * freq * nt) * np.exp(-26.0 * nt)
            ) * np.exp(-10.5 * nt)
            pan = -0.22 if (k % 2 == 0) else 0.22
            st = pan_mono_to_stereo(pluck.astype(np.float32), pan)
            left[start_i:start_i + note_len] += st[:, 0] * 0.42
            right[start_i:start_i + note_len] += st[:, 1] * 0.42
            # Quarter-note bass pulse
            if k % 2 == 0:
                bfreq = midi_to_hz(chord_roots[bar] - 12)
                bass = np.sin(2.0 * math.pi * bfreq * nt) * np.exp(-7.5 * nt)
                left[start_i:start_i + note_len] += bass * 0.36
                right[start_i:start_i + note_len] += bass * 0.36
            # Light off-beat rim/brush tick
            if k % 4 == 2:
                tick_len = min(n - start_i, int(0.05 * sr))
                tt = np.arange(tick_len) / sr
                tick = signal.sosfilt(safe_sos_bandpass(1800.0, 5200.0, sr), rng.standard_normal(tick_len)) * np.exp(-95.0 * tt)
                left[start_i:start_i + tick_len] += tick * 0.18
                right[start_i:start_i + tick_len] += tick * 0.18

    elif style == "tension":
        # Low ominous D-minor drone + rhythmic sub pulse
        f0 = midi_to_hz(38)  # D2
        f5 = midi_to_hz(45)  # A2
        f_m3 = midi_to_hz(53)  # F3
        pulse = 0.65 + 0.35 * np.sin(2.0 * math.pi * (1.0 / beat_s) * t)
        pad_l = (0.55 * np.sin(2.0 * math.pi * f0 * t) + 0.32 * np.sin(2.0 * math.pi * f5 * t) + 0.18 * np.sin(2.0 * math.pi * f_m3 * t)) * pulse
        pad_r = (0.55 * np.sin(2.0 * math.pi * (f0 * 1.004) * t + 0.4) + 0.32 * np.sin(2.0 * math.pi * (f5 * 0.997) * t) + 0.18 * np.sin(2.0 * math.pi * (f_m3 * 1.002) * t)) * pulse
        left += pad_l * 0.55
        right += pad_r * 0.55

    elif style == "hologram":
        # Clean shimmering scientific fifths + gentle rhythmic pulse
        f0 = midi_to_hz(50)  # D3
        f5 = midi_to_hz(57)  # A3
        f9 = midi_to_hz(64)  # E4
        shimmer = 0.72 + 0.28 * np.sin(2.0 * math.pi * 3.0 * t)
        left += (0.45 * np.sin(2.0 * math.pi * f0 * t) + 0.32 * np.sin(2.0 * math.pi * f5 * t) + 0.20 * np.sin(2.0 * math.pi * f9 * t) * shimmer) * 0.55
        right += (0.45 * np.sin(2.0 * math.pi * (f0 * 1.002) * t + 0.3) + 0.32 * np.sin(2.0 * math.pi * (f5 * 0.998) * t + 0.8) + 0.20 * np.sin(2.0 * math.pi * (f9 * 1.003) * t) * shimmer) * 0.55

    elif style == "triumph":
        # Warm major orchestral brass-pad progression (C -> G -> Am -> F) + march pulse
        chords = [(48, 52, 55, 60), (43, 47, 50, 55), (45, 48, 52, 57), (41, 45, 48, 53)]
        bar_s = beat_s * 2.0
        bars = int(math.ceil(dur / bar_s))
        for b in range(bars):
            start_i = int(b * bar_s * sr)
            end_i = min(n, int((b + 1) * bar_s * sr))
            if start_i >= end_i:
                break
            seg_len = end_i - start_i
            st = np.arange(seg_len) / sr
            env = np.minimum(1.0, st / 0.08) * np.minimum(1.0, (seg_len / sr - st) / 0.08 + 1e-6)
            notes = chords[b % len(chords)]
            ch_l = np.zeros(seg_len, dtype=np.float64)
            ch_r = np.zeros(seg_len, dtype=np.float64)
            for idx, m in enumerate(notes):
                f = midi_to_hz(m)
                # Warm brassy harmonic stack
                wave_l = np.sin(2.0 * math.pi * f * st) + 0.35 * np.sin(4.0 * math.pi * f * st) + 0.14 * np.sin(6.0 * math.pi * f * st)
                wave_r = np.sin(2.0 * math.pi * f * 1.003 * st + idx * 0.4) + 0.35 * np.sin(4.0 * math.pi * f * 1.003 * st)
                ch_l += wave_l * 0.22
                ch_r += wave_r * 0.22
            left[start_i:end_i] += ch_l * env
            right[start_i:end_i] += ch_r * env
        # Snare/march quarter-note drive
        beats = int(math.ceil(dur / beat_s))
        for k in range(beats):
            start_i = int(k * beat_s * sr)
            if start_i >= n:
                break
            hit_len = min(n - start_i, int(0.10 * sr))
            ht = np.arange(hit_len) / sr
            if k % 2 == 0:
                kick = np.sin(2.0 * math.pi * (55.0 + 45.0 * np.exp(-40.0 * ht)) * ht) * np.exp(-22.0 * ht)
                left[start_i:start_i + hit_len] += kick * 0.30
                right[start_i:start_i + hit_len] += kick * 0.30
            else:
                sn = signal.sosfilt(safe_sos_bandpass(900.0, 4800.0, sr), rng.standard_normal(hit_len)) * np.exp(-38.0 * ht)
                left[start_i:start_i + hit_len] += sn * 0.22
                right[start_i:start_i + hit_len] += sn * 0.22
    else:
        raise ValueError(f"Unknown act style: {style!r}")

    stereo = np.stack([left, right], axis=1)
    # Gentle voice-core carve (lowpass above 4.8k so VO stays crystal clear)
    stereo[:, 0] = signal.sosfilt(safe_sos_lowpass(4800.0, sr, order=2), stereo[:, 0])
    stereo[:, 1] = signal.sosfilt(safe_sos_lowpass(4800.0, sr, order=2), stereo[:, 1])
    mx = np.max(np.abs(stereo)) + 1e-9
    return apply_fade((stereo / mx * 0.70).astype(np.float32), sr, 0.08, 0.12)


def compute_vo_duck_envelope(
    vo: np.ndarray,
    sr: int,
    duck_db: float = -11.0,
    thresh_db: float = -34.0,
    attack_s: float = 0.035,
    release_s: float = 0.240,
) -> np.ndarray:
    """Compute smooth gain multiplier curve (1.0 -> duck_lin) whenever VO is active."""
    mono = np.mean(np.abs(vo), axis=1).astype(np.float64)
    # Downsample envelope calculation to 200 Hz blocks (5ms) for fast smooth IIR tracking
    hop = max(1, int(sr * 0.005))
    nb = int(math.ceil(len(mono) / hop))
    padded = np.pad(mono, (0, nb * hop - len(mono)))
    rms_blocks = np.sqrt(np.mean(padded.reshape(nb, hop) ** 2, axis=1) + 1e-12)
    thresh_lin = db_to_lin(thresh_db)
    target_duck = db_to_lin(duck_db)

    atk_coef = math.exp(-0.005 / max(0.005, attack_s))
    rel_coef = math.exp(-0.005 / max(0.010, release_s))
    gain_blocks = np.ones(nb, dtype=np.float64)
    g = 1.0
    for i in range(nb):
        want = target_duck if rms_blocks[i] > thresh_lin else 1.0
        if want < g:
            g = atk_coef * g + (1.0 - atk_coef) * want
        else:
            g = rel_coef * g + (1.0 - rel_coef) * want
        gain_blocks[i] = g

    x_blk = np.linspace(0.0, len(mono) - 1, nb)
    x_full = np.arange(len(mono))
    return np.interp(x_full, x_blk, gain_blocks).astype(np.float32)


def apply_mute_windows(buf: np.ndarray, sr: int, mutes: list[dict[str, float]], fade_s: float = 0.015) -> np.ndarray:
    out = buf.copy()
    n = len(out)
    fade_n = max(1, int(fade_s * sr))
    for m in mutes:
        a = max(0, min(n, int(round(float(m["start"]) * sr))))
        b = max(a, min(n, int(round(float(m["end"]) * sr))))
        if b <= a:
            continue
        out[a:b] = 0.0
        fi_start = max(0, a - fade_n)
        if a > fi_start:
            ramp = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, a - fi_start)))
            out[fi_start:a] *= ramp[:, None]
        fo_end = min(n, b + fade_n)
        if fo_end > b:
            ramp = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fo_end - b)))
            out[b:fo_end] *= ramp[:, None]
    return out


# ---------------------------------------------------------------------------
# FFmpeg I/O & Two-Pass Loudnorm Mastering
# ---------------------------------------------------------------------------

def load_audio_via_ffmpeg(path: str, sr: int) -> np.ndarray:
    """Decode any audio file (WAV/MP3/M4A/FLAC) to float32 stereo [N, 2] using ffmpeg."""
    _ensure_dsp()
    cmd = [
        "ffmpeg", "-v", "error", "-i", path,
        "-ac", "2", "-ar", str(sr),
        "-f", "f32le", "-acodec", "pcm_f32le", "-",
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg failed decoding {path}: {res.stderr.decode('utf-8', 'replace')}")
    arr = np.frombuffer(res.stdout, dtype=np.float32)
    if len(arr) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    frames = len(arr) // 2
    return arr[:frames * 2].reshape(frames, 2).copy()


def write_wav_int16(path: str, stereo: np.ndarray, sr: int) -> None:
    clipped = np.clip(stereo, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def parse_loudnorm_json(stderr_text: str) -> dict[str, Any]:
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", stderr_text, flags=re.DOTALL)
    if not matches:
        raise RuntimeError(f"Could not parse loudnorm JSON from ffmpeg output:\n{stderr_text[-800:]}")
    return json.loads(matches[-1])


def master_with_loudnorm(premaster_wav: str, out_path: str, profile: str, sr: int) -> dict[str, Any]:
    spec = PROFILES[profile]
    i_t, lra_t, tp_t = spec["I"], spec["LRA"], spec["TP"]

    # Pass 1: measure loudness statistics
    p1 = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-i", premaster_wav,
            "-af", f"loudnorm=I={i_t}:LRA={lra_t}:TP={tp_t}:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
    )
    if p1.returncode != 0:
        raise RuntimeError(f"ffmpeg loudnorm pass 1 failed:\n{p1.stderr[-800:]}")
    stats = parse_loudnorm_json(p1.stderr)

    ext = Path(out_path).suffix.lower()
    if ext == ".wav":
        codec_args = ["-c:a", "pcm_s16le", "-ar", str(sr), "-ac", "2"]
    elif ext in (".aac", ".m4a"):
        codec_args = ["-c:a", "aac", "-b:a", "192k", "-ar", str(sr), "-ac", "2"]
    else:
        codec_args = ["-c:a", "pcm_s16le", "-ar", str(sr), "-ac", "2"]

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)

    # If input is completely silent, skip linear loudnorm and copy cleanly
    if str(stats.get("input_i", "")).lower() in ("-inf", "inf", "nan"):
        p2 = subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-i", premaster_wav, *codec_args, out_path],
            capture_output=True,
            text=True,
        )
        if p2.returncode != 0:
            raise RuntimeError(f"ffmpeg silent export failed:\n{p2.stderr[-800:]}")
        return {"input_i": "-inf", "output_i": "-inf", "output_tp": "-inf", "output_lra": "0.0"}

    af_pass2 = (
        f"loudnorm=I={i_t}:LRA={lra_t}:TP={tp_t}:"
        f"measured_I={stats['input_i']}:measured_LRA={stats['input_lra']}:"
        f"measured_TP={stats['input_tp']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true:print_format=json"
    )
    p2 = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-i", premaster_wav, "-af", af_pass2, *codec_args, out_path],
        capture_output=True,
        text=True,
    )
    if p2.returncode != 0:
        raise RuntimeError(f"ffmpeg loudnorm pass 2 failed:\n{p2.stderr[-800:]}")
    return parse_loudnorm_json(p2.stderr)


# ---------------------------------------------------------------------------
# Main Mix Pipeline & CLI
# ---------------------------------------------------------------------------

def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="VidGen 3D pure-Python Foley synthesizer, adaptive underscore mixer, and EBU R128 loudness master.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    p.add_argument("--cues", help="Path to JSON cue sheet (cues[], optional acts[], mutes[], duration, bpm, seed)")
    p.add_argument("--vo", help="Optional voiceover audio file (WAV/MP3/M4A) to mix and duck underscore against")
    p.add_argument("--duration", type=float, default=None, help="Total duration in seconds (auto-derived if omitted)")
    p.add_argument("--profile", choices=list(PROFILES.keys()), default="broadcast",
                   help="Loudness master profile: broadcast (-14.0 LUFS) or mobile-hot (-11.0 LUFS)")
    p.add_argument("--out", required=True, help="Output audio path (.wav, .aac, or .m4a)")
    p.add_argument("--sr", type=int, default=48000, help="Sample rate in Hz")
    p.add_argument("--seed", type=int, default=None, help="Override deterministic RNG seed")
    p.add_argument("--vo-gain-db", type=float, default=0.0, help="Pre-master voiceover gain in dB")
    p.add_argument("--sfx-gain-db", type=float, default=-5.0, help="Pre-master Foley SFX bus gain in dB")
    p.add_argument("--music-gain-db", type=float, default=-14.0, help="Pre-master underscore bus gain in dB")
    p.add_argument("--ambience-gain-db", type=float, default=-18.0, help="Pre-master environmental ambience bus gain in dB")
    p.add_argument("--duck-db", type=float, default=-11.0, help="Underscore sidechain duck depth under VO in dB")
    p.add_argument("--no-music", action="store_true", help="Disable procedural underscore acts")
    p.add_argument("--dry-run", action="store_true", help="Validate cue sheet and print mix summary without writing audio")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    if not args.cues and not args.vo:
        print("[audio_engine] Error: provide at least --cues or --vo.", file=sys.stderr)
        return 2

    cue_doc: dict[str, Any] = {}
    if args.cues:
        with open(args.cues, "r", encoding="utf-8-sig") as fh:
            cue_doc = json.load(fh)

    cues = cue_doc.get("cues", [])
    acts = [] if args.no_music else cue_doc.get("acts", [])
    ambiences = cue_doc.get("ambiences", [])
    mutes = cue_doc.get("mutes", [])
    bpm = float(cue_doc.get("bpm", 116.0))
    base_seed = int(args.seed if args.seed is not None else cue_doc.get("seed", 42))
    sr = int(args.sr)

    # Validate cue & ambience types early
    for idx, cue in enumerate(cues):
        ctype = cue.get("type")
        if ctype not in CUE_SYNTHS:
            print(
                f"[audio_engine] Error: cue #{idx} has unknown type {ctype!r}. "
                f"Supported: {', '.join(sorted(CUE_SYNTHS.keys()))}",
                file=sys.stderr,
            )
            return 2

    for idx, amb in enumerate(ambiences):
        atype = amb.get("type")
        if atype not in AMBIENCE_STYLES:
            print(
                f"[audio_engine] Error: ambience #{idx} has unknown type {atype!r}. "
                f"Supported: {', '.join(AMBIENCE_STYLES)}",
                file=sys.stderr,
            )
            return 2

    vo_audio = load_audio_via_ffmpeg(args.vo, sr) if args.vo else None
    vo_dur = (len(vo_audio) / sr) if vo_audio is not None else 0.0

    # Derive total duration
    inferred = max(
        vo_dur,
        float(cue_doc.get("duration", 0.0)),
        max((float(a.get("end", 0.0)) for a in acts), default=0.0),
        max((float(a.get("end", 0.0)) for a in ambiences), default=0.0),
        max((float(c.get("time", 0.0)) + float(c.get("duration", DEFAULT_CUE_DURATIONS[c["type"]])) for c in cues), default=0.0),
    )
    total_dur = float(args.duration) if args.duration is not None else max(1.0, inferred)
    total_samples = int(round(total_dur * sr))

    print(
        f"[audio_engine] Duration={total_dur:.2f}s | SR={sr}Hz | Profile={args.profile} "
        f"(I={PROFILES[args.profile]['I']} LUFS) | Cues={len(cues)} | Acts={len(acts)} | Ambiences={len(ambiences)} | Mutes={len(mutes)}"
    )
    if args.dry_run:
        print("[audio_engine] Dry-run OK.")
        return 0

    _ensure_dsp()

    vo_bus = np.zeros((total_samples, 2), dtype=np.float32)
    sfx_bus = np.zeros((total_samples, 2), dtype=np.float32)
    music_bus = np.zeros((total_samples, 2), dtype=np.float32)
    ambience_bus = np.zeros((total_samples, 2), dtype=np.float32)

    # 1. Place VO (high-pass at 85 Hz to remove rumble)
    if vo_audio is not None and len(vo_audio) > 0:
        n_copy = min(total_samples, len(vo_audio))
        hp = safe_sos_highpass(85.0, sr, order=2)
        vo_clean = np.stack([
            signal.sosfilt(hp, vo_audio[:n_copy, 0]),
            signal.sosfilt(hp, vo_audio[:n_copy, 1]),
        ], axis=1).astype(np.float32)
        vo_bus[:n_copy] = vo_clean * db_to_lin(args.vo_gain_db)

    # 2. Render Foley cues deterministically
    for idx, cue in enumerate(cues):
        ctype = cue["type"]
        t0 = float(cue.get("time", 0.0))
        dur = float(cue.get("duration", DEFAULT_CUE_DURATIONS[ctype]))
        gain = db_to_lin(float(cue.get("gain_db", 0.0)))
        pan = float(cue.get("pan", 0.0))
        pitch = float(cue.get("pitch", 1.0))
        cue_seed = int(cue.get("seed", base_seed + idx * 7919))
        rng = np.random.default_rng(cue_seed)
        clip = CUE_SYNTHS[ctype](dur, sr, pitch, pan, rng) * gain
        start_i = int(round(t0 * sr))
        if start_i >= total_samples or start_i + len(clip) <= 0:
            continue
        src_a = max(0, -start_i)
        dst_a = max(0, start_i)
        count = min(len(clip) - src_a, total_samples - dst_a)
        if count > 0:
            sfx_bus[dst_a:dst_a + count] += clip[src_a:src_a + count]

    sfx_bus *= db_to_lin(args.sfx_gain_db)

    # 3. Render adaptive multi-act underscore + sidechain ducking + punchline mutes
    for idx, act in enumerate(acts):
        a0 = max(0.0, float(act.get("start", 0.0)))
        a1 = min(total_dur, float(act.get("end", total_dur)))
        if a1 <= a0:
            continue
        style = str(act.get("style", "pizzicato"))
        act_gain = db_to_lin(float(act.get("gain_db", 0.0)))
        act_bpm = float(act.get("bpm", bpm))
        rng = np.random.default_rng(base_seed + 100003 + idx * 1009)
        bed = synth_act_bed(style, a1 - a0, sr, act_bpm, rng) * act_gain
        dst_a = int(round(a0 * sr))
        count = min(len(bed), total_samples - dst_a)
        if count > 0:
            music_bus[dst_a:dst_a + count] += bed[:count]

    music_bus *= db_to_lin(args.music_gain_db)
    if vo_audio is not None and len(vo_audio) > 0 and len(acts) > 0:
        duck_env = compute_vo_duck_envelope(vo_bus, sr, duck_db=args.duck_db)
        music_bus *= duck_env[:, None]
    if mutes and len(acts) > 0:
        music_bus = apply_mute_windows(music_bus, sr, mutes, fade_s=0.015)

    # 3b. Render continuous environmental ambience ("soundings") beds
    for idx, amb in enumerate(ambiences):
        a0 = max(0.0, float(amb.get("start", 0.0)))
        a1 = min(total_dur, float(amb.get("end", total_dur)))
        if a1 <= a0:
            continue
        atype = str(amb["type"])
        amb_gain = db_to_lin(float(amb.get("gain_db", 0.0)))
        rng = np.random.default_rng(base_seed + 300007 + idx * 2027)
        bed = synth_ambience_bed(atype, a1 - a0, sr, rng) * amb_gain
        dst_a = int(round(a0 * sr))
        count = min(len(bed), total_samples - dst_a)
        if count > 0:
            ambience_bus[dst_a:dst_a + count] += bed[:count]

    ambience_bus *= db_to_lin(args.ambience_gain_db)
    if vo_audio is not None and len(vo_audio) > 0 and len(ambiences) > 0:
        amb_duck = compute_vo_duck_envelope(vo_bus, sr, duck_db=-5.0)
        ambience_bus *= amb_duck[:, None]

    # 4. Sum buses with soft headroom protection before two-pass loudnorm
    mix = vo_bus + sfx_bus + music_bus + ambience_bus
    peak = float(np.max(np.abs(mix)))
    if peak > 0.92:
        mix = np.tanh(mix / peak * 1.15) * 0.90

    with tempfile.TemporaryDirectory(prefix="vidgen3d_audio_") as tmpdir:
        pre_wav = os.path.join(tmpdir, "premaster.wav")
        write_wav_int16(pre_wav, mix, sr)
        out_stats = master_with_loudnorm(pre_wav, args.out, args.profile, sr)

    print(
        f"[audio_engine] Mastered -> {args.out} | "
        f"I={out_stats.get('output_i')} LUFS | LRA={out_stats.get('output_lra')} LU | "
        f"TP={out_stats.get('output_tp')} dBFS"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
