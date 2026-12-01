import React, { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

/**
 * Camera choreography grammar presets derived from the 7-reel VidGen 3D benchmark:
 * - "glider": Continuous single-diorama crane/dolly reveals + 18-35f glides (1-7 hard cuts/60s).
 * - "whip-hybrid": Unified diorama stitched by 7-20f motion-blurred whip-pans + fast race cuts.
 * - "fast-cut": Retention-paced 20+ cuts (4 cuts in first 5.7s), 7-24f zoom-punches, impact micro-cuts.
 */
export type CameraGrammar = "glider" | "whip-hybrid" | "fast-cut";

export type CameraEase = "cut" | "smooth" | "whip" | "punch";

export interface CameraKeyframe {
  /** Frame index (30 fps timeline). */
  frame: number;
  /** World-space camera position [x, y, z]. */
  pos: [number, number, number];
  /** World-space look-at target [x, y, z]. */
  lookAt: [number, number, number];
  /** Vertical field of view in degrees. */
  fov: number;
  /** Dutch roll angle around view axis in degrees. */
  rollDeg: number;
  /** Transition curve INTO this keyframe from the previous keyframe. Default: "smooth". */
  ease?: CameraEase;
  /**
   * Continuous hold-creep rate per frame (fraction of camera-to-target distance, e.g. 0.0022 = 0.22%/f).
   * Applied on cut holds or stationary spans so no shot ever freezes dead. Pass 0 to explicitly disable.
   */
  creepSpeed?: number;
  /** Optional frame at which a 7-frame decaying impact flip-shake triggers. */
  shakeAt?: number;
  /** Peak shake amplitude in world units (default 0.26). */
  shakeAmp?: number;
}

export interface EvaluatedCameraState {
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
  rollRad: number;
  /** Normalized 0..1 whip/pan velocity for directional shutter blur shaders. */
  whipVelocity: number;
  /** Distance from evaluated camera pos to evaluated lookAt target for thin-lens DOF focus. */
  focusDist: number;
}

export interface CameraDriverProps {
  keyframes: CameraKeyframe[];
  frame: number;
  fps: number;
  onState?: (s: { whipVelocity: number; focusDist: number }) => void;
}

export interface GrammarDefaults {
  defaultEase: CameraEase;
  defaultCreepSpeed: number;
  typicalGlideFrames: [number, number];
  typicalWhipFrames: [number, number];
}

export const GRAMMAR_DEFAULTS: Record<CameraGrammar, GrammarDefaults> = {
  glider: {
    defaultEase: "smooth",
    defaultCreepSpeed: 0.002,
    typicalGlideFrames: [18, 35],
    typicalWhipFrames: [14, 22],
  },
  "whip-hybrid": {
    defaultEase: "whip",
    defaultCreepSpeed: 0.0025,
    typicalGlideFrames: [14, 24],
    typicalWhipFrames: [7, 20],
  },
  "fast-cut": {
    defaultEase: "cut",
    defaultCreepSpeed: 0.003,
    typicalGlideFrames: [7, 18],
    typicalWhipFrames: [7, 14],
  },
};

const DEG2RAD = Math.PI / 180;
const DEFAULT_CREEP_PER_FRAME = 0.0022; // 0.22%/f (center of 0.15%-0.35%/f benchmark band)
const IMPACT_SHAKE_FRAMES = 7;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smootherstep(t: number): number {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function smootherstepDeriv(t: number): number {
  const x = clamp01(t);
  return 30 * x * x * (1 - x) * (1 - x);
}

/** High-peak quintic whip S-curve (sharp velocity spike centered at t = 0.5). */
function whipEase(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

function whipEaseDeriv(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 80 * x * x * x * x : 5 * Math.pow(-2 * x + 2, 4);
}

/** Snappy zoom-punch ease-out with subtle micro-overshoot settling cleanly to 1.0. */
function punchEase(t: number): number {
  const x = clamp01(t);
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function punchEaseDeriv(t: number): number {
  const x = clamp01(t);
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 3 * c3 * Math.pow(x - 1, 2) + 2 * c1 * (x - 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Centripetal-safe Catmull-Rom interpolation for smooth continuous diorama paths. */
function catmullRomVec3(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  t: number
): [number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const calc = (v0: number, v1: number, v2: number, v3: number): number =>
    0.5 *
    (2 * v1 +
      (-v0 + v2) * t +
      (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 +
      (-v0 + 3 * v1 - 3 * v2 + v3) * t3);
  return [
    calc(p0[0], p1[0], p2[0], p3[0]),
    calc(p0[1], p1[1], p2[1], p3[1]),
    calc(p0[2], p1[2], p2[2], p3[2]),
  ];
}

function distVec3(a: [number, number, number], b: [number, number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Deterministic pseudo-random signed value in [-1, 1] from integer seed (100% deterministic). */
function deterministicSigned(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return (x - Math.floor(x)) * 2 - 1;
}

function applyHoldCreep(
  pos: [number, number, number],
  lookAt: [number, number, number],
  elapsedFrames: number,
  creepSpeed: number
): [number, number, number] {
  if (creepSpeed <= 0 || elapsedFrames <= 0) {
    return pos;
  }
  const dx = lookAt[0] - pos[0];
  const dy = lookAt[1] - pos[1];
  const dz = lookAt[2] - pos[2];
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 1e-4) {
    return pos;
  }

  // Cap total creep drift at 14% of initial distance so long holds stay well-framed.
  const pushFrac = Math.min(elapsedFrames * creepSpeed, 0.14);

  // Subtle lateral micro-parallax perpendicular to view axis on XZ plane.
  const sideX = -dz / dist;
  const sideZ = dx / dist;
  const lateralAmp = Math.min(elapsedFrames * creepSpeed * 0.18, 0.025) * dist;

  return [
    pos[0] + dx * pushFrac + sideX * lateralAmp,
    pos[1] + dy * pushFrac,
    pos[2] + dz * pushFrac + sideZ * lateralAmp,
  ];
}

function applyImpactShake(
  pos: [number, number, number],
  lookAt: [number, number, number],
  rollRad: number,
  frame: number,
  sorted: CameraKeyframe[]
): { pos: [number, number, number]; lookAt: [number, number, number]; rollRad: number } {
  let outPos: [number, number, number] = [pos[0], pos[1], pos[2]];
  let outLook: [number, number, number] = [lookAt[0], lookAt[1], lookAt[2]];
  let outRoll = rollRad;

  // Build camera-local right & up basis vectors so shake feels optical regardless of yaw.
  const fwd = new THREE.Vector3(
    lookAt[0] - pos[0],
    lookAt[1] - pos[1],
    lookAt[2] - pos[2]
  );
  if (fwd.lengthSq() < 1e-6) {
    fwd.set(0, 0, -1);
  } else {
    fwd.normalize();
  }
  const worldUp = Math.abs(fwd.y) > 0.96 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

  for (let i = 0; i < sorted.length; i++) {
    const kf = sorted[i];
    if (kf.shakeAt === undefined) continue;
    const dt = frame - kf.shakeAt;
    if (dt < 0 || dt >= IMPACT_SHAKE_FRAMES) continue;

    // 7-frame decaying flip-shake (alternating polarity each frame + exponential damping).
    const amp = kf.shakeAmp ?? 0.26;
    const step = Math.floor(dt);
    const flip = step % 2 === 0 ? 1 : -1;
    const decay = Math.pow(0.66, dt) * (1 - dt / IMPACT_SHAKE_FRAMES);
    const jitterX = flip * (0.65 + 0.35 * Math.abs(deterministicSigned(kf.shakeAt * 13 + step * 7)));
    const jitterY =
      (step % 3 === 0 ? -1 : 1) *
      (0.55 + 0.45 * Math.abs(deterministicSigned(kf.shakeAt * 29 + step * 11)));

    const offX = right.x * jitterX * amp * decay + up.x * jitterY * amp * decay;
    const offY = right.y * jitterX * amp * decay + up.y * jitterY * amp * decay;
    const offZ = right.z * jitterX * amp * decay + up.z * jitterY * amp * decay;

    outPos = [outPos[0] + offX, outPos[1] + offY, outPos[2] + offZ];
    outLook = [outLook[0] + offX * 0.42, outLook[1] + offY * 0.42, outLook[2] + offZ * 0.42];
    outRoll += flip * decay * Math.min(amp * 0.14, 0.085);
  }

  return { pos: outPos, lookAt: outLook, rollRad: outRoll };
}

/**
 * Pure deterministic camera evaluator (zero unseeded randomness, zero external state).
 * Evaluates spline/whip/punch/cut interpolation, mandatory hold-creep,
 * 7-frame decaying impact flip-shakes, normalized whip velocity, and DOF focus distance.
 */
export function evaluateCamera(
  keyframes: CameraKeyframe[],
  frame: number,
  fps: number
): EvaluatedCameraState {
  if (keyframes.length === 0) {
    return {
      pos: [0, 2, 8],
      lookAt: [0, 1, 0],
      fov: 42,
      rollRad: 0,
      whipVelocity: 0,
      focusDist: 8.062,
    };
  }

  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const safeFps = fps > 0 ? fps : 30;

  if (sorted.length === 1 || frame <= sorted[0].frame) {
    const k0 = sorted[0];
    const creep = k0.creepSpeed ?? DEFAULT_CREEP_PER_FRAME;
    const elapsed = Math.max(0, frame - k0.frame);
    const creptPos = applyHoldCreep(k0.pos, k0.lookAt, elapsed, creep);
    const shaken = applyImpactShake(creptPos, k0.lookAt, k0.rollDeg * DEG2RAD, frame, sorted);
    return {
      pos: shaken.pos,
      lookAt: shaken.lookAt,
      fov: k0.fov,
      rollRad: shaken.rollRad,
      whipVelocity: 0,
      focusDist: Math.max(0.1, distVec3(shaken.pos, shaken.lookAt)),
    };
  }

  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    const creep = last.creepSpeed ?? DEFAULT_CREEP_PER_FRAME;
    const elapsed = frame - last.frame;
    const creptPos = applyHoldCreep(last.pos, last.lookAt, elapsed, creep);
    const shaken = applyImpactShake(creptPos, last.lookAt, last.rollDeg * DEG2RAD, frame, sorted);
    return {
      pos: shaken.pos,
      lookAt: shaken.lookAt,
      fov: last.fov,
      rollRad: shaken.rollRad,
      whipVelocity: 0,
      focusDist: Math.max(0.1, distVec3(shaken.pos, shaken.lookAt)),
    };
  }

  // Find active segment [segIdx, segIdx + 1]
  let segIdx = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame < sorted[i + 1].frame) {
      segIdx = i;
      break;
    }
  }

  const kfA = sorted[segIdx];
  const kfB = sorted[segIdx + 1];
  const span = Math.max(1, kfB.frame - kfA.frame);
  const rawT = clamp01((frame - kfA.frame) / span);
  const ease: CameraEase = kfB.ease ?? "smooth";
  const creep = kfA.creepSpeed ?? DEFAULT_CREEP_PER_FRAME;

  let pos: [number, number, number];
  let lookAt: [number, number, number];
  let fov: number;
  let rollDeg: number;
  let whipVelocity = 0;

  if (ease === "cut") {
    // Hold kfA with mandatory continuous hold-creep until the cut frame kfB.frame.
    pos = applyHoldCreep(kfA.pos, kfA.lookAt, frame - kfA.frame, creep);
    lookAt = [kfA.lookAt[0], kfA.lookAt[1], kfA.lookAt[2]];
    fov = kfA.fov;
    rollDeg = kfA.rollDeg;
  } else if (ease === "whip") {
    const t = whipEase(rawT);
    const deriv = whipEaseDeriv(rawT);
    pos = lerpVec3(kfA.pos, kfB.pos, t);
    lookAt = lerpVec3(kfA.lookAt, kfB.lookAt, t);
    fov = lerp(kfA.fov, kfB.fov, t);
    rollDeg = lerp(kfA.rollDeg, kfB.rollDeg, t);

    // Compute speed-scaled whip blur intensity (peaks cleanly on 7-20f pans).
    const moveDist = distVec3(kfA.pos, kfB.pos) + distVec3(kfA.lookAt, kfB.lookAt);
    const durationSec = span / safeFps;
    const speedFactor = clamp01((moveDist / Math.max(durationSec, 0.15)) / 18);
    whipVelocity = clamp01((deriv / 5.0) * Math.max(0.45, speedFactor));
  } else if (ease === "punch") {
    const t = punchEase(rawT);
    const deriv = Math.abs(punchEaseDeriv(rawT));
    pos = lerpVec3(kfA.pos, kfB.pos, t);
    lookAt = lerpVec3(kfA.lookAt, kfB.lookAt, t);
    fov = lerp(kfA.fov, kfB.fov, t);
    rollDeg = lerp(kfA.rollDeg, kfB.rollDeg, t);

    const durationSec = span / safeFps;
    whipVelocity = clamp01((deriv / 6.0) * clamp01(0.45 / Math.max(durationSec, 0.15)));
  } else {
    // "smooth": Smootherstep along Catmull-Rom spline when neighboring knots are continuous.
    const posMove = distVec3(kfA.pos, kfB.pos);
    const lookMove = distVec3(kfA.lookAt, kfB.lookAt);
    const isStaticHold = posMove < 1e-3 && lookMove < 1e-3 && Math.abs(kfA.fov - kfB.fov) < 1e-3;

    if (isStaticHold) {
      pos = applyHoldCreep(kfA.pos, kfA.lookAt, frame - kfA.frame, creep);
      lookAt = [kfA.lookAt[0], kfA.lookAt[1], kfA.lookAt[2]];
      fov = kfA.fov;
      rollDeg = lerp(kfA.rollDeg, kfB.rollDeg, smootherstep(rawT));
    } else {
      const t = smootherstep(rawT);
      const canPrevSpline = segIdx > 0 && (kfA.ease ?? "smooth") === "smooth";
      const canNextSpline =
        segIdx + 2 < sorted.length && (sorted[segIdx + 2].ease ?? "smooth") === "smooth";

      if (canPrevSpline || canNextSpline) {
        const p0 = canPrevSpline ? sorted[segIdx - 1].pos : kfA.pos;
        const p3 = canNextSpline ? sorted[segIdx + 2].pos : kfB.pos;
        const l0 = canPrevSpline ? sorted[segIdx - 1].lookAt : kfA.lookAt;
        const l3 = canNextSpline ? sorted[segIdx + 2].lookAt : kfB.lookAt;
        pos = catmullRomVec3(p0, kfA.pos, kfB.pos, p3, t);
        lookAt = catmullRomVec3(l0, kfA.lookAt, kfB.lookAt, l3, t);
      } else {
        pos = lerpVec3(kfA.pos, kfB.pos, t);
        lookAt = lerpVec3(kfA.lookAt, kfB.lookAt, t);
      }

      fov = lerp(kfA.fov, kfB.fov, t);
      rollDeg = lerp(kfA.rollDeg, kfB.rollDeg, t);

      // Fast glides (< 20f) subtly feed directional blur; slow glides stay crystal-sharp.
      const durationSec = span / safeFps;
      if (durationSec <= 0.7 && posMove + lookMove > 4) {
        whipVelocity = clamp01((smootherstepDeriv(rawT) / 1.875) * 0.35);
      }
    }
  }

  const shaken = applyImpactShake(pos, lookAt, rollDeg * DEG2RAD, frame, sorted);
  const focusDist = Math.max(0.1, distVec3(shaken.pos, shaken.lookAt));

  return {
    pos: shaken.pos,
    lookAt: shaken.lookAt,
    fov,
    rollRad: shaken.rollRad,
    whipVelocity,
    focusDist,
  };
}

function applyEvaluatedCamera(camera: THREE.Camera, state: EvaluatedCameraState): void {
  camera.position.set(state.pos[0], state.pos[1], state.pos[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(state.lookAt[0], state.lookAt[1], state.lookAt[2]);
  if (Math.abs(state.rollRad) > 1e-6) {
    camera.rotateZ(state.rollRad);
  }
  if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - state.fov) > 1e-4) {
    camera.fov = state.fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}

/**
 * Deterministic R3F camera driver for Remotion <ThreeCanvas>.
 * Applies evaluated transform synchronously on layout and enforces it in useFrame
 * so every scrubbed or headless-rendered frame matches evaluateCamera() bit-for-bit.
 */
export const CameraDriver: React.FC<CameraDriverProps> = ({
  keyframes,
  frame,
  fps,
  onState,
}) => {
  const camera = useThree((s) => s.camera);
  const stateRef = useRef<EvaluatedCameraState | null>(null);

  const evaluated = evaluateCamera(keyframes, frame, fps);
  stateRef.current = evaluated;

  useLayoutEffect(() => {
    applyEvaluatedCamera(camera, evaluated);
    if (onState) {
      onState({
        whipVelocity: evaluated.whipVelocity,
        focusDist: evaluated.focusDist,
      });
    }
  }, [
    camera,
    evaluated.pos[0],
    evaluated.pos[1],
    evaluated.pos[2],
    evaluated.lookAt[0],
    evaluated.lookAt[1],
    evaluated.lookAt[2],
    evaluated.fov,
    evaluated.rollRad,
    evaluated.whipVelocity,
    evaluated.focusDist,
    onState,
  ]);

  useFrame(({ camera: activeCam }) => {
    if (stateRef.current) {
      applyEvaluatedCamera(activeCam, stateRef.current);
    }
  });

  return null;
};
