import React, { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type LightingMoodId =
  | "dayPbr"
  | "dayMediterranean"
  | "goldenBacklit"
  | "nightLantern"
  | "torchCourtyard"
  | "overcastAutumn"
  | "rainDesat"
  | "winterSnow"
  | "hologramGrid";

export interface MoodGradeSpec {
  /** Renderer toneMappingExposure target. */
  exposure: number;
  /** Post BrightnessContrast brightness delta (-1..1). */
  brightness: number;
  /** Post BrightnessContrast contrast delta (-1..1). */
  contrast: number;
  /** Post HueSaturation saturation delta (-1..1). */
  saturation: number;
  /** Subtle mood color tint hex for custom grade / reference. */
  tintHex: string;
  /** Strength of mood color tint (0..1). */
  tintStrength: number;
}

export interface MoodBloomSpec {
  intensity: number;
  luminanceThreshold: number;
  luminanceSmoothing: number;
  radius: number;
}

export interface MoodVignetteSpec {
  offset: number;
  darkness: number;
}

export interface LightingMoodSpec {
  id: LightingMoodId;
  label: string;
  /** Five vertical gradient stops from nadir -> below-horizon -> horizon -> mid-sky -> zenith. */
  skyStops: readonly [string, string, string, string, string];
  /** Starfield opacity inside SkyDome (0 = disabled, >0 = visible). */
  starsOpacity: number;
  /** Optional glowing moon tint for night skies. */
  moonColor?: string;
  /** Fallback scene.background color. */
  backgroundHex: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  /** Primary directional shadow-casting key light. */
  keyColor: string;
  keyIntensity: number;
  defaultSunDir: readonly [number, number, number];
  /** Sky/ground hemisphere bounce keeping shadows chromatic, never muddy grey. */
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  /** Cool-shadow opposing directional fill light. */
  fillColor: string;
  fillIntensity: number;
  /** Back/edge rim light for silhouette separation. */
  rimColor: string;
  rimIntensity: number;
  /** Subtle ambient lift floor (maintains luma p5 ~ 0.10-0.15). */
  ambientColor: string;
  ambientIntensity: number;
  /** Target saturated cool shadow reference hex. */
  shadowTintHex: string;
  grade: MoodGradeSpec;
  bloom: MoodBloomSpec;
  vignette: MoodVignetteSpec;
}

export interface FlashbackGradeOverride {
  saturationDelta: number;
  contrastDelta: number;
  brightnessDelta: number;
  tintHex: string;
  grainOpacity: number;
}

/**
 * Applied ONLY on deliberate flashback shots (film grain is OFF everywhere else).
 * Cuts saturation ~40% and introduces controlled film grain over warm desaturated tones.
 */
export const FLASHBACK_GRADE_OVERRIDE: FlashbackGradeOverride = {
  saturationDelta: -0.42,
  contrastDelta: -0.04,
  brightnessDelta: 0.02,
  tintHex: "#C7AA80",
  grainOpacity: 0.22,
};

/**
 * Nine measured lighting & color-grade moods derived from the 7-reel benchmark.
 * Shadows always shift cool (cerulean/slate-blue, lavender-indigo, or plum-violet)
 * against warm keys while holding high tonal dynamic range (p5 ~ 0.10-0.15, p95 ~ 0.73-0.91).
 */
export const LIGHTING_MOODS: Record<LightingMoodId, LightingMoodSpec> = {
  dayPbr: {
    id: "dayPbr",
    label: "Stylized PBR Daylight",
    skyStops: ["#4A7298", "#8BABC4", "#B7BAD2", "#5AA0DF", "#3A88D2"],
    starsOpacity: 0,
    backgroundHex: "#8CBCDF",
    fogColor: "#A9BDD4",
    fogNear: 36,
    fogFar: 135,
    keyColor: "#FFF5E4",
    keyIntensity: 2.05,
    defaultSunDir: [12, 16, 20],
    hemiSkyColor: "#9FD0FF",
    hemiGroundColor: "#5E6B58",
    hemiIntensity: 1.12,
    fillColor: "#89B4EB",
    fillIntensity: 0.78,
    rimColor: "#FFE6B8",
    rimIntensity: 0.42,
    ambientColor: "#6B8AB8",
    ambientIntensity: 0.44,
    shadowTintHex: "#254975",
    grade: {
      exposure: 1.0,
      brightness: 0.0,
      contrast: 0.06,
      saturation: 0.08,
      tintHex: "#FFFFFF",
      tintStrength: 0.0,
    },
    bloom: {
      intensity: 0.25,
      luminanceThreshold: 1.05,
      luminanceSmoothing: 0.2,
      radius: 0.5,
    },
    vignette: { offset: 0.35, darkness: 0.08 },
  },

  dayMediterranean: {
    id: "dayMediterranean",
    label: "Mediterranean High-Key Limestone",
    skyStops: ["#3B73C6", "#5E98F2", "#7CB3FA", "#1F7AF2", "#0064EA"],
    starsOpacity: 0,
    backgroundHex: "#619CF8",
    fogColor: "#8DB9FA",
    fogNear: 34,
    fogFar: 130,
    keyColor: "#FFF5DF",
    keyIntensity: 2.9,
    defaultSunDir: [18, 28, 12],
    hemiSkyColor: "#5594F2",
    hemiGroundColor: "#8C7454",
    hemiIntensity: 0.92,
    fillColor: "#3A72BD",
    fillIntensity: 0.72,
    rimColor: "#FFECC7",
    rimIntensity: 0.4,
    ambientColor: "#1B497C",
    ambientIntensity: 0.2,
    shadowTintHex: "#1B497C",
    grade: {
      exposure: 1.12,
      brightness: 0.02,
      contrast: 0.12,
      saturation: 0.12,
      tintHex: "#FFF8EC",
      tintStrength: 0.04,
    },
    bloom: {
      intensity: 0.32,
      luminanceThreshold: 0.94,
      luminanceSmoothing: 0.2,
      radius: 0.5,
    },
    vignette: { offset: 0.4, darkness: 0.06 },
  },

  goldenBacklit: {
    id: "goldenBacklit",
    label: "Golden-Hour Backlit Sunset",
    skyStops: ["#3A2B45", "#996566", "#E7B365", "#F8BE96", "#DDAE90"],
    starsOpacity: 0,
    backgroundHex: "#E7B365",
    fogColor: "#DEAB74",
    fogNear: 30,
    fogFar: 120,
    keyColor: "#FFBE7D",
    keyIntensity: 2.25,
    defaultSunDir: [-14, 14, 15],
    hemiSkyColor: "#FFD4A8",
    hemiGroundColor: "#53426B",
    hemiIntensity: 1.05,
    fillColor: "#8A7CC2",
    fillIntensity: 0.78,
    rimColor: "#FFD89B",
    rimIntensity: 0.85,
    ambientColor: "#5A4772",
    ambientIntensity: 0.42,
    shadowTintHex: "#44364E",
    grade: {
      exposure: 1.0,
      brightness: 0.0,
      contrast: 0.08,
      saturation: 0.1,
      tintHex: "#FFB36B",
      tintStrength: 0.08,
    },
    bloom: {
      intensity: 0.45,
      luminanceThreshold: 1.05,
      luminanceSmoothing: 0.24,
      radius: 0.62,
    },
    vignette: { offset: 0.32, darkness: 0.18 },
  },

  nightLantern: {
    id: "nightLantern",
    label: "Starry Cobalt Night + Practical Lantern",
    skyStops: ["#020721", "#071B54", "#1B429E", "#062E7B", "#00094E"],
    starsOpacity: 0.95,
    moonColor: "#F4FAFF",
    backgroundHex: "#062E7B",
    fogColor: "#0B2466",
    fogNear: 18,
    fogFar: 82,
    keyColor: "#7FA6FF",
    keyIntensity: 0.92,
    defaultSunDir: [-12, 24, -14],
    hemiSkyColor: "#3D66C9",
    hemiGroundColor: "#141D3D",
    hemiIntensity: 0.62,
    fillColor: "#28489E",
    fillIntensity: 0.45,
    rimColor: "#B8D0FF",
    rimIntensity: 0.55,
    ambientColor: "#1132A6",
    ambientIntensity: 0.26,
    shadowTintHex: "#0C2083",
    grade: {
      exposure: 0.96,
      brightness: -0.02,
      contrast: 0.12,
      saturation: 0.16,
      tintHex: "#1E45A8",
      tintStrength: 0.06,
    },
    bloom: {
      intensity: 0.78,
      luminanceThreshold: 0.72,
      luminanceSmoothing: 0.3,
      radius: 0.76,
    },
    vignette: { offset: 0.28, darkness: 0.34 },
  },

  torchCourtyard: {
    id: "torchCourtyard",
    label: "Torchlit Courtyard vs Lavender-Indigo Shade",
    skyStops: ["#1E1F47", "#38396E", "#484A98", "#2B347A", "#151D57"],
    starsOpacity: 0.55,
    backgroundHex: "#2B347A",
    fogColor: "#38396E",
    fogNear: 16,
    fogFar: 75,
    keyColor: "#FFCAA6",
    keyIntensity: 2.35,
    defaultSunDir: [10, 14, 12],
    hemiSkyColor: "#6366B8",
    hemiGroundColor: "#38396E",
    hemiIntensity: 0.85,
    fillColor: "#575AB0",
    fillIntensity: 0.72,
    rimColor: "#FFC691",
    rimIntensity: 0.65,
    ambientColor: "#484A98",
    ambientIntensity: 0.28,
    shadowTintHex: "#484A98",
    grade: {
      exposure: 1.04,
      brightness: 0.0,
      contrast: 0.12,
      saturation: 0.12,
      tintHex: "#FFC691",
      tintStrength: 0.05,
    },
    bloom: {
      intensity: 0.72,
      luminanceThreshold: 0.76,
      luminanceSmoothing: 0.28,
      radius: 0.74,
    },
    vignette: { offset: 0.3, darkness: 0.26 },
  },

  overcastAutumn: {
    id: "overcastAutumn",
    label: "Overcast Moody Autumn Mist",
    skyStops: ["#6D6B6A", "#9E9A96", "#C6C1BE", "#B9B5B0", "#A6A3A0"],
    starsOpacity: 0,
    backgroundHex: "#C6C1BE",
    fogColor: "#C6C1BE",
    fogNear: 16,
    fogFar: 72,
    keyColor: "#F5ECE2",
    keyIntensity: 1.75,
    defaultSunDir: [12, 24, 10],
    hemiSkyColor: "#CFCBC7",
    hemiGroundColor: "#5B4A3E",
    hemiIntensity: 0.95,
    fillColor: "#7E8DA3",
    fillIntensity: 0.52,
    rimColor: "#FFE2BA",
    rimIntensity: 0.35,
    ambientColor: "#525866",
    ambientIntensity: 0.24,
    shadowTintHex: "#465063",
    grade: {
      exposure: 1.0,
      brightness: -0.01,
      contrast: 0.11,
      saturation: 0.04,
      tintHex: "#C6C1BE",
      tintStrength: 0.04,
    },
    bloom: {
      intensity: 0.34,
      luminanceThreshold: 0.88,
      luminanceSmoothing: 0.25,
      radius: 0.55,
    },
    vignette: { offset: 0.34, darkness: 0.14 },
  },

  rainDesat: {
    id: "rainDesat",
    label: "Overcast Desaturated Rain Analogy",
    skyStops: ["#58606A", "#7A838E", "#9EA6B0", "#9099A3", "#78818C"],
    starsOpacity: 0,
    backgroundHex: "#9EA6B0",
    fogColor: "#98A1AB",
    fogNear: 14,
    fogFar: 60,
    keyColor: "#DCE4ED",
    keyIntensity: 1.35,
    defaultSunDir: [8, 22, 12],
    hemiSkyColor: "#A9B4C0",
    hemiGroundColor: "#4D524A",
    hemiIntensity: 0.98,
    fillColor: "#6E7E91",
    fillIntensity: 0.5,
    rimColor: "#C8D5E3",
    rimIntensity: 0.28,
    ambientColor: "#56616E",
    ambientIntensity: 0.28,
    shadowTintHex: "#4B5663",
    grade: {
      exposure: 0.96,
      brightness: -0.02,
      contrast: 0.06,
      saturation: -0.58,
      tintHex: "#9EA6B0",
      tintStrength: 0.08,
    },
    bloom: {
      intensity: 0.16,
      luminanceThreshold: 0.95,
      luminanceSmoothing: 0.2,
      radius: 0.4,
    },
    vignette: { offset: 0.32, darkness: 0.16 },
  },

  winterSnow: {
    id: "winterSnow",
    label: "Crisp High-Key Winter Snow",
    skyStops: ["#7696CC", "#9EBCEB", "#C9DFFF", "#99BFFA", "#6E9EF2"],
    starsOpacity: 0,
    backgroundHex: "#B8CFFF",
    fogColor: "#C5DBFF",
    fogNear: 24,
    fogFar: 98,
    keyColor: "#FFFDF8",
    keyIntensity: 2.35,
    defaultSunDir: [14, 22, 16],
    hemiSkyColor: "#B8D4FF",
    hemiGroundColor: "#7AA2F8",
    hemiIntensity: 1.05,
    fillColor: "#7AA2F8",
    fillIntensity: 0.75,
    rimColor: "#FFFFFF",
    rimIntensity: 0.5,
    ambientColor: "#7AA2F8",
    ambientIntensity: 0.3,
    shadowTintHex: "#7AA2F8",
    grade: {
      exposure: 1.12,
      brightness: 0.04,
      contrast: 0.06,
      saturation: -0.14,
      tintHex: "#B8CFFF",
      tintStrength: 0.06,
    },
    bloom: {
      intensity: 0.34,
      luminanceThreshold: 0.92,
      luminanceSmoothing: 0.24,
      radius: 0.58,
    },
    vignette: { offset: 0.4, darkness: 0.06 },
  },

  hologramGrid: {
    id: "hologramGrid",
    label: "Dark Cyan Holographic Blueprint Room",
    skyStops: ["#000208", "#000412", "#031229", "#01091C", "#000412"],
    starsOpacity: 0.18,
    backgroundHex: "#000412",
    fogColor: "#000412",
    fogNear: 16,
    fogFar: 64,
    keyColor: "#6BD6F9",
    keyIntensity: 1.15,
    defaultSunDir: [10, 18, 12],
    hemiSkyColor: "#39B9C1",
    hemiGroundColor: "#050B1F",
    hemiIntensity: 0.45,
    fillColor: "#50A2FF",
    fillIntensity: 0.48,
    rimColor: "#FFC365",
    rimIntensity: 0.7,
    ambientColor: "#061630",
    ambientIntensity: 0.22,
    shadowTintHex: "#000412",
    grade: {
      exposure: 1.08,
      brightness: 0.0,
      contrast: 0.18,
      saturation: 0.18,
      tintHex: "#6BD6F9",
      tintStrength: 0.05,
    },
    bloom: {
      intensity: 1.15,
      luminanceThreshold: 0.45,
      luminanceSmoothing: 0.32,
      radius: 0.82,
    },
    vignette: { offset: 0.24, darkness: 0.42 },
  },
};

export interface ApplyMoodOptions {
  /** Applies flashback exposure adjustment if true. */
  flashback?: boolean;
  /** Disable distance fog if the shot uses a tight macro studio void. */
  disableFog?: boolean;
}

/**
 * Imperatively synchronizes scene background, atmospheric fog, and optional WebGLRenderer exposure
 * with a VidGen 3D lighting mood preset.
 */
export function applyMoodToScene(
  scene: THREE.Scene,
  mood: LightingMoodId,
  renderer?: THREE.WebGLRenderer,
  options?: ApplyMoodOptions
): LightingMoodSpec {
  const spec = LIGHTING_MOODS[mood];
  scene.background = new THREE.Color(spec.backgroundHex);

  if (options?.disableFog) {
    scene.fog = null;
  } else {
    scene.fog = new THREE.Fog(spec.fogColor, spec.fogNear, spec.fogFar);
  }

  if (renderer) {
    // Keep renderer toneMapping linear/NoToneMapping so VidGenPostStack performs single-pass ACES.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = options?.flashback
      ? spec.grade.exposure * 0.96
      : spec.grade.exposure;
  }

  return spec;
}

export interface LightingRigProps {
  mood: LightingMoodId;
  /** Override primary directional sun/key direction `[x, y, z]`. */
  sunDir?: [number, number, number];
  /** Orthographic half-extent of the shadow camera frustum (default `22`). */
  shadowExtent?: number;
  /** Shadow map resolution (default `2048`). */
  shadowMapSize?: number;
  /** Enable real-time cast shadows from the key light (default `true`). */
  castShadow?: boolean;
  /** Disable scene distance fog (default `false`). */
  disableFog?: boolean;
}

/**
 * Complete R3F 4-light stylized PBR rig + chromatic cool-shadow fill + atmospheric fog.
 * Uses React.createElement so lightingMoods.ts remains pure TypeScript (.ts).
 */
export const LightingRig: React.FC<LightingRigProps> = ({
  mood,
  sunDir,
  shadowExtent = 22,
  shadowMapSize = 2048,
  castShadow = true,
  disableFog = false,
}) => {
  const { scene, gl } = useThree();
  const spec = LIGHTING_MOODS[mood];

  useEffect(() => {
    applyMoodToScene(scene, mood, gl, { disableFog });
  }, [scene, gl, mood, disableFog]);

  const keyPos: [number, number, number] = sunDir ?? [
    spec.defaultSunDir[0],
    spec.defaultSunDir[1],
    spec.defaultSunDir[2],
  ];

  // Opposing cool-shadow fill keeps shadow sides rich slate-blue / lavender instead of flat grey.
  const fillPos: [number, number, number] = [
    -keyPos[0] * 0.85,
    Math.max(8, keyPos[1] * 0.55),
    -keyPos[2] * 0.85,
  ];

  // Elevated rear rim light carves character & prop silhouettes cleanly off backgrounds.
  const rimPos: [number, number, number] = [
    -keyPos[0] * 0.5,
    Math.max(10, keyPos[1] * 0.75),
    -Math.abs(keyPos[2]) - 12,
  ];

  return React.createElement(
    "group",
    { name: `vidgen-lighting-${mood}` },
    React.createElement("directionalLight", {
      name: "key-light",
      position: keyPos,
      color: spec.keyColor,
      intensity: spec.keyIntensity,
      castShadow,
      "shadow-mapSize-width": shadowMapSize,
      "shadow-mapSize-height": shadowMapSize,
      "shadow-camera-near": 1,
      "shadow-camera-far": 120,
      "shadow-camera-left": -shadowExtent,
      "shadow-camera-right": shadowExtent,
      "shadow-camera-top": shadowExtent,
      "shadow-camera-bottom": -shadowExtent,
      "shadow-bias": -0.0004,
      "shadow-normalBias": 0.03,
    }),
    React.createElement("hemisphereLight", {
      name: "hemi-bounce",
      args: [spec.hemiSkyColor, spec.hemiGroundColor, spec.hemiIntensity],
    }),
    React.createElement("directionalLight", {
      name: "cool-shadow-fill",
      position: fillPos,
      color: spec.fillColor,
      intensity: spec.fillIntensity,
    }),
    React.createElement("directionalLight", {
      name: "rim-light",
      position: rimPos,
      color: spec.rimColor,
      intensity: spec.rimIntensity,
    }),
    React.createElement("ambientLight", {
      name: "ambient-floor",
      color: spec.ambientColor,
      intensity: spec.ambientIntensity,
    })
  );
};
