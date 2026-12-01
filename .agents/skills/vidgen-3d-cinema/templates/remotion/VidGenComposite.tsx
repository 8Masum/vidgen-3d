import React from "react";
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from "remotion";
import {
  EndCardCta,
  PopCaptions,
  ProgressMiniMap,
  StatusPill,
  type CaptionChunk,
} from "../overlays";
import {
  BinocularApertureMask,
  FogWipeOverlay,
  SunGlareWhiteout,
  TimelapseStrobe,
  WhiteFlashOverlay,
} from "../transitions";

export interface CompositeStatusPill {
  id: string;
  label: string;
  tone: "cyan" | "red" | "green" | "gold";
  visibleFrom: number;
  visibleTo: number;
  xPercent?: number;
  yPercent?: number;
  icon?: "check" | "x" | "alert" | "spark";
}

export interface CompositeTransition {
  id: string;
  kind: "fog-wipe" | "sun-whiteout" | "white-flash" | "binocular" | "iris" | "timelapse";
  startFrame: number;
  durationFrames: number;
}

export interface VidGenCompositeConfig {
  /** Path inside Remotion `public/` (loaded via `staticFile(plateSrc)`), e.g. `plates/scene.mp4`. */
  plateSrc: string;
  totalFrames: number;
  captionsEnabled: boolean;
  captionStyle: "pop" | "hard-cut";
  captions: CaptionChunk[];
  miniMapEnabled?: boolean;
  milestones?: number[];
  statusPills?: CompositeStatusPill[];
  transitions?: CompositeTransition[];
  cta?: {
    headline: string;
    subline?: string;
    pillText?: string;
    accentColor?: string;
    startFrame: number;
    enabled: boolean;
  };
}

/**
 * Remotion 2D Compositor layered cleanly over a Blender EEVEE rendered 3D plate (`<OffthreadVideo>`).
 * Edit captions, dark-glass status pills, transitions, and CTAs in seconds without re-rendering 3D!
 */
export const VidGenComposite: React.FC<{ config: VidGenCompositeConfig }> = ({
  config,
}) => {
  const frame = useCurrentFrame();
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, config.totalFrames - 1)));

  return (
    <AbsoluteFill style={{ backgroundColor: "#090C12" }}>
      {/* Layer 1: Rendered Blender EEVEE 3D plate (never <Video>, always <OffthreadVideo>) */}
      <OffthreadVideo
        src={staticFile(config.plateSrc)}
        muted
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />

      {/* Layer 2: Environmental 2D optical transitions */}
      {(config.transitions ?? []).map((t) => {
        if (t.kind === "fog-wipe") {
          return (
            <FogWipeOverlay
              key={t.id}
              startFrame={t.startFrame}
              durationFrames={t.durationFrames}
            />
          );
        }
        if (t.kind === "sun-whiteout") {
          return (
            <SunGlareWhiteout
              key={t.id}
              startFrame={t.startFrame}
              durationFrames={t.durationFrames}
            />
          );
        }
        if (t.kind === "binocular" || t.kind === "iris") {
          return (
            <BinocularApertureMask
              key={t.id}
              mode={t.kind}
              startFrame={t.startFrame}
              endFrame={t.startFrame + t.durationFrames}
            />
          );
        }
        if (t.kind === "timelapse") {
          return (
            <TimelapseStrobe
              key={t.id}
              startFrame={t.startFrame}
              durationFrames={t.durationFrames}
            />
          );
        }
        return (
          <WhiteFlashOverlay
            key={t.id}
            startFrame={t.startFrame}
            durationFrames={t.durationFrames}
          />
        );
      })}

      {/* Layer 3: Optional top-safe progress mini-map (y = 6%-13%) */}
      <ProgressMiniMap
        progress={progress}
        milestones={config.milestones ?? [0.33, 0.66, 1]}
        enabled={Boolean(config.miniMapEnabled)}
      />

      {/* Layer 4: Dark-glass neon-bordered status pills */}
      {(config.statusPills ?? []).map((pill) => (
        <StatusPill
          key={pill.id}
          label={pill.label}
          tone={pill.tone}
          visibleFrom={pill.visibleFrom}
          visibleTo={pill.visibleTo}
          xPercent={pill.xPercent}
          yPercent={pill.yPercent}
          icon={pill.icon}
        />
      ))}

      {/* Layer 5: Clean lower-third Reels Pop Captions (y = 69.5%) */}
      <PopCaptions
        chunks={config.captions}
        enabled={config.captionsEnabled}
        style={config.captionStyle}
        yPercent={69.5}
      />

      {/* Layer 6: Brand-agnostic optional End Card CTA */}
      {config.cta ? (
        <EndCardCta
          headline={config.cta.headline}
          subline={config.cta.subline}
          pillText={config.cta.pillText}
          accentColor={config.cta.accentColor}
          startFrame={config.cta.startFrame}
          enabled={config.cta.enabled}
        />
      ) : null}
    </AbsoluteFill>
  );
};
