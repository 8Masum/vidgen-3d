import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";

// ---------------------------------------------------------------------------
// 1. FogWipeOverlay — Volumetric Misty Steam/Fog Curtain (Reel 1)
// ---------------------------------------------------------------------------

export interface FogWipeOverlayProps {
  /** Frame when the fog curtain begins entering. */
  startFrame: number;
  /** Total duration in frames (12-20f recommended; midpoint hides the cut). Default: 16. */
  durationFrames?: number;
  direction?: "left-to-right" | "right-to-left" | "bottom-to-top";
  tintColor?: string;
  peakOpacity?: number;
}

export const FogWipeOverlay: React.FC<FogWipeOverlayProps> = ({
  startFrame,
  durationFrames = 16,
  direction = "left-to-right",
  tintColor = "#DCE1E6",
  peakOpacity = 0.98,
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  if (local < 0 || local > durationFrames) {
    return null;
  }

  const progress = local / Math.max(1, durationFrames);
  // Bell curve peaking solidly at progress = 0.5 to hide an underlying shot cut cleanly
  const masterOpacity = interpolate(
    progress,
    [0, 0.36, 0.5, 0.64, 1],
    [0, peakOpacity * 0.94, peakOpacity, peakOpacity * 0.94, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const sweep = interpolate(progress, [0, 1], [-55, 55], {
    easing: Easing.inOut(Easing.cubic),
  });

  const translateStyle =
    direction === "left-to-right"
      ? `translate3d(${sweep}%, 0, 0)`
      : direction === "right-to-left"
        ? `translate3d(${-sweep}%, 0, 0)`
        : `translate3d(0, ${-sweep}%, 0)`;

  const puffs = [
    { cx: 18, cy: 22, r: 34, op: 0.72 },
    { cx: 52, cy: 14, r: 38, op: 0.85 },
    { cx: 84, cy: 26, r: 34, op: 0.72 },
    { cx: 26, cy: 52, r: 44, op: 0.95 },
    { cx: 68, cy: 50, r: 46, op: 0.95 },
    { cx: 18, cy: 82, r: 36, op: 0.78 },
    { cx: 55, cy: 86, r: 40, op: 0.88 },
    { cx: 86, cy: 78, r: 36, op: 0.75 },
  ];

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        overflow: "hidden",
        opacity: masterOpacity,
      }}
    >
      {/* Solid feathered atmospheric core so cut seam never peeks through */}
      <div
        style={{
          position: "absolute",
          inset: "-20%",
          background: `radial-gradient(ellipse 90% 85% at 50% 50%, ${tintColor} 0%, ${tintColor}F2 48%, ${tintColor}00 100%)`,
          transform: translateStyle,
        }}
      />
      {/* Layered volumetric cloud banks */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: "-25%",
          width: "150%",
          height: "150%",
          transform: translateStyle,
          filter: "blur(26px)",
        }}
      >
        {puffs.map((p, idx) => (
          <circle
            key={idx}
            cx={p.cx}
            cy={p.cy}
            r={p.r}
            fill={tintColor}
            fillOpacity={p.op}
          />
        ))}
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 2. SunGlareWhiteout — Blinding Solar Bloom + Anamorphic Flare (Reel 2)
// ---------------------------------------------------------------------------

export interface SunGlareWhiteoutProps {
  startFrame: number;
  /** Total duration in frames (14-22f recommended). Default: 18. */
  durationFrames?: number;
  coreColor?: string;
  auraColor?: string;
  sunXPercent?: number;
  sunYPercent?: number;
}

export const SunGlareWhiteout: React.FC<SunGlareWhiteoutProps> = ({
  startFrame,
  durationFrames = 18,
  coreColor = "#FFFDF4",
  auraColor = "#F5A245",
  sunXPercent = 50,
  sunYPercent = 32,
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  if (local < 0 || local > durationFrames) {
    return null;
  }

  const progress = local / Math.max(1, durationFrames);
  const flareScale = interpolate(progress, [0, 0.48, 1], [0.25, 2.35, 0.4], {
    easing: Easing.inOut(Easing.quad),
  });
  const bloomOpacity = interpolate(progress, [0, 0.42, 0.54, 1], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const whiteoutAlpha = interpolate(progress, [0.22, 0.47, 0.55, 0.82], [0, 0.96, 0.96, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      {/* Warm golden solar aura */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: bloomOpacity,
          background: `radial-gradient(circle at ${sunXPercent}% ${sunYPercent}%, ${coreColor} 0%, ${auraColor}D8 34%, ${auraColor}00 78%)`,
          transform: `scale(${flareScale})`,
          transformOrigin: `${sunXPercent}% ${sunYPercent}%`,
          mixBlendMode: "screen",
        }}
      />
      {/* Anamorphic horizontal streak */}
      <div
        style={{
          position: "absolute",
          left: "-10%",
          width: "120%",
          top: `${sunYPercent}%`,
          height: "6%",
          transform: `translateY(-50%) scaleX(${0.6 + flareScale * 0.5})`,
          background: `linear-gradient(90deg, transparent 0%, ${auraColor}99 28%, ${coreColor} 50%, ${auraColor}99 72%, transparent 100%)`,
          filter: "blur(14px)",
          opacity: bloomOpacity * 0.92,
          mixBlendMode: "screen",
        }}
      />
      {/* Full-frame blinding whiteout peak */}
      <AbsoluteFill
        style={{
          backgroundColor: coreColor,
          opacity: whiteoutAlpha,
        }}
      />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 3. BinocularApertureMask — Dual-Circle POV or Mechanical Iris (Reels 2 & 3)
// ---------------------------------------------------------------------------

export interface BinocularApertureMaskProps {
  mode: "binocular" | "iris";
  /** Optional explicit normalized openness (1 = wide open, 0 = pinhole/closed). */
  openProgress?: number;
  /** Used when openProgress is omitted: animates across [startFrame, startFrame + durationFrames]. */
  startFrame?: number;
  durationFrames?: number;
  /** Optional exit frame for binocular mask fade-out. */
  endFrame?: number;
  matteColor?: string;
  bladeColor?: string;
  bladeEdgeColor?: string;
}

export const BinocularApertureMask: React.FC<BinocularApertureMaskProps> = ({
  mode,
  openProgress,
  startFrame = 0,
  durationFrames = 24,
  endFrame,
  matteColor = "#06070A",
  bladeColor = "#1C2026",
  bladeEdgeColor = "#8C7A52",
}) => {
  const frame = useCurrentFrame();

  if (mode === "binocular") {
    if (frame < startFrame || (endFrame !== undefined && frame > endFrame)) {
      return null;
    }
    const enterAlpha = interpolate(frame, [startFrame, startFrame + 4], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const exitAlpha =
      endFrame !== undefined
        ? interpolate(frame, [endFrame - 4, endFrame], [1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        : 1;
    const scaleZoom = interpolate(frame, [startFrame, startFrame + 6], [1.14, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });

    const maskId = `vidgen-bino-mask-${startFrame}`;

    return (
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          opacity: Math.min(enterAlpha, exitAlpha),
        }}
      >
        <svg
          viewBox="0 0 1080 1920"
          preserveAspectRatio="xMidYMid slice"
          style={{
            width: "100%",
            height: "100%",
            transform: `scale(${scaleZoom})`,
          }}
        >
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="1080" height="1920" fill="white" />
              <circle cx="348" cy="960" r="326" fill="black" />
              <circle cx="732" cy="960" r="326" fill="black" />
            </mask>
            <radialGradient id={`${maskId}-vignette`} cx="50%" cy="50%" r="50%">
              <stop offset="82%" stopColor="#000000" stopOpacity="0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
            </radialGradient>
          </defs>
          <rect
            x="0"
            y="0"
            width="1080"
            height="1920"
            fill={matteColor}
            mask={`url(#${maskId})`}
          />
          {/* Subtle inner lens edge falloff */}
          <circle cx="348" cy="960" r="326" fill={`url(#${maskId}-vignette)`} />
          <circle cx="732" cy="960" r="326" fill={`url(#${maskId}-vignette)`} />
        </svg>
      </AbsoluteFill>
    );
  }

  // Mechanical overlapping camera-aperture iris blades (Reel 2 pupil contraction)
  const computedOpen =
    openProgress !== undefined
      ? Math.max(0, Math.min(1, openProgress))
      : interpolate(frame, [startFrame, startFrame + Math.max(1, durationFrames)], [1, 0.08], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.inOut(Easing.cubic),
        });

  if (openProgress === undefined && frame < startFrame) {
    return null;
  }

  const cx = 540;
  const cy = 960;
  const maxRadius = 1120;
  const apertureRadius = 42 + computedOpen * 740;
  const bladeCount = 8;
  const spinDeg = (1 - computedOpen) * 44;

  const blades: React.ReactNode[] = [];
  for (let i = 0; i < bladeCount; i++) {
    const a0 = (i / bladeCount) * 360 + spinDeg;
    const rad0 = (a0 * Math.PI) / 180;
    const rad1 = ((a0 + 360 / bladeCount + 26) * Math.PI) / 180;

    // Blade inner tangent chord + outer housing arc polygon
    const ix0 = cx + Math.cos(rad0) * apertureRadius;
    const iy0 = cy + Math.sin(rad0) * apertureRadius;
    const ix1 = cx + Math.cos(rad1) * (apertureRadius * 1.16);
    const iy1 = cy + Math.sin(rad1) * (apertureRadius * 1.16);
    const ox1 = cx + Math.cos(rad1) * maxRadius;
    const oy1 = cy + Math.sin(rad1) * maxRadius;
    const ox0 = cx + Math.cos(rad0) * maxRadius;
    const oy0 = cy + Math.sin(rad0) * maxRadius;

    const points = `${ix0.toFixed(1)},${iy0.toFixed(1)} ${ix1.toFixed(1)},${iy1.toFixed(1)} ${ox1.toFixed(1)},${oy1.toFixed(1)} ${ox0.toFixed(1)},${oy0.toFixed(1)}`;
    blades.push(
      <polygon
        key={i}
        points={points}
        fill={bladeColor}
        stroke={bladeEdgeColor}
        strokeWidth={4}
        strokeLinejoin="round"
      />
    );
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <svg
        viewBox="0 0 1080 1920"
        preserveAspectRatio="xMidYMid slice"
        style={{ width: "100%", height: "100%" }}
      >
        {blades}
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 4. WhiteFlashOverlay — Crisp 4-Frame Match-Cut Flash (Reel 3)
// ---------------------------------------------------------------------------

export interface WhiteFlashOverlayProps {
  startFrame: number;
  /** Default 4 frames (matching Reel 3 t = 48.33s forensic timing). */
  durationFrames?: number;
  peakOpacity?: number;
  color?: string;
}

export const WhiteFlashOverlay: React.FC<WhiteFlashOverlayProps> = ({
  startFrame,
  durationFrames = 4,
  peakOpacity = 1.0,
  color = "#FFFFFF",
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) {
    return null;
  }

  const peakFrame = Math.min(1, durationFrames - 1);
  const opacity =
    local <= peakFrame
      ? peakOpacity
      : interpolate(local, [peakFrame, durationFrames], [peakOpacity, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.out(Easing.quad),
        });

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        backgroundColor: color,
        opacity,
      }}
    />
  );
};

// ---------------------------------------------------------------------------
// 5. TimelapseStrobe — Rhythmic Day/Night Strobe Pulses (Reel 4)
// ---------------------------------------------------------------------------

export interface TimelapseStrobeProps {
  startFrame: number;
  durationFrames: number;
  /** Frames per day-night strobe cycle. Default: 16 (0.53s @30fps, Reel 4 exact timing). */
  pulseIntervalFrames?: number;
  nightTintColor?: string;
  nightPeakOpacity?: number;
  dayFlashOpacity?: number;
}

export const TimelapseStrobe: React.FC<TimelapseStrobeProps> = ({
  startFrame,
  durationFrames,
  pulseIntervalFrames = 16,
  nightTintColor = "#0A1E5A",
  nightPeakOpacity = 0.62,
  dayFlashOpacity = 0.28,
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) {
    return null;
  }

  const interval = Math.max(4, pulseIntervalFrames);
  const phase = (local % interval) / interval;

  // Smooth envelope at start/end of timelapse sequence
  const env = Math.min(
    interpolate(local, [0, 3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    interpolate(local, [durationFrames - 4, durationFrames], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  // Brief bright dawn snap at phase 0..0.16, deep cobalt night wave peaking at phase 0.55
  const dawnFlash =
    phase < 0.16
      ? interpolate(phase, [0, 0.05, 0.16], [0, dayFlashOpacity, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;

  const nightWash =
    Math.pow(Math.max(0, Math.sin((phase - 0.12) * Math.PI)), 1.6) * nightPeakOpacity;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          backgroundColor: nightTintColor,
          opacity: nightWash * env,
          mixBlendMode: "multiply",
        }}
      />
      <AbsoluteFill
        style={{
          backgroundColor: "#FFF2D6",
          opacity: dawnFlash * env,
          mixBlendMode: "screen",
        }}
      />
    </AbsoluteFill>
  );
};
