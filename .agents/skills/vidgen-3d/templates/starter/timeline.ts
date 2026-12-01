import type { LightingMoodId } from "./lightingMoods";
import type { CameraGrammar, CameraKeyframe } from "./cameraRig";
import type { CharacterConfig, CharacterPose, CharacterRigStyle } from "./characterRig";
import type { CaptionChunk } from "./overlays";

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface ShotSpec {
  id: string;
  startFrame: number;
  endFrame: number;
  mood: LightingMoodId;
  dofFocusDistance?: number;
  dofBokehScale?: number;
  flashbackGrain?: boolean;
  selectiveInk?: boolean;
}

export interface StatusPillCue {
  id: string;
  label: string;
  tone: "cyan" | "red" | "green" | "gold";
  visibleFrom: number;
  visibleTo: number;
  xPercent?: number;
  yPercent?: number;
  icon?: "check" | "x" | "alert" | "spark";
}

export interface TransitionCue {
  id: string;
  kind: "fog-wipe" | "sun-whiteout" | "white-flash";
  startFrame: number;
  durationFrames: number;
}

export interface VidGenTimelineConfig {
  totalFrames: number;
  fps: number;
  cameraGrammar: CameraGrammar;
  rigStyle: CharacterRigStyle;
  captionsEnabled: boolean;
  captionStyle: "pop" | "hard-cut";
  miniMapEnabled: boolean;
  shots: ShotSpec[];
  cameraKeyframes: CameraKeyframe[];
  characters: CharacterConfig[];
  poseAt: (characterId: string, frame: number) => CharacterPose;
  captions: CaptionChunk[];
  statusPills: StatusPillCue[];
  transitions: TransitionCue[];
  cta?: {
    headline: string;
    subline?: string;
    pillText?: string;
    accentColor?: string;
    startFrame: number;
    enabled: boolean;
  };
}

/** Convert a spoken timestamp (seconds) into a 30 fps frame index with 0-3 frame visual anticipation lead. */
export function frameAt(seconds: number, leadFrames = -2, fps = FPS): number {
  return Math.max(0, Math.round(seconds * fps) + leadFrames);
}

/** Group word-level timestamps (`words.json`) into crisp 1-3 word Reels caption chunks. */
export function buildCaptionChunks(
  words: WordTiming[],
  maxWordsPerChunk = 3,
  fps = FPS
): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  let i = 0;
  while (i < words.length) {
    const group: WordTiming[] = [];
    while (i < words.length && group.length < maxWordsPerChunk) {
      const current = words[i];
      group.push(current);
      i += 1;
      if (/[.!?,;:]$/.test(current.word)) {
        break;
      }
    }
    if (group.length > 0) {
      chunks.push({
        text: group.map((w) => w.word).join(" "),
        startFrame: Math.max(0, Math.round(group[0].start * fps)),
        endFrame: Math.max(
          Math.round(group[0].start * fps) + 2,
          Math.round(group[group.length - 1].end * fps)
        ),
      });
    }
  }
  return chunks;
}

export function getActiveShot(shots: ShotSpec[], frame: number): ShotSpec {
  for (const shot of shots) {
    if (frame >= shot.startFrame && frame < shot.endFrame) {
      return shot;
    }
  }
  return shots[shots.length - 1];
}

/** Deterministic 3-beat starter timeline (180 frames = 6.0 s at 30 fps) ready to customize. */
export const STARTER_TIMELINE: VidGenTimelineConfig = {
  totalFrames: 180,
  fps: FPS,
  cameraGrammar: "whip-hybrid",
  rigStyle: "peach-tube",
  captionsEnabled: true,
  captionStyle: "pop",
  miniMapEnabled: false,
  shots: [
    {
      id: "beat-1-hook",
      startFrame: 0,
      endFrame: 60,
      mood: "dayPbr",
      dofFocusDistance: 5.5,
      dofBokehScale: 2.2,
    },
    {
      id: "beat-2-xray-proof",
      startFrame: 60,
      endFrame: 120,
      mood: "hologramGrid",
      dofFocusDistance: 5.0,
      dofBokehScale: 1.5,
    },
    {
      id: "beat-3-golden-payoff",
      startFrame: 120,
      endFrame: 180,
      mood: "goldenBacklit",
      dofFocusDistance: 4.8,
      dofBokehScale: 2.6,
    },
  ],
  cameraKeyframes: [
    {
      frame: 0,
      pos: [0.2, 2.0, 6.2],
      lookAt: [0, 1.35, 0],
      fov: 40,
      rollDeg: 0,
      ease: "smooth",
      creepSpeed: 0.0025,
    },
    {
      frame: 52,
      pos: [1.1, 2.25, 5.4],
      lookAt: [0, 1.35, 0],
      fov: 38,
      rollDeg: -2,
      ease: "whip",
      creepSpeed: 0.002,
    },
    {
      frame: 60,
      pos: [-1.4, 2.1, 5.2],
      lookAt: [0, 1.3, 0],
      fov: 36,
      rollDeg: 2,
      ease: "smooth",
      creepSpeed: 0.003,
    },
    {
      frame: 120,
      pos: [0.3, 1.9, 4.9],
      lookAt: [0, 1.45, 0],
      fov: 37,
      rollDeg: 0,
      ease: "whip",
      creepSpeed: 0.0025,
      shakeAt: 120,
      shakeAmp: 0.04,
    },
    {
      frame: 180,
      pos: [0.15, 1.85, 4.35],
      lookAt: [0, 1.45, 0],
      fov: 36,
      rollDeg: 0,
      ease: "smooth",
      creepSpeed: 0.002,
    },
  ],
  characters: [
    {
      id: "hero",
      style: "peach-tube",
      height: 1.75,
      torsoShape: "capsule",
      shirtColor: "#1D6FA5",
      pantsColor: "#E8E2D4",
      outlineColor: "#1A0A0F",
      outlineThickness: 0.032,
      hat: "straw",
      hatColor: "#E8C36B",
      faceOptions: {
        skinStyle: "peach-tube",
        blush: true,
        freckles: true,
      },
    },
  ],
  poseAt: (_characterId: string, frame: number): CharacterPose => {
    const walkPhase = frame < 60 ? frame * 0.16 : 0;
    const isBlinking = frame % 78 >= 74;
    const expression =
      frame < 60 ? "determined" : frame < 120 ? "skeptical" : "grin";
    return {
      position: [0, 0, 0],
      bodyYaw: frame >= 60 && frame < 120 ? -0.22 : 0.12,
      headYaw: Math.sin(frame * 0.05) * 0.12,
      headPitch: 0,
      walkPhase,
      squashY: 1 + Math.sin(frame * 0.25) * (frame < 60 ? 0.03 : 0.008),
      armLAngle: -0.25 + Math.sin(frame * 0.16) * 0.2,
      armRAngle: frame >= 120 ? -1.1 : 0.25 - Math.sin(frame * 0.16) * 0.2,
      legLAngle: Math.sin(walkPhase) * 0.3,
      legRAngle: -Math.sin(walkPhase) * 0.3,
      expression: isBlinking ? "blinking" : expression,
      blink: isBlinking,
      angerFlush: 0,
      sweatDrop: false,
      sootSmudge: false,
      leanZ: 0,
    };
  },
  captions: [
    { text: "One small trick", startFrame: 4, endFrame: 32 },
    { text: "changes everything.", startFrame: 33, endFrame: 58 },
    { text: "Look inside", startFrame: 62, endFrame: 90 },
    { text: "how it works.", startFrame: 91, endFrame: 118 },
    { text: "Effortless payoff.", startFrame: 124, endFrame: 176 },
  ],
  statusPills: [
    {
      id: "proof-pill",
      label: "X-RAY PROOF",
      tone: "cyan",
      visibleFrom: 66,
      visibleTo: 116,
      xPercent: 50,
      yPercent: 22,
      icon: "spark",
    },
    {
      id: "verified-pill",
      label: "SOLVED",
      tone: "green",
      visibleFrom: 128,
      visibleTo: 174,
      xPercent: 50,
      yPercent: 22,
      icon: "check",
    },
  ],
  transitions: [
    {
      id: "payoff-flash",
      kind: "white-flash",
      startFrame: 119,
      durationFrames: 4,
    },
  ],
};

export const TOTAL_FRAMES = STARTER_TIMELINE.totalFrames;
