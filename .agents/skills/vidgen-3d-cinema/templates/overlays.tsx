import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// ---------------------------------------------------------------------------
// Shared Contracts
// ---------------------------------------------------------------------------

export interface CaptionChunk {
  /** 1-3 words (max 4), natural sentence case with punctuation. */
  text: string;
  /** Inclusive start frame. */
  startFrame: number;
  /** Exclusive end frame. */
  endFrame: number;
}

const CAPTION_FONT_STACK =
  '"Montserrat", "Poppins", "Fredoka", "Segoe UI", "Arial Black", sans-serif';

// ---------------------------------------------------------------------------
// 1. PopCaptions — Clean 1-3 Word Stroked Reels Captions (All 7 Reels)
// ---------------------------------------------------------------------------

export interface PopCaptionsProps {
  chunks: CaptionChunk[];
  /** Toggle captions cleanly without stripping component wiring. Default: true. */
  enabled?: boolean;
  /**
   * "pop": Exact 3-frame overshoot settle (1.13 -> 1.05 -> 1.00, Reels 1-5).
   * "hard-cut": Instant crisp swap at 1.00 scale (Reels 6-7).
   */
  style?: "pop" | "hard-cut";
  /** Vertical center in percent of frame height. Default: 69.5 (safe band 68.5-71.5%). */
  yPercent?: number;
}

export const PopCaptions: React.FC<PopCaptionsProps> = ({
  chunks,
  enabled = true,
  style = "pop",
  yPercent = 69.5,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();

  if (!enabled || chunks.length === 0) {
    return null;
  }

  const active = chunks.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!active || active.text.trim().length === 0) {
    return null;
  }

  const scaleFactor = width / 1080;
  const fontSize = Math.round(62 * scaleFactor); // ~3.23% of 1920px height
  const strokeWidth = Math.max(4, Math.round(14 * scaleFactor)); // Outer stroke via paintOrder
  const shadowBlur = Math.round(12 * scaleFactor);
  const shadowOffsetY = Math.round(5 * scaleFactor);

  const localFrame = frame - active.startFrame;
  let popScale = 1.0;
  if (style === "pop") {
    if (localFrame === 0) popScale = 1.13;
    else if (localFrame === 1) popScale = 1.05;
    else popScale = 1.0;
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: `${yPercent}%`,
          width: "88%",
          transform: `translate(-50%, -50%) scale(${popScale})`,
          transformOrigin: "center center",
          textAlign: "center",
          fontFamily: CAPTION_FONT_STACK,
          fontWeight: 900,
          fontSize,
          lineHeight: 1.08,
          letterSpacing: "-0.015em",
          color: "#FFFFFF",
          WebkitTextStroke: `${strokeWidth}px #000000`,
          paintOrder: "stroke fill",
          textShadow: `0 ${shadowOffsetY}px ${shadowBlur}px rgba(0, 0, 0, 0.72)`,
          whiteSpace: "pre-wrap",
          userSelect: "none",
        }}
      >
        {active.text}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 2. StatusPill — Dark-Glass Neon-Bordered Capsule HUD (Reel 1)
// ---------------------------------------------------------------------------

export type StatusPillTone = "cyan" | "red" | "green" | "gold";
export type StatusPillIcon = "check" | "x" | "alert" | "spark";

export interface StatusPillProps {
  label: string;
  tone: StatusPillTone;
  visibleFrom: number;
  visibleTo: number;
  xPercent?: number;
  yPercent?: number;
  icon?: StatusPillIcon;
}

const PILL_TONE_HEX: Record<StatusPillTone, string> = {
  cyan: "#5EBACC",
  red: "#FD5B51",
  green: "#4CD964",
  gold: "#F3C636",
};

const PillIconSvg: React.FC<{ icon: StatusPillIcon; color: string; size: number }> = ({
  icon,
  color,
  size,
}) => {
  switch (icon) {
    case "check":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M4.5 12.5L9.5 17.5L19.5 6.5"
            stroke={color}
            strokeWidth={3.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "x":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M6 6L18 18M18 6L6 18"
            stroke={color}
            strokeWidth={3.4}
            strokeLinecap="round"
          />
        </svg>
      );
    case "alert":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3.5L21 19.5H3L12 3.5Z"
            stroke={color}
            strokeWidth={2.6}
            strokeLinejoin="round"
          />
          <line x1="12" y1="9.5" x2="12" y2="14" stroke={color} strokeWidth={2.6} strokeLinecap="round" />
          <circle cx="12" cy="17" r="1.3" fill={color} />
        </svg>
      );
    case "spark":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.5L14.5 9.5L21.5 12L14.5 14.5L12 21.5L9.5 14.5L2.5 12L9.5 9.5L12 2.5Z"
            fill={color}
          />
        </svg>
      );
  }
};

export const StatusPill: React.FC<StatusPillProps> = ({
  label,
  tone,
  visibleFrom,
  visibleTo,
  xPercent = 50,
  yPercent = 24,
  icon,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();

  if (frame < visibleFrom || frame >= visibleTo) {
    return null;
  }

  const s = width / 1080;
  const accent = PILL_TONE_HEX[tone];
  const localIn = frame - visibleFrom;
  const localOut = visibleTo - frame;

  const enterScale =
    localIn === 0 ? 0.72 : localIn === 1 ? 1.1 : localIn === 2 ? 1.03 : 1.0;
  const exitOpacity =
    localOut <= 3
      ? interpolate(localOut, [0, 3], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;
  const enterOpacity = interpolate(localIn, [0, 2], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const padY = Math.round(14 * s);
  const padX = Math.round(30 * s);
  const borderW = Math.max(2, Math.round(4.5 * s));
  const fontSize = Math.round(36 * s);
  const iconSize = Math.round(34 * s);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: `${xPercent}%`,
          top: `${yPercent}%`,
          transform: `translate(-50%, -50%) scale(${enterScale})`,
          opacity: Math.min(enterOpacity, exitOpacity),
          display: "inline-flex",
          alignItems: "center",
          gap: Math.round(12 * s),
          padding: `${padY}px ${padX}px`,
          borderRadius: 9999,
          backgroundColor: "rgba(26, 34, 47, 0.92)",
          border: `${borderW}px solid ${accent}`,
          boxShadow: `0 ${Math.round(8 * s)}px ${Math.round(24 * s)}px rgba(0, 0, 0, 0.45), 0 0 ${Math.round(16 * s)}px ${accent}55`,
          fontFamily: CAPTION_FONT_STACK,
          fontWeight: 800,
          fontSize,
          letterSpacing: "0.04em",
          color: "#FFFFFF",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        }}
      >
        <span>{label}</span>
        {icon ? <PillIconSvg icon={icon} color={accent} size={iconSize} /> : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 3. ProgressMiniMap — Top Safe-Zone Elevation / Milestone HUD (Reel 1)
// ---------------------------------------------------------------------------

export interface ProgressMiniMapProps {
  /** Normalized progress 0..1 across the track. */
  progress: number;
  /** Normalized milestone positions in [0..1]. Default: [0.15, 0.5, 0.85]. */
  milestones?: number[];
  /** Optional concise header label (e.g. "3 HILLS" or "STAGE 2"). */
  label?: string;
  enabled?: boolean;
}

export const ProgressMiniMap: React.FC<ProgressMiniMapProps> = ({
  progress,
  milestones = [0.2, 0.5, 0.8],
  label,
  enabled = true,
}) => {
  const { width } = useVideoConfig();

  if (!enabled) {
    return null;
  }

  const s = width / 1080;
  const clamped = Math.max(0, Math.min(1, progress));
  const boxWidth = Math.round(490 * s);
  const boxHeight = Math.round(118 * s);
  const padX = 28;
  const viewW = 460;
  const viewH = 86;
  const usableW = viewW - padX * 2;

  // Build smooth rolling-hill elevation profile polyline across milestones
  const sampleCount = 48;
  const curveY = (u: number): number => {
    const hillCount = Math.max(1, milestones.length);
    const wave = Math.sin(u * Math.PI * hillCount * 2 - Math.PI * 0.5) * 0.5 + 0.5;
    const baseSlope = 64 - u * 16;
    return baseSlope - wave * 28;
  };

  const fullPoints: string[] = [];
  const activePoints: string[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const x = padX + u * usableW;
    const y = curveY(u);
    fullPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (u <= clamped + 0.001) {
      activePoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }
  const dotX = padX + clamped * usableW;
  const dotY = curveY(clamped);
  activePoints.push(`${dotX.toFixed(1)},${dotY.toFixed(1)}`);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Strictly inside y = 6%..13% top-center safe band */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "6.4%",
          width: boxWidth,
          height: boxHeight,
          transform: "translateX(-50%)",
          backgroundColor: "rgba(26, 34, 47, 0.90)",
          border: `${Math.max(2, Math.round(3 * s))}px solid rgba(94, 186, 204, 0.65)`,
          borderRadius: Math.round(22 * s),
          boxShadow: `0 ${Math.round(8 * s)}px ${Math.round(22 * s)}px rgba(0, 0, 0, 0.45)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: `${Math.round(6 * s)}px ${Math.round(14 * s)}px`,
        }}
      >
        {label ? (
          <div
            style={{
              fontFamily: CAPTION_FONT_STACK,
              fontWeight: 800,
              fontSize: Math.round(20 * s),
              letterSpacing: "0.08em",
              color: "#CFE6EE",
              textTransform: "uppercase",
              marginBottom: Math.round(2 * s),
              lineHeight: 1,
            }}
          >
            {label}
          </div>
        ) : null}

        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          style={{ width: "100%", height: label ? "72%" : "86%", overflow: "visible" }}
        >
          {/* Base full route */}
          <polyline
            points={fullPoints.join(" ")}
            fill="none"
            stroke="rgba(255, 255, 255, 0.32)"
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Completed gold segment */}
          <polyline
            points={activePoints.join(" ")}
            fill="none"
            stroke="#F3C636"
            strokeWidth={6.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Milestone dots */}
          {milestones.map((m, idx) => {
            const mu = Math.max(0, Math.min(1, m));
            const mx = padX + mu * usableW;
            const my = curveY(mu);
            const reached = clamped >= mu - 0.005;
            return (
              <g key={idx}>
                <circle
                  cx={mx}
                  cy={my}
                  r={7}
                  fill={reached ? "#F3C636" : "#1A222F"}
                  stroke={reached ? "#FFFFFF" : "rgba(255,255,255,0.55)"}
                  strokeWidth={2.5}
                />
                <text
                  x={mx}
                  y={my + 22}
                  textAnchor="middle"
                  fill={reached ? "#F3C636" : "rgba(255,255,255,0.65)"}
                  fontFamily={CAPTION_FONT_STACK}
                  fontWeight={800}
                  fontSize={16}
                >
                  {idx + 1}
                </text>
              </g>
            );
          })}
          {/* Live active tracker pin */}
          <circle cx={dotX} cy={dotY} r={12} fill="#5EBACC" fillOpacity={0.35} />
          <circle cx={dotX} cy={dotY} r={7.5} fill="#FFFFFF" stroke="#5EBACC" strokeWidth={3.5} />
        </svg>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 4. EndCardCta — Brand-Agnostic Upper-Mid Stacked CTA Overlay
// ---------------------------------------------------------------------------

export interface EndCardCtaProps {
  /** Primary bold headline (e.g. brand/action callout; never hardcoded). */
  headline: string;
  /** Optional supporting subline directly beneath headline. */
  subline?: string;
  /** Optional rounded action pill below the subline. */
  pillText?: string;
  /** Accent highlight color for headline & pill. Default: "#FBB056". */
  accentColor?: string;
  /** Frame when the CTA animates in. */
  startFrame: number;
  enabled?: boolean;
}

export const EndCardCta: React.FC<EndCardCtaProps> = ({
  headline,
  subline,
  pillText,
  accentColor = "#FBB056",
  startFrame,
  enabled = true,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();

  if (!enabled || frame < startFrame || headline.trim().length === 0) {
    return null;
  }

  const s = width / 1080;
  const local = frame - startFrame;
  const opacity = interpolate(local, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const translateY = interpolate(local, [0, 8], [26 * s, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const popScale = interpolate(local, [0, 4, 8], [0.9, 1.04, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const headlineSize = Math.round(108 * s);
  const sublineSize = Math.round(42 * s);
  const strokeHeadline = Math.max(5, Math.round(16 * s));
  const strokeSubline = Math.max(3, Math.round(9 * s));

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "27%",
          width: "86%",
          transform: `translate(-50%, -50%) translateY(${translateY}px) scale(${popScale})`,
          opacity,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: Math.round(14 * s),
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontFamily: CAPTION_FONT_STACK,
            fontWeight: 900,
            fontSize: headlineSize,
            lineHeight: 0.96,
            letterSpacing: "-0.02em",
            color: accentColor,
            WebkitTextStroke: `${strokeHeadline}px #000000`,
            paintOrder: "stroke fill",
            textShadow: `0 ${Math.round(10 * s)}px ${Math.round(24 * s)}px rgba(0, 0, 0, 0.58)`,
          }}
        >
          {headline}
        </div>

        {subline ? (
          <div
            style={{
              fontFamily: CAPTION_FONT_STACK,
              fontWeight: 800,
              fontSize: sublineSize,
              lineHeight: 1.18,
              color: "#FFFFFF",
              WebkitTextStroke: `${strokeSubline}px #000000`,
              paintOrder: "stroke fill",
              textShadow: `0 ${Math.round(6 * s)}px ${Math.round(16 * s)}px rgba(0, 0, 0, 0.62)`,
              maxWidth: "92%",
            }}
          >
            {subline}
          </div>
        ) : null}

        {pillText ? (
          <div
            style={{
              marginTop: Math.round(8 * s),
              padding: `${Math.round(14 * s)}px ${Math.round(36 * s)}px`,
              borderRadius: 9999,
              backgroundColor: accentColor,
              border: `${Math.max(2, Math.round(4 * s))}px solid #000000`,
              boxShadow: `0 ${Math.round(8 * s)}px ${Math.round(20 * s)}px rgba(0, 0, 0, 0.48)`,
              fontFamily: CAPTION_FONT_STACK,
              fontWeight: 900,
              fontSize: Math.round(34 * s),
              color: "#111418",
              letterSpacing: "0.02em",
            }}
          >
            {pillText}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
