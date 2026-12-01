import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BlendFunction,
  BloomEffect,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  Effect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  NoiseEffect,
  OutlineEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import {
  FLASHBACK_GRADE_OVERRIDE,
  LIGHTING_MOODS,
  type LightingMoodId,
} from "./lightingMoods";

/** Layer 0 is the default outlineless stylized PBR 3D world. */
export const WORLD_PBR_LAYER = 0;
/** Layer 1 is reserved for optional selective thin-ink hero props & cutaways. */
export const SELECTIVE_INK_LAYER = 1;
/** Layer 2 is reserved for 3D inverted-hull outlined characters (never double-outlined by post ink). */
export const CHARACTER_LAYER = 2;

// ---------------------------------------------------------------------------
// 1. SkyDome — 5-Stop Untoned Vertical Gradient + Optional Starfield & Moon
// ---------------------------------------------------------------------------

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  void main() {
    vLocalDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uStop0;
  uniform vec3 uStop1;
  uniform vec3 uStop2;
  uniform vec3 uStop3;
  uniform vec3 uStop4;
  uniform float uStarsOpacity;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform float uSunGlowStrength;
  uniform vec3 uMoonColor;
  uniform float uHasMoon;

  varying vec3 vLocalDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vLocalDir);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

    // 5-stop vertical gradient: nadir(0.0) -> below-horizon(0.38) -> horizon(0.50) -> mid(0.72) -> zenith(1.0)
    vec3 col = mix(uStop0, uStop1, smoothstep(0.0, 0.38, h));
    col = mix(col, uStop2, smoothstep(0.36, 0.52, h));
    col = mix(col, uStop3, smoothstep(0.50, 0.74, h));
    col = mix(col, uStop4, smoothstep(0.72, 1.0, h));

    // Directional horizon/sun bloom halo (especially strong in goldenBacklit / dayMediterranean).
    if (uSunGlowStrength > 0.001) {
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      float wideHalo = pow(sunDot, 5.0) * 0.32 * uSunGlowStrength;
      float tightCore = pow(sunDot, 48.0) * 0.65 * uSunGlowStrength;
      col += uSunGlowColor * (wideHalo + tightCore);
    }

    // Deterministic starfield + crisp glowing moon disc for nightLantern / torchCourtyard.
    if (uStarsOpacity > 0.01 && dir.y > 0.04) {
      vec3 cell = floor(dir * 165.0);
      float rnd = hash31(cell);
      float starMask = smoothstep(0.9925, 0.9992, rnd) * smoothstep(0.05, 0.28, dir.y);
      col += vec3(0.92, 0.96, 1.0) * starMask * uStarsOpacity * 1.15;
    }

    if (uHasMoon > 0.5) {
      vec3 moonDir = normalize(vec3(-0.34, 0.42, -0.84));
      float mDot = dot(dir, moonDir);
      float disc = smoothstep(0.9972, 0.9982, mDot);
      float halo = pow(max(mDot, 0.0), 42.0) * 0.35;
      col = mix(col, uMoonColor * 1.2, disc) + uMoonColor * halo;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SkyDomeProps {
  mood: LightingMoodId;
  /** Sphere radius (default `160`). */
  radius?: number;
  /** Optional custom sun direction for horizon glow. */
  sunDir?: [number, number, number];
}

/**
 * Untoned 5-stop vertical gradient sky dome with mood-aware sun glow and deterministic night stars.
 */
export const SkyDome: React.FC<SkyDomeProps> = ({
  mood,
  radius = 160,
  sunDir,
}) => {
  const spec = LIGHTING_MOODS[mood];

  const material = useMemo(() => {
    const dir = sunDir ?? spec.defaultSunDir;
    const sunGlowStrength =
      mood === "goldenBacklit"
        ? 1.0
        : mood === "dayMediterranean"
          ? 0.42
          : mood === "dayPbr"
            ? 0.25
            : 0.0;

    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uStop0: { value: new THREE.Color(spec.skyStops[0]) },
        uStop1: { value: new THREE.Color(spec.skyStops[1]) },
        uStop2: { value: new THREE.Color(spec.skyStops[2]) },
        uStop3: { value: new THREE.Color(spec.skyStops[3]) },
        uStop4: { value: new THREE.Color(spec.skyStops[4]) },
        uStarsOpacity: { value: spec.starsOpacity },
        uSunDir: { value: new THREE.Vector3(dir[0], dir[1], dir[2]).normalize() },
        uSunGlowColor: { value: new THREE.Color(spec.keyColor) },
        uSunGlowStrength: { value: sunGlowStrength },
        uMoonColor: { value: new THREE.Color(spec.moonColor ?? "#F4FAFF") },
        uHasMoon: { value: spec.moonColor ? 1.0 : 0.0 },
      },
    });
  }, [mood, spec, sunDir]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <mesh name={`vidgen-skydome-${mood}`} scale={[radius, radius, radius]} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 24]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
};

// ---------------------------------------------------------------------------
// 2. CutawayBox — Subterranean / Interior Cross-Section + Practical Lantern
// ---------------------------------------------------------------------------

const STRATA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STRATA_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uDeepColor;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    float wave = sin(vUv.x * 18.0) * 0.025 + sin(vUv.x * 41.0 + 1.3) * 0.012;
    float y = clamp(vUv.y + wave, 0.0, 1.0);
    vec3 col = mix(uDeepColor, uMidColor, smoothstep(0.15, 0.58, y));
    col = mix(col, uTopColor, smoothstep(0.62, 0.94, y));

    // Subtle sediment striation lines for tactile diorama craft.
    float bands = 0.94 + 0.06 * sin(y * 55.0);
    float light = 0.68 + 0.32 * max(dot(normalize(vNormal), normalize(vec3(0.3, 0.8, 0.5))), 0.0);
    gl_FragColor = vec4(col * bands * light, 1.0);
  }
`;

export interface CutawayBoxProps {
  /** Outer width, height, depth of the excavated cutaway box `[w, h, d]` (default `[8, 4.5, 4]`). */
  size?: [number, number, number];
  /** World position of the cutaway center (default `[0, -2.25, 0]`). */
  position?: [number, number, number];
  /** Local position inside the cutaway for the warm practical lantern + glow orb. */
  lanternPos?: [number, number, number];
  /** Three earth-strata colors `[upper, middle, deep]` (default warm ochre Reel 4/3 palette). */
  strataColors?: [string, string, string];
  /** Warm practical lantern light color (default `#FEB67A`). */
  lanternColor?: string;
  /** Practical point-light intensity (default `5.5`). */
  lanternIntensity?: number;
  /** Practical point-light reach distance (default `12`). */
  lanternDistance?: number;
  /** Optional thin dark trim along the open front cross-section lip (default `true`). */
  showRimBorder?: boolean;
  children?: React.ReactNode;
}

/**
 * Open-front subterranean or interior architectural cross-section box with layered strata walls,
 * optional rim trim, and a warm practical point-light lantern with emissive bloom orb.
 */
export const CutawayBox: React.FC<CutawayBoxProps> = ({
  size = [8, 4.5, 4],
  position = [0, -2.25, 0],
  lanternPos,
  strataColors = ["#FBB72F", "#D98E2B", "#8B5731"],
  lanternColor = "#FEB67A",
  lanternIntensity = 5.5,
  lanternDistance = 12,
  showRimBorder = true,
  children,
}) => {
  const [w, h, d] = size;
  const wallT = 0.28;
  const resolvedLanternPos: [number, number, number] = lanternPos ?? [
    -w * 0.22,
    h * 0.2,
    0,
  ];

  const strataMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: STRATA_VERTEX_SHADER,
        fragmentShader: STRATA_FRAGMENT_SHADER,
        uniforms: {
          uTopColor: { value: new THREE.Color(strataColors[0]) },
          uMidColor: { value: new THREE.Color(strataColors[1]) },
          uDeepColor: { value: new THREE.Color(strataColors[2]) },
        },
      }),
    [strataColors]
  );

  useEffect(() => {
    return () => {
      strataMat.dispose();
    };
  }, [strataMat]);

  return (
    <group name="vidgen-cutaway-box" position={position}>
      {/* Back earth wall */}
      <mesh position={[0, 0, -d / 2]} receiveShadow>
        <boxGeometry args={[w, h, wallT]} />
        <meshStandardMaterial color={strataColors[2]} roughness={0.92} metalness={0.0} />
      </mesh>

      {/* Floor */}
      <mesh position={[0, -h / 2 + wallT / 2, 0]} receiveShadow>
        <boxGeometry args={[w, wallT, d]} />
        <meshStandardMaterial color={strataColors[2]} roughness={0.94} metalness={0.0} />
      </mesh>

      {/* Ceiling earth slab */}
      <mesh position={[0, h / 2 - wallT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, wallT, d]} />
        <meshStandardMaterial color={strataColors[0]} roughness={0.88} metalness={0.0} />
      </mesh>

      {/* Left & right side cross-section walls */}
      <mesh position={[-w / 2 + wallT / 2, 0, 0]} receiveShadow>
        <boxGeometry args={[wallT, h, d]} />
        <primitive object={strataMat} attach="material" />
      </mesh>
      <mesh position={[w / 2 - wallT / 2, 0, 0]} receiveShadow>
        <boxGeometry args={[wallT, h, d]} />
        <primitive object={strataMat} attach="material" />
      </mesh>

      {/* Front-facing graphic cutaway border frame */}
      {showRimBorder ? (
        <group position={[0, 0, d / 2 + 0.02]}>
          <mesh position={[0, h / 2 - 0.08, 0]}>
            <boxGeometry args={[w + 0.08, 0.16, 0.08]} />
            <meshStandardMaterial color="#241A0C" roughness={0.85} />
          </mesh>
          <mesh position={[0, -h / 2 + 0.08, 0]}>
            <boxGeometry args={[w + 0.08, 0.16, 0.08]} />
            <meshStandardMaterial color="#241A0C" roughness={0.85} />
          </mesh>
          <mesh position={[-w / 2 + 0.08, 0, 0]}>
            <boxGeometry args={[0.16, h, 0.08]} />
            <meshStandardMaterial color="#241A0C" roughness={0.85} />
          </mesh>
          <mesh position={[w / 2 - 0.08, 0, 0]}>
            <boxGeometry args={[0.16, h, 0.08]} />
            <meshStandardMaterial color="#241A0C" roughness={0.85} />
          </mesh>
        </group>
      ) : null}

      {/* Practical interior lantern point light + emissive core & soft halo */}
      <group name="cutaway-practical-lantern" position={resolvedLanternPos}>
        <pointLight
          color={lanternColor}
          intensity={lanternIntensity}
          distance={lanternDistance}
          decay={1.6}
          castShadow
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
          shadow-bias={-0.001}
        />
        {/* Emissive HDR core triggers post-stack Bloom automatically */}
        <mesh>
          <sphereGeometry args={[0.16, 16, 16]} />
          <meshBasicMaterial color={lanternColor} toneMapped={false} />
        </mesh>
        {/* Outer soft additive radial halo */}
        <mesh>
          <sphereGeometry args={[0.55, 16, 16]} />
          <meshBasicMaterial
            color={lanternColor}
            transparent
            opacity={0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {children}
    </group>
  );
};

// ---------------------------------------------------------------------------
// 3. VolumetricCone — Custom Additive Fresnel Spotlight / Sun-Shaft Beam
// ---------------------------------------------------------------------------

const VOLUMETRIC_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const VOLUMETRIC_CONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uSoftness;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // Soft Fresnel edge fade so cone sides never show hard polygon edges.
    float edgeFade = pow(abs(dot(normalize(vNormalWorld), viewDir)), uSoftness);
    // Axial falloff: bright near emitter (vUv.y = 1.0), fading cleanly toward base (vUv.y = 0.0).
    float axialFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
    float alpha = edgeFade * axialFade * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export interface VolumetricConeProps {
  /** Apex / emitter world position `[x, y, z]`. */
  position: [number, number, number];
  /** World target point the beam aims toward (default straight down). */
  target?: [number, number, number];
  /** Beam tint hex (default warm searchlight `#FCEBC4`). */
  color?: string;
  /** Base radius of the cone at its far end (default `2.6`). */
  radius?: number;
  /** Length of the beam if `target` is omitted or overridden (default `12`). */
  length?: number;
  /** Peak additive beam opacity (default `0.28`). */
  opacity?: number;
  /** Fresnel edge-softness exponent (default `1.65`). */
  softness?: number;
}

/**
 * Additive Fresnel-faded volumetric spotlight cone for dusk watchtowers, lanterns, and sunbeams.
 */
export const VolumetricCone: React.FC<VolumetricConeProps> = ({
  position,
  target,
  color = "#FCEBC4",
  radius = 2.6,
  length = 12,
  opacity = 0.28,
  softness = 1.65,
}) => {
  const { midpoint, quaternion, beamLength } = useMemo(() => {
    const start = new THREE.Vector3(position[0], position[1], position[2]);
    const end = target
      ? new THREE.Vector3(target[0], target[1], target[2])
      : new THREE.Vector3(position[0], position[1] - length, position[2]);

    const delta = new THREE.Vector3().subVectors(end, start);
    const dist = Math.max(0.1, delta.length());
    const dir = delta.clone().normalize();
    // ConeGeometry points apex at +Y and base at -Y; align -Y along dir.
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dir
    );
    const mid = start.clone().addScaledVector(dir, dist * 0.5);

    return {
      midpoint: [mid.x, mid.y, mid.z] as [number, number, number],
      quaternion: quat,
      beamLength: dist,
    };
  }, [position, target, length]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_CONE_VERT,
        fragmentShader: VOLUMETRIC_CONE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
          uSoftness: { value: softness },
        },
      }),
    [color, opacity, softness]
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <mesh
      name="vidgen-volumetric-cone"
      position={midpoint}
      quaternion={quaternion}
      renderOrder={10}
    >
      <coneGeometry args={[radius, beamLength, 32, 1, true]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
};

// ---------------------------------------------------------------------------
// 4. Custom Directional Whip-Blur Post Effect (Shutter Motion Blur)
// ---------------------------------------------------------------------------

const WHIP_BLUR_FRAGMENT = /* glsl */ `
  uniform float uStrength;
  uniform vec2 uDirection;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    if (uStrength <= 0.0005) {
      outputColor = inputColor;
      return;
    }
    vec4 acc = vec4(0.0);
    for (int i = -4; i <= 4; i++) {
      float offset = float(i) / 4.0;
      vec2 sampleUv = clamp(
        uv + uDirection * (offset * uStrength * 0.045),
        vec2(0.001),
        vec2(0.999)
      );
      acc += texture2D(inputBuffer, sampleUv);
    }
    outputColor = acc / 9.0;
  }
`;

class DirectionalWhipBlurEffect extends Effect {
  constructor(strength = 0, angleRad = 0) {
    super("DirectionalWhipBlurEffect", WHIP_BLUR_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ["uStrength", new THREE.Uniform(strength)],
        [
          "uDirection",
          new THREE.Uniform(
            new THREE.Vector2(Math.cos(angleRad), Math.sin(angleRad))
          ),
        ],
      ]),
    });
  }

  public setParams(strength: number, angleRad: number): void {
    const strengthUniform = this.uniforms.get("uStrength");
    const dirUniform = this.uniforms.get("uDirection");
    if (strengthUniform) {
      strengthUniform.value = Math.max(0, strength);
    }
    if (dirUniform && dirUniform.value instanceof THREE.Vector2) {
      dirUniform.value.set(Math.cos(angleRad), Math.sin(angleRad));
    }
  }
}

// ---------------------------------------------------------------------------
// 5. VidGenPostStack — Strict-TS R3F Post-Processing Composer Stack
// ---------------------------------------------------------------------------

export interface VidGenPostStackProps {
  mood: LightingMoodId;
  /** Normalized DOF focus distance (`0..1`, default `0.02`). Active only when `dofBokehScale > 0`. */
  dofFocusDistance?: number;
  /** Optical DOF bokeh blur scale (default `0` = sharp wide aerial; `2.5..5.0` for CU/MS/macro). */
  dofBokehScale?: number;
  /** DOF focal length window (default `0.04`). */
  dofFocalLength?: number;
  /** Enables flashback desaturation (~-42%) + subtle film grain (OFF by default!). */
  flashbackGrain?: boolean;
  /** Shutter directional whip-blur intensity (`0..1`, driven by camera whip-pan velocity). */
  whipBlurStrength?: number;
  /** Direction of whip-blur streak in radians (`0` = horizontal, `Math.PI/2` = vertical). */
  whipBlurAngle?: number;
  /** Enables optional selective thin contour ink ONLY on meshes in `SELECTIVE_INK_LAYER`. */
  selectiveInk?: boolean;
  /** Hex integer color for selective hero-prop ink (default `0x1f1c23`). */
  selectiveInkColor?: number;
  /** MSAA samples on EffectComposer (default `4`). */
  multisampling?: number;
}

/**
 * Complete VidGen 3D post-processing stack powered directly by `postprocessing@6.39+`
 * (fully compatible with `three@0.187+` without deprecated `WebGLMultipleRenderTargets`):
 * optional Selective Ink (Layer 1 only) -> optional Optical DOF -> HDR Additive Bloom ->
 * optional Directional Whip-Blur -> ACES Filmic Tone Mapping -> Mood Grade ->
 * subtle Vignette -> conditional Flashback Film Grain.
 */
export const VidGenPostStack: React.FC<VidGenPostStackProps> = ({
  mood,
  dofFocusDistance = 0.02,
  dofBokehScale = 0,
  dofFocalLength = 0.04,
  flashbackGrain = false,
  whipBlurStrength = 0,
  whipBlurAngle = 0,
  selectiveInk = false,
  selectiveInkColor = 0x1f1c23,
  multisampling = 4,
}) => {
  const { gl, scene, camera, size } = useThree();
  const spec = LIGHTING_MOODS[mood];

  const brightness =
    spec.grade.brightness +
    (flashbackGrain ? FLASHBACK_GRADE_OVERRIDE.brightnessDelta : 0);
  const contrast =
    spec.grade.contrast +
    (flashbackGrain ? FLASHBACK_GRADE_OVERRIDE.contrastDelta : 0);
  const saturation = Math.max(
    -0.95,
    Math.min(
      0.95,
      spec.grade.saturation +
        (flashbackGrain ? FLASHBACK_GRADE_OVERRIDE.saturationDelta : 0)
    )
  );

  const bundle = useMemo(() => {
    const composer = new EffectComposer(gl, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const outlineEffect = new OutlineEffect(scene, camera, {
      blendFunction: BlendFunction.ALPHA,
      edgeStrength: 2.2,
      pulseSpeed: 0,
      visibleEdgeColor: selectiveInkColor,
      hiddenEdgeColor: selectiveInkColor,
      xRay: false,
      blur: false,
    });
    outlineEffect.selectionLayer = SELECTIVE_INK_LAYER;

    const dofEffect = new DepthOfFieldEffect(camera, {
      focusDistance: dofFocusDistance,
      focalLength: dofFocalLength,
      bokehScale: Math.max(0, dofBokehScale),
    });

    const bloomEffect = new BloomEffect({
      intensity: spec.bloom.intensity,
      luminanceThreshold: Math.max(1.0, spec.bloom.luminanceThreshold),
      luminanceSmoothing: spec.bloom.luminanceSmoothing,
      mipmapBlur: false,
      radius: spec.bloom.radius,
    });

    const whipEffect = new DirectionalWhipBlurEffect(whipBlurStrength, whipBlurAngle);
    const toneEffect = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    const bcEffect = new BrightnessContrastEffect({ brightness, contrast });
    const hsEffect = new HueSaturationEffect({ hue: 0, saturation });
    const vignetteEffect = new VignetteEffect({
      eskil: false,
      offset: spec.vignette.offset,
      darkness: spec.vignette.darkness,
    });
    const noiseEffect = new NoiseEffect({
      premultiply: true,
      blendFunction: BlendFunction.SOFT_LIGHT,
    });
    noiseEffect.blendMode.opacity.value = flashbackGrain
      ? FLASHBACK_GRADE_OVERRIDE.grainOpacity
      : 0;

    const activeEffects: Effect[] = [];
    if (selectiveInk) activeEffects.push(outlineEffect);
    if (dofBokehScale > 0.01) activeEffects.push(dofEffect);
    activeEffects.push(bloomEffect, whipEffect, toneEffect, bcEffect, hsEffect, vignetteEffect);
    if (flashbackGrain) activeEffects.push(noiseEffect);

    const effectPass = new EffectPass(camera, ...activeEffects);
    composer.addPass(effectPass);
    composer.setSize(size.width, size.height);

    return {
      composer,
      outlineEffect,
      dofEffect,
      bloomEffect,
      whipEffect,
      toneEffect,
      bcEffect,
      hsEffect,
      vignetteEffect,
      noiseEffect,
    };
  }, [
    gl,
    scene,
    camera,
    multisampling,
    selectiveInk,
    selectiveInkColor,
    dofBokehScale > 0.01,
    flashbackGrain,
  ]);

  // Synchronize per-frame uniforms deterministically before R3F draws.
  bundle.bloomEffect.intensity = spec.bloom.intensity;
  bundle.bloomEffect.luminanceMaterial.threshold = spec.bloom.luminanceThreshold;
  bundle.bloomEffect.luminanceMaterial.smoothing = spec.bloom.luminanceSmoothing;
  bundle.whipEffect.setParams(whipBlurStrength, whipBlurAngle);
  bundle.bcEffect.brightness = brightness;
  bundle.bcEffect.contrast = contrast;
  bundle.hsEffect.saturation = saturation;
  bundle.vignetteEffect.offset = spec.vignette.offset;
  bundle.vignetteEffect.darkness = spec.vignette.darkness;
  if (dofBokehScale > 0.01) {
    bundle.dofEffect.bokehScale = dofBokehScale;
    const coc = bundle.dofEffect.cocMaterial;
    if (coc) {
      coc.focusDistance = dofFocusDistance;
      coc.focalLength = dofFocalLength;
    }
  }
  if (selectiveInk) {
    // Collect Layer-1 objects deterministically for selective thin contour ink.
    const selected: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.layers.isEnabled(SELECTIVE_INK_LAYER)) {
        selected.push(obj);
      }
    });
    bundle.outlineEffect.selection.set(selected);
  }

  useEffect(() => {
    bundle.composer.setSize(size.width, size.height);
  }, [bundle, size.width, size.height]);

  useEffect(() => {
    return () => {
      bundle.composer.dispose();
    };
  }, [bundle]);

  // Take over final render pass at priority 1 so Remotion captures the post-processed frame.
  useFrame(() => {
    bundle.composer.render();
  }, 1);

  return null;
};
