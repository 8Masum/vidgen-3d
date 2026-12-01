import React, { useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { LIGHTING_MOODS, LightingRig, type LightingMoodId } from "./lightingMoods";
import {
  CHARACTER_LAYER,
  SELECTIVE_INK_LAYER,
  SkyDome,
  VidGenPostStack,
} from "./cutawayAndPost";
import {
  CharacterActor,
  type CharacterConfig,
  type CharacterPose,
  type CharacterRigStyle,
} from "./characterRig";
import {
  CameraDriver,
  evaluateCamera,
  type CameraGrammar,
  type CameraKeyframe,
} from "./cameraRig";
import {
  FogWipeOverlay,
  SunGlareWhiteout,
  WhiteFlashOverlay,
} from "./transitions";
import {
  EndCardCta,
  PopCaptions,
  ProgressMiniMap,
  StatusPill,
  type CaptionChunk,
} from "./overlays";
import {
  HEIGHT,
  STARTER_TIMELINE,
  WIDTH,
  getActiveShot,
  type ShotSpec,
  type VidGenTimelineConfig,
} from "./timeline";

const CAMERA_NEAR = 0.15;
const CAMERA_FAR = 1200;

/** Convert world-meter focus distances into `@react-three/postprocessing` DepthOfField's normalized `[0..1]` range. */
function normalizeDofFocusDistance(distanceOrNormalized: number): number {
  const normalized =
    distanceOrNormalized > 1
      ? (distanceOrNormalized - CAMERA_NEAR) / (CAMERA_FAR - CAMERA_NEAR)
      : distanceOrNormalized;
  return Math.max(0, Math.min(1, normalized));
}

export interface VidGenSceneProps {
  timeline?: VidGenTimelineConfig;
  renderWorld?: (ctx: {
    frame: number;
    shot: ShotSpec;
    mood: LightingMoodId;
  }) => React.ReactNode;
}

/** Minimal outlineless stylized PBR stage — replace via `renderWorld` for each custom story set. */
const DefaultDioramaStage: React.FC<{ mood: LightingMoodId }> = ({ mood }) => {
  const isHolo = mood === "hologramGrid";
  const groundColor = isHolo
    ? "#071426"
    : mood === "goldenBacklit"
      ? "#5E8428"
      : "#4E8E2A";
  const pathColor = isHolo ? "#0C243D" : "#B5936E";

  return (
    <group name="starter-diorama-stage">
      {/* Main outlineless PBR ground plane receiving real directional shadows */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={groundColor} roughness={0.86} metalness={0.04} />
      </mesh>

      {/* Center dirt/stone pathway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[3.4, 32]} />
        <meshStandardMaterial color={pathColor} roughness={0.92} metalness={0.02} />
      </mesh>

      {/* Stylized plinth prop (example of outlineless PBR world architecture) */}
      <mesh position={[-2.1, 0.65, -1.8]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 1.3, 1.2]} />
        <meshStandardMaterial
          color={isHolo ? "#38788F" : "#D4B68C"}
          roughness={isHolo ? 0.25 : 0.72}
          metalness={isHolo ? 0.35 : 0.08}
        />
      </mesh>

      {/* Selective-ink demo prop: enable layer 0 + SELECTIVE_INK_LAYER so camera always renders it */}
      <mesh
        position={[2.2, 0.45, -1.6]}
        ref={(m) => {
          if (m) {
            m.layers.enable(0);
            m.layers.enable(SELECTIVE_INK_LAYER);
          }
        }}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.45, 0.5, 0.9, 16]} />
        <meshStandardMaterial color="#C8913E" roughness={0.35} metalness={0.55} />
      </mesh>
    </group>
  );
};

interface InnerStageProps {
  timeline: VidGenTimelineConfig;
  frame: number;
  fps: number;
  renderWorld?: VidGenSceneProps["renderWorld"];
}

const InnerStage: React.FC<InnerStageProps> = ({
  timeline,
  frame,
  fps,
  renderWorld,
}) => {
  const shot = getActiveShot(timeline.shots, frame);
  const mood: LightingMoodId = shot.mood;

  // Evaluate camera synchronously for this frame so single-frame Remotion stills never lag behind.
  const camState = evaluateCamera(timeline.cameraKeyframes, frame, fps);

  // Validate mood lookup from LIGHTING_MOODS and reference CHARACTER_LAYER contract.
  const moodSpec = LIGHTING_MOODS[mood];
  void CHARACTER_LAYER;

  const rawFocusDistance = shot.dofFocusDistance ?? camState.focusDist;
  const dofFocusDistance = normalizeDofFocusDistance(rawFocusDistance);
  const bokehScale = shot.dofBokehScale ?? 1.8;

  // CharacterActor enables layers 0 & CHARACTER_LAYER internally on its rig meshes.
  const characterNodes = useMemo(
    () =>
      timeline.characters.map((cfg: CharacterConfig) => {
        const pose: CharacterPose = timeline.poseAt(cfg.id, frame);
        return <CharacterActor key={cfg.id} config={cfg} pose={pose} />;
      }),
    [timeline, frame]
  );

  return (
    <>
      <color attach="background" args={[moodSpec.fogColor]} />
      <SkyDome mood={mood} />
      <LightingRig mood={mood} />

      <CameraDriver
        keyframes={timeline.cameraKeyframes}
        frame={frame}
        fps={fps}
      />

      {renderWorld ? (
        renderWorld({ frame, shot, mood })
      ) : (
        <DefaultDioramaStage mood={mood} />
      )}

      {characterNodes}

      <VidGenPostStack
        mood={mood}
        dofFocusDistance={dofFocusDistance}
        dofBokehScale={bokehScale}
        flashbackGrain={Boolean(shot.flashbackGrain)}
        whipBlurStrength={Math.max(0, Math.min(1, camState.whipVelocity))}
        selectiveInk={Boolean(shot.selectiveInk)}
      />
    </>
  );
};

export const VidGenScene: React.FC<VidGenSceneProps> = ({
  timeline = STARTER_TIMELINE,
  renderWorld,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const progress = Math.min(1, Math.max(0, frame / Math.max(1, timeline.totalFrames - 1)));

  // Reference type contracts so template bundling preserves strict compile checks.
  const _grammar: CameraGrammar = timeline.cameraGrammar;
  const _rigStyle: CharacterRigStyle = timeline.rigStyle;
  const _keyframes: CameraKeyframe[] = timeline.cameraKeyframes;
  const _captions: CaptionChunk[] = timeline.captions;
  void _grammar;
  void _rigStyle;
  void _keyframes;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B1018" }}>
      <ThreeCanvas
        width={WIDTH}
        height={HEIGHT}
        shadows
        gl={{
          antialias: true,
          stencil: false,
          powerPreference: "high-performance",
          toneMapping: THREE.NoToneMapping,
        }}
        camera={{ fov: 40, near: CAMERA_NEAR, far: CAMERA_FAR }}
      >
        <InnerStage
          timeline={timeline}
          frame={frame}
          fps={fps}
          renderWorld={renderWorld}
        />
      </ThreeCanvas>

      {timeline.transitions.map((t) => {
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
        return (
          <WhiteFlashOverlay
            key={t.id}
            startFrame={t.startFrame}
            durationFrames={t.durationFrames}
          />
        );
      })}

      <ProgressMiniMap
        progress={progress}
        milestones={[0.33, 0.66, 1]}
        enabled={timeline.miniMapEnabled}
      />

      {timeline.statusPills.map((pill) => (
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

      <PopCaptions
        chunks={_captions}
        enabled={timeline.captionsEnabled}
        style={timeline.captionStyle}
        yPercent={69.5}
      />

      {timeline.cta ? (
        <EndCardCta
          headline={timeline.cta.headline}
          subline={timeline.cta.subline}
          pillText={timeline.cta.pillText}
          accentColor={timeline.cta.accentColor}
          startFrame={timeline.cta.startFrame}
          enabled={timeline.cta.enabled}
        />
      ) : null}
    </AbsoluteFill>
  );
};
