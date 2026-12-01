import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/** Deterministic Mulberry32 PRNG — 100% seeded and reproducible across frames. */
function createSeededRandom(seed: number): () => number {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Helper to create React Three Fiber elements from pure `.ts` files without JSX syntax.
 */
function r3f(
  tag: string,
  props: Record<string, unknown> | null,
  ...children: React.ReactNode[]
): React.ReactElement {
  return React.createElement(tag, props, ...children);
}

// ---------------------------------------------------------------------------
// 1. Holographic Cyan Fresnel X-Ray Shader & Emissive Flow Material
// ---------------------------------------------------------------------------

export interface XrayMaterialOptions {
  /** Deep inner hologram body color. Default: "#38788F". */
  baseColor?: string;
  /** Bright Fresnel rim / wireframe glow color. Default: "#8BF2E6". */
  rimColor?: string;
  /** Base alpha multiplier (0..1). Default: 0.72. */
  opacity?: number;
  /** Scanline scroll speed (cycles/sec when uTime = frame/fps). Default: 2.2. */
  scanSpeed?: number;
}

const XRAY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const XRAY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uScanSpeed;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = abs(dot(N, V));
    float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.35);

    // Animated world-space horizontal hologram scanlines
    float scanWave = sin(vWorldPos.y * 28.0 - uTime * uScanSpeed * 6.2831853);
    float scan = 0.84 + 0.16 * smoothstep(-0.2, 0.85, scanWave);

    // Subtle secondary micro-grid shimmer
    float fineBand = 0.92 + 0.08 * sin(vWorldPos.y * 110.0 + uTime * 3.0);

    vec3 bodyCol = uBaseColor * 0.55;
    vec3 rimCol = uRimColor * (1.55 * fresnel);
    vec3 finalCol = (bodyCol + rimCol) * scan * fineBand;

    float alpha = clamp((0.18 + 0.82 * fresnel) * uOpacity * scan, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

/**
 * Creates a custom GLSL Holographic Cyan Fresnel X-Ray ShaderMaterial.
 * Update `mat.uniforms.uTime.value = frame / fps` per frame for deterministic scanline motion.
 */
export function createXrayMaterial(options: XrayMaterialOptions = {}): THREE.ShaderMaterial {
  const {
    baseColor = "#38788F",
    rimColor = "#8BF2E6",
    opacity = 0.72,
    scanSpeed = 2.2,
  } = options;

  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uScanSpeed: { value: scanSpeed },
    },
    vertexShader: XRAY_VERTEX_SHADER,
    fragmentShader: XRAY_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Creates an HDR emissive material for glowing force arrows, sand pipes, and internal X-ray highlights.
 * Sets `toneMapped: false` so post-processing Bloom produces a clean warm halo.
 */
export function createEmissiveFlowMaterial(
  color = "#FFC365",
  intensity = 2.2
): THREE.MeshStandardMaterial {
  const col = new THREE.Color(color);
  return new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: intensity,
    roughness: 0.28,
    metalness: 0.08,
    toneMapped: false,
  });
}

// ---------------------------------------------------------------------------
// 2. SparkEmitter — Blooming Motion-Stretched Tangential Sparks (R1, R3, R5)
// ---------------------------------------------------------------------------

export interface SparkEmitterProps {
  frame: number;
  fps: number;
  startFrame: number;
  endFrame?: number;
  origin?: [number, number, number];
  direction?: [number, number, number];
  count?: number;
  spread?: number;
  speed?: number;
  gravity?: number;
  lifeFrames?: number;
  color?: string;
  intensity?: number;
  seed?: number;
}

interface SparkParticleSeed {
  spawnOffset: number;
  dir: THREE.Vector3;
  speedMul: number;
  lengthMul: number;
  widthMul: number;
}

export const SparkEmitter: React.FC<SparkEmitterProps> = ({
  frame,
  fps,
  startFrame,
  endFrame,
  origin = [0, 0, 0],
  direction = [1, 0.8, 0],
  count = 48,
  spread = 0.65,
  speed = 6.5,
  gravity = -12.0,
  lifeFrames = 14,
  color = "#F7D6A8",
  intensity = 2.6,
  seed = 101,
}) => {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const safeFps = fps > 0 ? fps : 30;
  const safeLife = Math.max(2, lifeFrames);

  const { geometry, material, seeds } = useMemo(() => {
    const geom = new THREE.BoxGeometry(0.032, 0.032, 0.28);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const rng = createSeededRandom(seed);
    const baseDir = new THREE.Vector3(direction[0], direction[1], direction[2]);
    if (baseDir.lengthSq() < 1e-6) baseDir.set(1, 0.8, 0);
    baseDir.normalize();

    const list: SparkParticleSeed[] = [];
    for (let i = 0; i < count; i++) {
      const d = new THREE.Vector3(
        baseDir.x + (rng() * 2 - 1) * spread,
        baseDir.y + (rng() * 2 - 1) * spread,
        baseDir.z + (rng() * 2 - 1) * spread
      ).normalize();
      list.push({
        spawnOffset: Math.floor(rng() * safeLife),
        dir: d,
        speedMul: 0.55 + rng() * 0.9,
        lengthMul: 0.65 + rng() * 1.15,
        widthMul: 0.7 + rng() * 0.6,
      });
    }
    return { geometry: geom, material: mat, seeds: list };
  }, [color, intensity, count, spread, direction[0], direction[1], direction[2], safeLife, seed]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useLayoutEffect(() => {
    const inst = meshRef.current;
    if (!inst) return;

    const dummy = new THREE.Object3D();
    const vel = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    const elapsed = frame - startFrame;

    for (let i = 0; i < seeds.length; i++) {
      const p = seeds[i];
      if (elapsed < 0 || (endFrame !== undefined && frame > endFrame + safeLife)) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const ageFrames = (elapsed + p.spawnOffset) % safeLife;
      const cycleStartFrame = frame - ageFrames;
      if (
        cycleStartFrame < startFrame ||
        (endFrame !== undefined && cycleStartFrame > endFrame)
      ) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const ageSec = ageFrames / safeFps;
      const lifeFrac = ageFrames / safeLife;
      const v0 = speed * p.speedMul;

      pos.set(
        origin[0] + p.dir.x * v0 * ageSec,
        origin[1] + p.dir.y * v0 * ageSec + 0.5 * gravity * ageSec * ageSec,
        origin[2] + p.dir.z * v0 * ageSec
      );
      vel.set(p.dir.x * v0, p.dir.y * v0 + gravity * ageSec, p.dir.z * v0);

      const fade = 1 - lifeFrac;
      const streakLen = Math.max(0.2, vel.length() * 0.14) * p.lengthMul * fade;

      dummy.position.copy(pos);
      target.copy(pos).add(vel);
      dummy.lookAt(target);
      dummy.scale.set(p.widthMul * fade, p.widthMul * fade, streakLen);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }

    inst.instanceMatrix.needsUpdate = true;
  }, [frame, safeFps, startFrame, endFrame, origin[0], origin[1], origin[2], speed, gravity, safeLife, seeds]);

  return r3f("instancedMesh", {
    ref: meshRef,
    args: [geometry, material, count],
    frustumCulled: false,
  });
};

// ---------------------------------------------------------------------------
// 3. ClayPuffEmitter — 3D Tactile Dust & Steam Sphere Clusters (R2, R4, R5)
// ---------------------------------------------------------------------------

export interface ClayPuffEmitterProps {
  frame: number;
  fps: number;
  startFrame: number;
  origin?: [number, number, number];
  count?: number;
  baseRadius?: number;
  spreadRadius?: number;
  riseSpeed?: number;
  lifeFrames?: number;
  loop?: boolean;
  color?: string;
  outlined?: boolean;
  outlineColor?: string;
  seed?: number;
}

interface PuffSeed {
  delay: number;
  offset: [number, number, number];
  drift: [number, number, number];
  radiusMul: number;
  rotAxis: [number, number, number];
}

export const ClayPuffEmitter: React.FC<ClayPuffEmitterProps> = ({
  frame,
  fps,
  startFrame,
  origin = [0, 0, 0],
  count = 14,
  baseRadius = 0.28,
  spreadRadius = 0.65,
  riseSpeed = 1.4,
  lifeFrames = 26,
  loop = false,
  color = "#EDE4D4",
  outlined = true,
  outlineColor = "#1F1C23",
  seed = 202,
}) => {
  const fillRef = useRef<THREE.InstancedMesh | null>(null);
  const outlineRef = useRef<THREE.InstancedMesh | null>(null);
  const safeFps = fps > 0 ? fps : 30;
  const safeLife = Math.max(4, lifeFrames);

  const { geometry, fillMat, outlineMat, seeds } = useMemo(() => {
    const geom = new THREE.IcosahedronGeometry(1, 2);
    const fMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: 0.92,
      metalness: 0.0,
    });
    const oMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(outlineColor),
      side: THREE.BackSide,
    });

    const rng = createSeededRandom(seed);
    const list: PuffSeed[] = [];
    for (let i = 0; i < count; i++) {
      const theta = rng() * Math.PI * 2;
      const rad = (0.2 + rng() * 0.8) * spreadRadius;
      list.push({
        delay: Math.floor(rng() * (loop ? safeLife : Math.min(8, safeLife * 0.35))),
        offset: [Math.cos(theta) * rad, rng() * spreadRadius * 0.4, Math.sin(theta) * rad],
        drift: [Math.cos(theta) * (0.4 + rng() * 0.7), 0.75 + rng() * 0.6, Math.sin(theta) * (0.4 + rng() * 0.7)],
        radiusMul: 0.65 + rng() * 0.75,
        rotAxis: [rng() - 0.5, rng() - 0.5, rng() - 0.5],
      });
    }
    return { geometry: geom, fillMat: fMat, outlineMat: oMat, seeds: list };
  }, [color, outlineColor, count, spreadRadius, loop, safeLife, seed]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      fillMat.dispose();
      outlineMat.dispose();
    };
  }, [geometry, fillMat, outlineMat]);

  useLayoutEffect(() => {
    const fillInst = fillRef.current;
    const outInst = outlineRef.current;
    if (!fillInst) return;

    const dummy = new THREE.Object3D();
    const elapsed = frame - startFrame;

    for (let i = 0; i < seeds.length; i++) {
      const p = seeds[i];
      let age = elapsed - p.delay;
      if (loop && elapsed >= 0) {
        age = (elapsed + p.delay) % safeLife;
      }

      if (elapsed < 0 || age < 0 || age >= safeLife) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        fillInst.setMatrixAt(i, dummy.matrix);
        if (outInst) outInst.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const t = age / safeLife;
      const ageSec = age / safeFps;
      // Quick elastic pop-in (first 18% of life) followed by soft shrink-out
      const popIn = t < 0.18 ? Math.sin((t / 0.18) * (Math.PI * 0.5)) * 1.08 : 1.0;
      const shrinkOut = t > 0.55 ? 1 - Math.pow((t - 0.55) / 0.45, 2) : 1.0;
      const r = Math.max(0, baseRadius * p.radiusMul * popIn * shrinkOut);

      dummy.position.set(
        origin[0] + p.offset[0] + p.drift[0] * ageSec * 0.85,
        origin[1] + p.offset[1] + p.drift[1] * riseSpeed * ageSec,
        origin[2] + p.offset[2] + p.drift[2] * ageSec * 0.85
      );
      dummy.rotation.set(
        p.rotAxis[0] * ageSec * 1.2,
        p.rotAxis[1] * ageSec * 1.2,
        p.rotAxis[2] * ageSec * 1.2
      );
      dummy.scale.set(r, r, r);
      dummy.updateMatrix();
      fillInst.setMatrixAt(i, dummy.matrix);

      if (outInst) {
        const ro = r * 1.09;
        dummy.scale.set(ro, ro, ro);
        dummy.updateMatrix();
        outInst.setMatrixAt(i, dummy.matrix);
      }
    }

    fillInst.instanceMatrix.needsUpdate = true;
    if (outInst) outInst.instanceMatrix.needsUpdate = true;
  }, [frame, safeFps, startFrame, origin[0], origin[1], origin[2], baseRadius, riseSpeed, safeLife, loop, seeds]);

  return r3f(
    "group",
    null,
    r3f("instancedMesh", {
      ref: fillRef,
      args: [geometry, fillMat, count],
      castShadow: true,
      frustumCulled: false,
    }),
    outlined
      ? r3f("instancedMesh", {
          ref: outlineRef,
          args: [geometry, outlineMat, count],
          frustumCulled: false,
        })
      : null
  );
};

// ---------------------------------------------------------------------------
// 4. SoundwaveRings — Concentric 3D Acoustic Rings (Reel 4)
// ---------------------------------------------------------------------------

export interface SoundwaveRingsProps {
  frame: number;
  fps: number;
  startFrame: number;
  origin?: [number, number, number];
  rotation?: [number, number, number];
  ringCount?: number;
  intervalFrames?: number;
  lifeFrames?: number;
  maxRadius?: number;
  thickness?: number;
  color?: string;
  opacity?: number;
}

export const SoundwaveRings: React.FC<SoundwaveRingsProps> = ({
  frame,
  startFrame,
  origin = [0, 0, 0],
  rotation = [0, 0, 0],
  ringCount = 4,
  intervalFrames = 8,
  lifeFrames = 28,
  maxRadius = 2.6,
  thickness = 0.055,
  color = "#FFFFFF",
  opacity = 0.78,
}) => {
  const safeLife = Math.max(4, lifeFrames);

  const ringGeometries = useMemo(() => {
    return new THREE.TorusGeometry(1, thickness, 10, 48);
  }, [thickness]);

  useEffect(() => {
    return () => {
      ringGeometries.dispose();
    };
  }, [ringGeometries]);

  const elapsed = frame - startFrame;
  const children: React.ReactNode[] = [];

  for (let i = 0; i < ringCount; i++) {
    const local = elapsed - i * intervalFrames;
    if (local < 0 || local >= safeLife) continue;

    const t = local / safeLife;
    const eased = 1 - Math.pow(1 - t, 2.2);
    const radius = 0.14 + eased * maxRadius;
    const alpha = opacity * (1 - t) * (1 - t);

    children.push(
      r3f(
        "mesh",
        {
          key: i,
          geometry: ringGeometries,
          scale: [radius, radius, 1],
        },
        r3f("meshBasicMaterial", {
          color,
          transparent: true,
          opacity: alpha,
          depthWrite: false,
          toneMapped: false,
          side: THREE.DoubleSide,
        })
      )
    );
  }

  return r3f("group", { position: origin, rotation }, ...children);
};

// ---------------------------------------------------------------------------
// 5. PixelBurstSprite — 8-Bit Nearest-Neighbor Comic Explosion (Reel 7)
// ---------------------------------------------------------------------------

export interface PixelBurstSpriteProps {
  frame: number;
  startFrame: number;
  durationFrames?: number;
  position?: [number, number, number];
  scale?: number;
  primaryColor?: string;
  secondaryColor?: string;
  outlineColor?: string;
  seed?: number;
}

function buildPixelBurstTexture(
  primaryColor: string,
  secondaryColor: string,
  outlineColor: string,
  seed: number
): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([247, 227, 115, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }

  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rng = createSeededRandom(seed);
    const grid: number[][] = Array.from({ length: size }, () => Array<number>(size).fill(0));
    const cx = size / 2 - 0.5;
    const cy = size / 2 - 0.5;
    const spikeCount = 9;
    const spikePhase = rng() * Math.PI * 2;
    const spikeAmp: number[] = Array.from({ length: spikeCount }, () => 0.72 + rng() * 0.45);

    // Fill starburst pixels (2 = inner yellow, 1 = outer orange)
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx) + Math.PI;
        const sector = (angle / (Math.PI * 2)) * spikeCount;
        const idx = Math.floor(sector) % spikeCount;
        const wave = Math.abs(Math.sin(angle * (spikeCount * 0.5) + spikePhase));
        const maxR = (7.2 + 6.4 * wave) * spikeAmp[idx];
        if (dist <= maxR * 0.58) {
          grid[y][x] = 2;
        } else if (dist <= maxR) {
          grid[y][x] = 1;
        }
      }
    }

    // Add 6 deterministic detached 2x2 pixel rock/spark debris chips near outer edge
    for (let c = 0; c < 6; c++) {
      const ang = (c / 6) * Math.PI * 2 + rng() * 0.5;
      const r = 12.2 + rng() * 2.2;
      const px = Math.round(cx + Math.cos(ang) * r);
      const py = Math.round(cy + Math.sin(ang) * r);
      for (let oy = 0; oy < 2; oy++) {
        for (let ox = 0; ox < 2; ox++) {
          const gx = px + ox;
          const gy = py + oy;
          if (gx > 0 && gx < size - 1 && gy > 0 && gy < size - 1) {
            grid[gy][gx] = c % 2 === 0 ? 1 : 2;
          }
        }
      }
    }

    // Draw stair-stepped 1px black pixel outline around every filled pixel
    const fillMap: Record<number, string> = {
      1: secondaryColor,
      2: primaryColor,
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (grid[y][x] !== 0) continue;
        const touchesFilled =
          (y > 0 && grid[y - 1][x] !== 0) ||
          (y < size - 1 && grid[y + 1][x] !== 0) ||
          (x > 0 && grid[y][x - 1] !== 0) ||
          (x < size - 1 && grid[y][x + 1] !== 0);
        if (touchesFilled) {
          ctx.fillStyle = outlineColor;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const val = grid[y][x];
        if (val !== 0) {
          ctx.fillStyle = fillMap[val];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const PixelBurstSprite: React.FC<PixelBurstSpriteProps> = ({
  frame,
  startFrame,
  durationFrames = 14,
  position = [0, 0, 0],
  scale = 2.4,
  primaryColor = "#F7E373",
  secondaryColor = "#F99600",
  outlineColor = "#1A0A0F",
  seed = 707,
}) => {
  const texture = useMemo(
    () => buildPixelBurstTexture(primaryColor, secondaryColor, outlineColor, seed),
    [primaryColor, secondaryColor, outlineColor, seed]
  );

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) {
    return null;
  }

  const t = local / Math.max(1, durationFrames);
  // Punchy 2-frame pop-overshoot then crisp stepped fade-out
  const popScale =
    local === 0 ? 0.55 : local === 1 ? 1.18 : local === 2 ? 1.06 : 1.0 + t * 0.32;
  const opacity = t < 0.65 ? 1.0 : clamp01(1 - (t - 0.65) / 0.35);
  const s = scale * popScale;

  return r3f(
    "sprite",
    {
      position,
      scale: [s, s, 1],
    },
    r3f("spriteMaterial", {
      map: texture,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
    })
  );
};

// ---------------------------------------------------------------------------
// 6. ConfettiAndCoins — 3D Tumbling Confetti & Gold Coins (Reel 5)
// ---------------------------------------------------------------------------

export interface ConfettiAndCoinsProps {
  frame: number;
  fps: number;
  startFrame: number;
  origin?: [number, number, number];
  count?: number;
  spread?: number;
  launchSpeed?: number;
  gravity?: number;
  mode?: "both" | "confetti" | "coins";
  seed?: number;
}

interface ConfettiSeed {
  vel: [number, number, number];
  rotStart: [number, number, number];
  rotSpeed: [number, number, number];
  flutterFreq: number;
  flutterAmp: number;
  scaleMul: number;
  color: THREE.Color;
}

const CONFETTI_PALETTE = ["#F3C636", "#FD5B51", "#5EBACC", "#4CD964", "#FFFFFF", "#F99600"];

export const ConfettiAndCoins: React.FC<ConfettiAndCoinsProps> = ({
  frame,
  fps,
  startFrame,
  origin = [0, 0, 0],
  count = 64,
  spread = 2.8,
  launchSpeed = 5.4,
  gravity = -6.8,
  mode = "both",
  seed = 505,
}) => {
  const confettiRef = useRef<THREE.InstancedMesh | null>(null);
  const coinsRef = useRef<THREE.InstancedMesh | null>(null);
  const safeFps = fps > 0 ? fps : 30;

  const confettiCount = mode === "coins" ? 0 : mode === "confetti" ? count : Math.ceil(count * 0.72);
  const coinCount = mode === "confetti" ? 0 : mode === "coins" ? count : count - confettiCount;

  const { confettiGeom, confettiMat, coinGeom, coinMat, confettiSeeds, coinSeeds } = useMemo(() => {
    const cGeom = new THREE.PlaneGeometry(0.14, 0.08);
    const cMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      roughness: 0.45,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const mGeom = new THREE.CylinderGeometry(0.11, 0.11, 0.028, 16);
    mGeom.rotateX(Math.PI * 0.5);
    const mMat = new THREE.MeshStandardMaterial({
      color: "#F3C636",
      emissive: "#8A5A0A",
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.88,
    });

    const rng = createSeededRandom(seed);
    const makeSeeds = (n: number): ConfettiSeed[] => {
      const arr: ConfettiSeed[] = [];
      for (let i = 0; i < n; i++) {
        const theta = rng() * Math.PI * 2;
        const radial = (0.2 + rng() * 0.8) * spread;
        arr.push({
          vel: [
            Math.cos(theta) * radial,
            launchSpeed * (0.65 + rng() * 0.65),
            Math.sin(theta) * radial,
          ],
          rotStart: [rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2],
          rotSpeed: [(rng() - 0.5) * 14, (rng() - 0.5) * 14, (rng() - 0.5) * 14],
          flutterFreq: 3.5 + rng() * 4.5,
          flutterAmp: 0.12 + rng() * 0.24,
          scaleMul: 0.75 + rng() * 0.55,
          color: new THREE.Color(CONFETTI_PALETTE[Math.floor(rng() * CONFETTI_PALETTE.length)]),
        });
      }
      return arr;
    };

    return {
      confettiGeom: cGeom,
      confettiMat: cMat,
      coinGeom: mGeom,
      coinMat: mMat,
      confettiSeeds: makeSeeds(confettiCount),
      coinSeeds: makeSeeds(coinCount),
    };
  }, [confettiCount, coinCount, spread, launchSpeed, seed]);

  useEffect(() => {
    return () => {
      confettiGeom.dispose();
      confettiMat.dispose();
      coinGeom.dispose();
      coinMat.dispose();
    };
  }, [confettiGeom, confettiMat, coinGeom, coinMat]);

  useLayoutEffect(() => {
    const elapsed = frame - startFrame;
    const tSec = Math.max(0, elapsed / safeFps);
    const dummy = new THREE.Object3D();

    const updateGroup = (
      inst: THREE.InstancedMesh | null,
      list: ConfettiSeed[],
      withColors: boolean,
      drag: number
    ) => {
      if (!inst) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (elapsed < 0) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const dragFactor = (1 - Math.exp(-drag * tSec)) / Math.max(drag, 0.01);
        const flutter = Math.sin(tSec * p.flutterFreq + p.rotStart[0]) * p.flutterAmp;
        dummy.position.set(
          origin[0] + p.vel[0] * dragFactor + flutter,
          origin[1] + p.vel[1] * dragFactor + 0.5 * gravity * tSec * tSec,
          origin[2] + p.vel[2] * dragFactor + Math.cos(tSec * p.flutterFreq) * p.flutterAmp * 0.5
        );
        dummy.rotation.set(
          p.rotStart[0] + p.rotSpeed[0] * tSec,
          p.rotStart[1] + p.rotSpeed[1] * tSec,
          p.rotStart[2] + p.rotSpeed[2] * tSec
        );
        dummy.scale.set(p.scaleMul, p.scaleMul, p.scaleMul);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        if (withColors) {
          inst.setColorAt(i, p.color);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (withColors && inst.instanceColor) {
        inst.instanceColor.needsUpdate = true;
      }
    };

    updateGroup(confettiRef.current, confettiSeeds, true, 1.45);
    updateGroup(coinsRef.current, coinSeeds, false, 0.35);
  }, [frame, safeFps, startFrame, origin[0], origin[1], origin[2], gravity, confettiSeeds, coinSeeds]);

  return r3f(
    "group",
    null,
    confettiCount > 0
      ? r3f("instancedMesh", {
          ref: confettiRef,
          args: [confettiGeom, confettiMat, confettiCount],
          frustumCulled: false,
        })
      : null,
    coinCount > 0
      ? r3f("instancedMesh", {
          ref: coinsRef,
          args: [coinGeom, coinMat, coinCount],
          castShadow: true,
          frustumCulled: false,
        })
      : null
  );
};

// ---------------------------------------------------------------------------
// 7. MacroGlowRing — Pulsing Cyan Prop/Peg Highlight Ring (Reel 7)
// ---------------------------------------------------------------------------

export interface MacroGlowRingProps {
  frame: number;
  fps: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  radius?: number;
  tubeRadius?: number;
  color?: string;
  intensity?: number;
  pulseSpeed?: number;
}

export const MacroGlowRing: React.FC<MacroGlowRingProps> = ({
  frame,
  fps,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  radius = 0.42,
  tubeRadius = 0.032,
  color = "#5CDEE9",
  intensity = 2.4,
  pulseSpeed = 2.5,
}) => {
  const safeFps = fps > 0 ? fps : 30;
  const t = frame / safeFps;
  const pulse = 0.5 + 0.5 * Math.sin(t * pulseSpeed * Math.PI * 2);

  const { ringGeom, haloGeom, ringMat, haloMat } = useMemo(() => {
    const rGeom = new THREE.TorusGeometry(radius, tubeRadius, 12, 48);
    const hGeom = new THREE.TorusGeometry(radius, tubeRadius * 2.4, 12, 48);
    const rMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const hMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity * 0.55),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    return { ringGeom: rGeom, haloGeom: hGeom, ringMat: rMat, haloMat: hMat };
  }, [radius, tubeRadius, color, intensity]);

  useEffect(() => {
    return () => {
      ringGeom.dispose();
      haloGeom.dispose();
      ringMat.dispose();
      haloMat.dispose();
    };
  }, [ringGeom, haloGeom, ringMat, haloMat]);

  const scale = 1.0 + pulse * 0.08;
  ringMat.opacity = 0.78 + pulse * 0.22;
  haloMat.opacity = 0.2 + pulse * 0.24;

  return r3f(
    "group",
    { position, rotation, scale: [scale, scale, scale] },
    r3f("mesh", { geometry: ringGeom, material: ringMat }),
    r3f("mesh", { geometry: haloGeom, material: haloMat })
  );
};

// ---------------------------------------------------------------------------
// 8. ForceArrow3D — Emissive Curved or Straight 3D Force Vector (R3, R7)
// ---------------------------------------------------------------------------

export interface ForceArrow3DProps {
  frame?: number;
  fps?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Total arrow span along +Y axis in local space. Default: 1.6. */
  length?: number;
  /** Sideways curve bow along +X (0 = straight arrow). Default: 0. */
  curvature?: number;
  shaftRadius?: number;
  headLength?: number;
  headRadius?: number;
  color?: string;
  emissiveIntensity?: number;
  /** Optional 0..1 reveal growth progress. Default: 1. */
  progress?: number;
  pulseSpeed?: number;
}

export const ForceArrow3D: React.FC<ForceArrow3DProps> = ({
  frame = 0,
  fps = 30,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  length = 1.6,
  curvature = 0,
  shaftRadius = 0.075,
  headLength = 0.36,
  headRadius = 0.2,
  color = "#FFC365",
  emissiveIntensity = 2.3,
  progress = 1,
  pulseSpeed = 2.0,
}) => {
  const safeFps = fps > 0 ? fps : 30;
  const clampedProgress = clamp01(progress);

  const { shaftGeom, headGeom, headPos, headQuat, material } = useMemo(() => {
    const shaftLen = Math.max(0.12, length - headLength);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(curvature, shaftLen * 0.5, 0),
      new THREE.Vector3(0, shaftLen, 0)
    );
    const sGeom = new THREE.TubeGeometry(curve, 24, shaftRadius, 12, false);
    const hGeom = new THREE.ConeGeometry(headRadius, headLength, 16);

    const tipPoint = curve.getPoint(1);
    const tangent = curve.getTangent(1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    const offsetTip = tipPoint.clone().addScaledVector(tangent, headLength * 0.45);
    const mat = createEmissiveFlowMaterial(color, emissiveIntensity);

    return {
      shaftGeom: sGeom,
      headGeom: hGeom,
      headPos: [offsetTip.x, offsetTip.y, offsetTip.z] as [number, number, number],
      headQuat: quat,
      material: mat,
    };
  }, [length, curvature, shaftRadius, headLength, headRadius, color, emissiveIntensity]);

  useEffect(() => {
    return () => {
      shaftGeom.dispose();
      headGeom.dispose();
      material.dispose();
    };
  }, [shaftGeom, headGeom, material]);

  if (clampedProgress <= 0.01) {
    return null;
  }

  const pulse = 0.88 + 0.22 * Math.sin((frame / safeFps) * pulseSpeed * Math.PI * 2);
  material.emissiveIntensity = emissiveIntensity * pulse;

  return r3f(
    "group",
    {
      position,
      rotation,
      scale: [1, clampedProgress, 1],
    },
    r3f("mesh", { geometry: shaftGeom, material }),
    r3f("mesh", {
      geometry: headGeom,
      material,
      position: headPos,
      quaternion: headQuat,
    })
  );
};
