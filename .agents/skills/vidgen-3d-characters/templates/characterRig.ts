import React, { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import {
  ExpressionId,
  FaceFeatureOptions,
  renderFaceDecalTexture,
} from "./faceDecals";

export type { ExpressionId, FaceFeatureOptions };
export { renderFaceDecalTexture };

export const CHARACTER_LAYER = 2;

export type CharacterRigStyle = "ivory-stick" | "peach-tube";

export type TorsoShape = "capsule" | "pear" | "beveled";

export type HatType =
  | "none"
  | "cap"
  | "helmet"
  | "crown"
  | "boater"
  | "tophat"
  | "straw"
  | "aviator"
  | "hardHat"
  | "beanie";

export interface CharacterConfig {
  id: string;
  style: CharacterRigStyle;
  /** Standing height in world units (feet y=0 to crown top). Default: 1.75 */
  height?: number;
  /** Torso geometry silhouette. Default: "capsule" */
  torsoShape?: TorsoShape;
  shirtColor?: string;
  pantsColor?: string;
  outlineColor?: string;
  /** Relative inverted-hull inflation ratio against head radius (default 0.055 ivory, 0.044 peach) */
  outlineThickness?: number;
  hat?: HatType;
  hatColor?: string;
  faceOptions?: FaceFeatureOptions;
}

export interface CharacterPose {
  position: [number, number, number];
  bodyYaw?: number;
  headYaw?: number;
  headPitch?: number;
  walkPhase?: number;
  /** Volume-preserving vertical squash-and-stretch factor (1 = neutral) */
  squashY?: number;
  armLAngle?: number;
  armRAngle?: number;
  legLAngle?: number;
  legRAngle?: number;
  expression?: ExpressionId;
  /** Blink closure: boolean (true = closed) or 0..1 interpolation */
  blink?: boolean | number;
  /** Anger crimson face flush: boolean or 0..1 intensity */
  angerFlush?: boolean | number;
  sweatDrop?: boolean;
  sootSmudge?: boolean;
  /** Side/tilt lean in radians */
  leanZ?: number;
}

export interface CharacterRigHandle {
  id: string;
  config: Required<Omit<CharacterConfig, "faceOptions">> & {
    faceOptions: FaceFeatureOptions;
  };
  root: THREE.Group;
  squashGroup: THREE.Group;
  hipGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headPivot: THREE.Group;
  hatMount: THREE.Group;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  forearmLPivot: THREE.Group;
  forearmRPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
  shinLPivot: THREE.Group;
  shinRPivot: THREE.Group;
  handLMount: THREE.Group;
  handRMount: THREE.Group;
  headMesh: THREE.Mesh;
  headMaterial: THREE.MeshStandardMaterial;
  faceDecalMaterial: THREE.MeshStandardMaterial;
  headRadius: number;
  baseSkinColor: THREE.Color;
  dispose: () => void;
}

const DEFAULT_IVORY_SKIN = "#F7F1EB";
const DEFAULT_IVORY_OUTLINE = "#1D1214";
const DEFAULT_PEACH_OUTLINE = "#1A0A0F";
const FLUSH_TARGET_COLOR = new THREE.Color("#E85A56");

let peachSkinTextureCache: THREE.CanvasTexture | null = null;

function getPeachSkinGradientTexture(): THREE.CanvasTexture {
  if (peachSkinTextureCache) {
    return peachSkinTextureCache;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, "#FDBD7F");
    grad.addColorStop(0.55, "#F2A86C");
    grad.addColorStop(1.0, "#D9894D");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  peachSkinTextureCache = tex;
  return tex;
}

/**
 * Generates an inverted-hull outline geometry by averaging smooth vertex normals
 * across shared positions so hard-edged primitives (hats, beveled vests, cylinders)
 * inflate evenly with zero cracked seams.
 */
function createInvertedHullGeometry(
  source: THREE.BufferGeometry,
  offset: number
): THREE.BufferGeometry {
  const geo = source.clone();
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;

  // Accumulate smooth averaged normals per quantized vertex position
  const accum = new Map<string, [number, number, number]>();
  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 1000)},${Math.round(
      posAttr.getY(i) * 1000
    )},${Math.round(posAttr.getZ(i) * 1000)}`;
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);
    const prev = accum.get(key);
    if (prev) {
      prev[0] += nx;
      prev[1] += ny;
      prev[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }

  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 1000)},${Math.round(
      posAttr.getY(i) * 1000
    )},${Math.round(posAttr.getZ(i) * 1000)}`;
    const sum = accum.get(key);
    let nx = sum ? sum[0] : normAttr.getX(i);
    let ny = sum ? sum[1] : normAttr.getY(i);
    let nz = sum ? sum[2] : normAttr.getZ(i);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    posAttr.setXYZ(
      i,
      posAttr.getX(i) + nx * offset,
      posAttr.getY(i) + ny * offset,
      posAttr.getZ(i) + nz * offset
    );
  }
  posAttr.needsUpdate = true;
  return geo;
}

function tagCharacterLayers(obj: THREE.Object3D): void {
  // Keep layer 0 active so default cameras & shadow lights always render the rig,
  // while enabling CHARACTER_LAYER (2) for explicit layer filtering.
  obj.layers.enable(0);
  obj.layers.enable(CHARACTER_LAYER);
}

function addOutlinedMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  outlineMaterial: THREE.MeshBasicMaterial,
  outlineOffset: number,
  ownedGeos: THREE.BufferGeometry[],
  options: {
    position?: [number, number, number];
    rotation?: [number, number, number];
    scale?: [number, number, number];
    castShadow?: boolean;
    receiveShadow?: boolean;
    withOutline?: boolean;
  } = {}
): THREE.Mesh {
  ownedGeos.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  if (options.position) mesh.position.set(...options.position);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  if (options.scale) mesh.scale.set(...options.scale);
  tagCharacterLayers(mesh);
  parent.add(mesh);

  if (options.withOutline !== false && outlineOffset > 0) {
    const hullGeo = createInvertedHullGeometry(geometry, outlineOffset);
    ownedGeos.push(hullGeo);
    const hull = new THREE.Mesh(hullGeo, outlineMaterial);
    hull.castShadow = false;
    hull.receiveShadow = false;
    tagCharacterLayers(hull);
    mesh.add(hull);
  }

  return mesh;
}

function createTorsoGeometry(
  shape: TorsoShape,
  radius: number,
  height: number
): THREE.BufferGeometry {
  if (shape === "pear") {
    const pts: THREE.Vector2[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = bottom, 1 = top
      const y = (t - 0.5) * height;
      let r: number;
      if (t < 0.14) {
        r = radius * 1.16 * Math.sin((t / 0.14) * (Math.PI / 2));
      } else if (t > 0.86) {
        r = radius * 0.72 * Math.cos(((t - 0.86) / 0.14) * (Math.PI / 2));
      } else {
        const u = (t - 0.14) / 0.72;
        r = radius * (1.16 - 0.44 * Math.pow(u, 1.25));
      }
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, 24);
  }

  if (shape === "beveled") {
    const w = radius * 1.75;
    const h = height * 0.82;
    const r = radius * 0.45;
    const rounded = new THREE.Shape();
    rounded.moveTo(-w / 2 + r, -h / 2);
    rounded.lineTo(w / 2 - r, -h / 2);
    rounded.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    rounded.lineTo(w / 2, h / 2 - r);
    rounded.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    rounded.lineTo(-w / 2 + r, h / 2);
    rounded.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    rounded.lineTo(-w / 2, -h / 2 + r);
    rounded.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

    const depth = radius * 0.95;
    const geo = new THREE.ExtrudeGeometry(rounded, {
      depth,
      bevelEnabled: true,
      bevelThickness: radius * 0.24,
      bevelSize: radius * 0.2,
      bevelSegments: 4,
      curveSegments: 12,
    });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    return geo;
  }

  // Default: "capsule"
  const straightLen = Math.max(0.05, height - radius * 2);
  return new THREE.CapsuleGeometry(radius, straightLen, 10, 22);
}

function buildHat(
  hatMount: THREE.Group,
  hatType: HatType,
  hatColor: string,
  headR: number,
  outlineMat: THREE.MeshBasicMaterial,
  outlineOffset: number,
  ownedGeos: THREE.BufferGeometry[],
  ownedMats: THREE.Material[]
): void {
  if (hatType === "none") return;

  const mainMat = new THREE.MeshStandardMaterial({
    color: hatColor,
    roughness: hatType === "helmet" || hatType === "crown" ? 0.34 : 0.72,
    metalness: hatType === "helmet" || hatType === "crown" ? 0.55 : 0.04,
  });
  ownedMats.push(mainMat);

  const accentMat = new THREE.MeshStandardMaterial({
    color: hatType === "boater" ? "#C53030" : "#E5B43B",
    roughness: 0.42,
    metalness: hatType === "crown" || hatType === "tophat" ? 0.45 : 0.08,
  });
  ownedMats.push(accentMat);

  const hatOffset = outlineOffset * 0.82;

  switch (hatType) {
    case "cap": {
      // Snug dome + forward overhanging bill that casts real forehead shadow
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 1.04, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.1, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 0.94, headR * 1.0, headR * 0.12, 20),
        mainMat,
        outlineMat,
        hatOffset * 0.7,
        ownedGeos,
        {
          position: [0, headR * 0.18, headR * 0.56],
          rotation: [0.16, 0, 0],
          scale: [0.88, 1, 0.76],
        }
      );
      break;
    }

    case "helmet": {
      // Wide-brim military / kettle helmet casting dramatic brow shadow
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 1.06, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.14, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.12, headR * 1.38, headR * 0.16, 26),
        mainMat,
        outlineMat,
        hatOffset * 0.75,
        ownedGeos,
        { position: [0, headR * 0.16, 0] }
      );
      break;
    }

    case "crown": {
      // Royal gold ring + 5 pointed prongs + crimson jewel beads
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 0.92, headR * 0.78, headR * 0.52, 20),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.94, 0] }
      );
      const jewelMat = new THREE.MeshStandardMaterial({
        color: "#C92A2A",
        roughness: 0.25,
        metalness: 0.2,
      });
      ownedMats.push(jewelMat);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.PI * 0.5;
        const px = Math.cos(a) * headR * 0.82;
        const pz = Math.sin(a) * headR * 0.82;
        addOutlinedMesh(
          hatMount,
          new THREE.ConeGeometry(headR * 0.22, headR * 0.44, 6),
          mainMat,
          outlineMat,
          hatOffset * 0.65,
          ownedGeos,
          { position: [px, headR * 1.34, pz] }
        );
        addOutlinedMesh(
          hatMount,
          new THREE.SphereGeometry(headR * 0.1, 10, 8),
          jewelMat,
          outlineMat,
          hatOffset * 0.4,
          ownedGeos,
          { position: [px * 1.02, headR * 0.92, pz * 1.02] }
        );
      }
      break;
    }

    case "boater": {
      // Wide flat circular straw brim + flat crown + colored ribbon band
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.48, headR * 1.48, headR * 0.1, 28),
        mainMat,
        outlineMat,
        hatOffset * 0.75,
        ownedGeos,
        { position: [0, headR * 0.62, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 0.94, headR * 0.96, headR * 0.52, 24),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.92, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 0.97, headR * 0.98, headR * 0.16, 24),
        accentMat,
        outlineMat,
        0,
        ownedGeos,
        { position: [0, headR * 0.74, 0], withOutline: false }
      );
      break;
    }

    case "tophat": {
      // Classic tall flared top hat with gold hatband
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.44, headR * 1.44, headR * 0.11, 28),
        mainMat,
        outlineMat,
        hatOffset * 0.75,
        ownedGeos,
        { position: [0, headR * 0.64, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.06, headR * 0.9, headR * 1.24, 24),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 1.28, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 0.95, headR * 0.93, headR * 0.2, 24),
        accentMat,
        outlineMat,
        0,
        ownedGeos,
        { position: [0, headR * 0.78, 0], withOutline: false }
      );
      break;
    }

    case "straw": {
      // Wide rural straw hat with sun-casting brim
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.06, headR * 1.42, headR * 0.16, 28),
        mainMat,
        outlineMat,
        hatOffset * 0.72,
        ownedGeos,
        { position: [0, headR * 0.56, -headR * 0.04], rotation: [-0.14, 0, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 0.94, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.62, -headR * 0.05], rotation: [-0.14, 0, 0] }
      );
      break;
    }

    case "aviator": {
      // Leather flight helmet + ear flaps + raised brow goggle rims
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 1.06, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.06, 0] }
      );
      for (const side of [-1, 1]) {
        addOutlinedMesh(
          hatMount,
          new THREE.BoxGeometry(headR * 0.16, headR * 0.52, headR * 0.36),
          mainMat,
          outlineMat,
          hatOffset * 0.65,
          ownedGeos,
          { position: [side * headR * 1.0, -headR * 0.18, 0] }
        );
      }
      // Twin 3D goggle cups resting on the forehead
      const lensMat = new THREE.MeshStandardMaterial({
        color: "#A5D8F3",
        roughness: 0.18,
        metalness: 0.35,
      });
      ownedMats.push(lensMat);
      for (const side of [-1, 1]) {
        addOutlinedMesh(
          hatMount,
          new THREE.CylinderGeometry(headR * 0.28, headR * 0.28, headR * 0.22, 16),
          accentMat,
          outlineMat,
          hatOffset * 0.6,
          ownedGeos,
          {
            position: [side * headR * 0.34, headR * 0.48, headR * 0.92],
            rotation: [Math.PI / 2 - 0.2, 0, 0],
          }
        );
        addOutlinedMesh(
          hatMount,
          new THREE.CylinderGeometry(headR * 0.2, headR * 0.2, headR * 0.25, 14),
          lensMat,
          outlineMat,
          0,
          ownedGeos,
          {
            position: [side * headR * 0.34, headR * 0.48, headR * 0.92],
            rotation: [Math.PI / 2 - 0.2, 0, 0],
            withOutline: false,
          }
        );
      }
      break;
    }

    case "hardHat": {
      // Industrial safety helmet with top rib crest & front brim
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 1.08, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.14, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.BoxGeometry(headR * 0.26, headR * 0.22, headR * 1.56),
        mainMat,
        outlineMat,
        hatOffset * 0.65,
        ownedGeos,
        { position: [0, headR * 1.06, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.CylinderGeometry(headR * 1.12, headR * 1.18, headR * 0.12, 22),
        mainMat,
        outlineMat,
        hatOffset * 0.7,
        ownedGeos,
        { position: [0, headR * 0.16, headR * 0.22], scale: [1.0, 1, 1.12] }
      );
      break;
    }

    case "beanie": {
      // Rounded knit dome + thick folded cuff + top pom-pom
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 1.04, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        mainMat,
        outlineMat,
        hatOffset,
        ownedGeos,
        { position: [0, headR * 0.12, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.TorusGeometry(headR * 1.0, headR * 0.16, 10, 24),
        mainMat,
        outlineMat,
        hatOffset * 0.65,
        ownedGeos,
        { position: [0, headR * 0.2, 0], rotation: [Math.PI / 2, 0, 0] }
      );
      addOutlinedMesh(
        hatMount,
        new THREE.SphereGeometry(headR * 0.26, 12, 10),
        accentMat,
        outlineMat,
        hatOffset * 0.65,
        ownedGeos,
        { position: [0, headR * 1.24, 0] }
      );
      break;
    }
  }
}

function defaultHatColor(hat: HatType): string {
  switch (hat) {
    case "crown":
      return "#FFBB00";
    case "helmet":
      return "#8A94A0";
    case "boater":
    case "straw":
      return "#E8C56E";
    case "tophat":
      return "#2B2D36";
    case "aviator":
      return "#7E4B27";
    case "hardHat":
      return "#F4C430";
    case "beanie":
      return "#C9443A";
    case "cap":
    default:
      return "#2E5485";
  }
}

/**
 * Pure Three.js 3D-integrated outlined character rig builder.
 * Supports both VidGen 3D rig tiers:
 * - "ivory-stick": 3.35 HH warm-ivory 3D sphere head + capsule/pear/beveled torso + thin dark stick limbs
 * - "peach-tube": 3.05 HH warm peach-apricot gradient head + 3D ears + colored outlined tube limbs + mitten hands & shoes
 */
export function createCharacterRig(config: CharacterConfig): CharacterRigHandle {
  const isPeach = config.style === "peach-tube";
  const standingHeight = config.height ?? 1.75;
  const targetHH = isPeach ? 3.05 : 3.35;
  const headDiameter = standingHeight / targetHH;
  const headR = headDiameter * 0.5;

  const resolvedConfig = {
    id: config.id,
    style: config.style,
    height: standingHeight,
    torsoShape: config.torsoShape ?? "capsule",
    shirtColor: config.shirtColor ?? (isPeach ? "#8A2D1B" : "#3A6EA5"),
    pantsColor: config.pantsColor ?? (isPeach ? "#4B5668" : "#222630"),
    outlineColor:
      config.outlineColor ??
      (isPeach ? DEFAULT_PEACH_OUTLINE : DEFAULT_IVORY_OUTLINE),
    outlineThickness: config.outlineThickness ?? (isPeach ? 0.044 : 0.055),
    hat: config.hat ?? "none",
    hatColor: config.hatColor ?? defaultHatColor(config.hat ?? "none"),
    faceOptions: config.faceOptions ?? {},
  };

  const outlineOffset = headR * resolvedConfig.outlineThickness;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const outlineMat = new THREE.MeshBasicMaterial({
    color: resolvedConfig.outlineColor,
    side: THREE.BackSide,
  });
  ownedMats.push(outlineMat);

  const stickMat = new THREE.MeshStandardMaterial({
    color: resolvedConfig.outlineColor,
    roughness: 0.85,
    metalness: 0.02,
  });
  ownedMats.push(stickMat);

  const shirtMat = new THREE.MeshStandardMaterial({
    color: resolvedConfig.shirtColor,
    roughness: 0.72,
    metalness: 0.04,
  });
  ownedMats.push(shirtMat);

  const pantsMat = new THREE.MeshStandardMaterial({
    color: resolvedConfig.pantsColor,
    roughness: 0.78,
    metalness: 0.03,
  });
  ownedMats.push(pantsMat);

  const shoeMat = new THREE.MeshStandardMaterial({
    color: isPeach ? "#4A2C1A" : resolvedConfig.outlineColor,
    roughness: 0.65,
    metalness: 0.06,
  });
  ownedMats.push(shoeMat);

  const baseSkinColor = new THREE.Color(isPeach ? "#FFFFFF" : DEFAULT_IVORY_SKIN);
  const headMaterial = new THREE.MeshStandardMaterial({
    color: baseSkinColor.clone(),
    map: isPeach ? getPeachSkinGradientTexture() : null,
    emissive: new THREE.Color(isPeach ? "#A86238" : "#443E52"),
    emissiveIntensity: isPeach ? 0.26 : 0.16,
    roughness: isPeach ? 0.72 : 0.78,
    metalness: 0.01,
  });
  ownedMats.push(headMaterial);

  const earMat = new THREE.MeshStandardMaterial({
    color: "#F2A86C",
    roughness: 0.74,
    metalness: 0.01,
  });
  ownedMats.push(earMat);

  const mittenMat = new THREE.MeshStandardMaterial({
    color: isPeach ? "#FDBD7F" : resolvedConfig.outlineColor,
    roughness: 0.74,
    metalness: 0.01,
  });
  ownedMats.push(mittenMat);

  // Root hierarchy anchored cleanly at ground y = 0
  const root = new THREE.Group();
  root.name = `vidgen-char-${resolvedConfig.id}`;
  tagCharacterLayers(root);

  const squashGroup = new THREE.Group();
  tagCharacterLayers(squashGroup);
  root.add(squashGroup);

  const legLength = headDiameter * (isPeach ? 1.12 : 1.26);
  const torsoHeight = headDiameter * (isPeach ? 1.02 : 1.08);
  const torsoRadius = headR * (isPeach ? 0.78 : 0.68);
  const hipY = legLength;

  const hipGroup = new THREE.Group();
  hipGroup.position.set(0, hipY, 0);
  tagCharacterLayers(hipGroup);
  squashGroup.add(hipGroup);

  // Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, torsoHeight * 0.5, 0);
  tagCharacterLayers(torsoGroup);
  hipGroup.add(torsoGroup);

  const torsoGeo = createTorsoGeometry(
    resolvedConfig.torsoShape,
    torsoRadius,
    torsoHeight
  );
  addOutlinedMesh(
    torsoGroup,
    torsoGeo,
    shirtMat,
    outlineMat,
    outlineOffset,
    ownedGeos
  );

  // Pelvis / pants accent band for peach-tube characters
  if (isPeach) {
    addOutlinedMesh(
      torsoGroup,
      new THREE.CylinderGeometry(
        torsoRadius * 0.98,
        torsoRadius * 0.94,
        torsoHeight * 0.28,
        20
      ),
      pantsMat,
      outlineMat,
      outlineOffset * 0.85,
      ownedGeos,
      { position: [0, -torsoHeight * 0.34, 0] }
    );
  }

  // Head pivot sitting directly above torso
  const headPivot = new THREE.Group();
  headPivot.position.set(0, torsoHeight + headR * 0.86, 0);
  tagCharacterLayers(headPivot);
  hipGroup.add(headPivot);

  // Slightly oblate 3D sphere head (h/w = 0.93)
  const headGeo = new THREE.SphereGeometry(headR, 28, 22);
  const headMesh = addOutlinedMesh(
    headPivot,
    headGeo,
    headMaterial,
    outlineMat,
    outlineOffset,
    ownedGeos,
    { scale: [1.0, 0.93, 0.95] }
  );

  // Drawn/3D side ears for peach-tube tier
  if (isPeach) {
    for (const side of [-1, 1]) {
      addOutlinedMesh(
        headPivot,
        new THREE.SphereGeometry(headR * 0.21, 14, 12),
        earMat,
        outlineMat,
        outlineOffset * 0.72,
        ownedGeos,
        {
          position: [side * headR * 0.96, -headR * 0.04, -headR * 0.04],
          scale: [0.55, 1.05, 0.8],
        }
      );
    }
  }

  // Curved front face decal mesh sitting snugly on +Z of the oblate head sphere
  const initialFaceTex = renderFaceDecalTexture("neutral", {
    ...resolvedConfig.faceOptions,
    skinStyle: resolvedConfig.style,
  });
  const faceDecalMaterial = new THREE.MeshStandardMaterial({
    map: initialFaceTex,
    transparent: true,
    alphaTest: 0.02,
    roughness: 0.86,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  ownedMats.push(faceDecalMaterial);

  const phiLen = Math.PI * 0.64;
  const phiStart = Math.PI * 0.5 - phiLen * 0.5;
  const thetaStart = Math.PI * 0.22;
  const thetaLen = Math.PI * 0.58;
  const decalGeo = new THREE.SphereGeometry(
    headR * 1.014,
    24,
    18,
    phiStart,
    phiLen,
    thetaStart,
    thetaLen
  );
  ownedGeos.push(decalGeo);
  const decalMesh = new THREE.Mesh(decalGeo, faceDecalMaterial);
  decalMesh.scale.set(1.0, 0.93, 0.95);
  decalMesh.castShadow = false;
  decalMesh.receiveShadow = true;
  tagCharacterLayers(decalMesh);
  headPivot.add(decalMesh);

  // 3D Hat mount (casts real directional forehead shadows onto head & decal)
  const hatMount = new THREE.Group();
  tagCharacterLayers(hatMount);
  headPivot.add(hatMount);
  buildHat(
    hatMount,
    resolvedConfig.hat,
    resolvedConfig.hatColor,
    headR,
    outlineMat,
    outlineOffset,
    ownedGeos,
    ownedMats
  );

  // Articulated 2-segment arms
  const shoulderY = torsoHeight * 0.78;
  const shoulderX = torsoRadius * (isPeach ? 1.05 : 0.94);
  const upperArmLen = headDiameter * 0.44;
  const forearmLen = headDiameter * 0.42;
  const armR = headR * (isPeach ? 0.17 : 0.06);
  const armMat = isPeach ? shirtMat : stickMat;
  const limbOutlineOffset = isPeach ? outlineOffset * 0.78 : 0;

  const buildArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * shoulderX, shoulderY, 0);
    shoulderPivot.rotation.z = side * 0.18;
    tagCharacterLayers(shoulderPivot);
    hipGroup.add(shoulderPivot);

    addOutlinedMesh(
      shoulderPivot,
      new THREE.CapsuleGeometry(armR, Math.max(0.02, upperArmLen - armR * 2), 6, 12),
      armMat,
      outlineMat,
      limbOutlineOffset,
      ownedGeos,
      {
        position: [0, -upperArmLen * 0.5, 0],
        withOutline: isPeach,
      }
    );

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -upperArmLen, 0);
    tagCharacterLayers(elbowPivot);
    shoulderPivot.add(elbowPivot);

    addOutlinedMesh(
      elbowPivot,
      new THREE.CapsuleGeometry(armR * 0.95, Math.max(0.02, forearmLen - armR * 2), 6, 12),
      armMat,
      outlineMat,
      limbOutlineOffset,
      ownedGeos,
      {
        position: [0, -forearmLen * 0.5, 0],
        withOutline: isPeach,
      }
    );

    const handMount = new THREE.Group();
    handMount.position.set(0, -forearmLen, 0);
    tagCharacterLayers(handMount);
    elbowPivot.add(handMount);

    const handR = headR * (isPeach ? 0.21 : 0.11);
    addOutlinedMesh(
      handMount,
      new THREE.SphereGeometry(handR, 12, 10),
      mittenMat,
      outlineMat,
      isPeach ? outlineOffset * 0.7 : 0,
      ownedGeos,
      { withOutline: isPeach }
    );

    return { shoulderPivot, elbowPivot, handMount };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Articulated 2-segment legs + shoes
  const thighLen = legLength * 0.48;
  const shinLen = legLength * 0.44;
  const footHeight = legLength * 0.08;
  const legR = headR * (isPeach ? 0.19 : 0.065);
  const legMat = isPeach ? pantsMat : stickMat;
  const hipOffsetX = torsoRadius * (isPeach ? 0.42 : 0.36);

  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * hipOffsetX, 0, 0);
    tagCharacterLayers(hipPivot);
    hipGroup.add(hipPivot);

    addOutlinedMesh(
      hipPivot,
      new THREE.CapsuleGeometry(legR, Math.max(0.02, thighLen - legR * 2), 6, 12),
      legMat,
      outlineMat,
      limbOutlineOffset,
      ownedGeos,
      {
        position: [0, -thighLen * 0.5, 0],
        withOutline: isPeach,
      }
    );

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -thighLen, 0);
    tagCharacterLayers(kneePivot);
    hipPivot.add(kneePivot);

    addOutlinedMesh(
      kneePivot,
      new THREE.CapsuleGeometry(legR * 0.92, Math.max(0.02, shinLen - legR * 2), 6, 12),
      legMat,
      outlineMat,
      limbOutlineOffset,
      ownedGeos,
      {
        position: [0, -shinLen * 0.5, 0],
        withOutline: isPeach,
      }
    );

    // Grounded shoe / oval foot stub resting cleanly at y = 0
    const shoeW = headR * (isPeach ? 0.36 : 0.24);
    const shoeH = Math.max(footHeight, headR * (isPeach ? 0.22 : 0.14));
    const shoeL = headR * (isPeach ? 0.62 : 0.44);
    addOutlinedMesh(
      kneePivot,
      new THREE.SphereGeometry(0.5, 14, 10),
      shoeMat,
      outlineMat,
      isPeach ? outlineOffset * 0.72 : 0,
      ownedGeos,
      {
        position: [0, -shinLen - shoeH * 0.22, shoeL * 0.22],
        scale: [shoeW, shoeH, shoeL],
        withOutline: isPeach,
      }
    );

    return { hipPivot, kneePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const dispose = () => {
    for (const geo of ownedGeos) {
      geo.dispose();
    }
    for (const mat of ownedMats) {
      mat.dispose();
    }
  };

  return {
    id: resolvedConfig.id,
    config: resolvedConfig,
    root,
    squashGroup,
    hipGroup,
    torsoGroup,
    headPivot,
    hatMount,
    armLPivot: leftArm.shoulderPivot,
    armRPivot: rightArm.shoulderPivot,
    forearmLPivot: leftArm.elbowPivot,
    forearmRPivot: rightArm.elbowPivot,
    legLPivot: leftLeg.hipPivot,
    legRPivot: rightLeg.hipPivot,
    shinLPivot: leftLeg.kneePivot,
    shinRPivot: rightLeg.kneePivot,
    handLMount: leftArm.handMount,
    handRMount: rightArm.handMount,
    headMesh,
    headMaterial,
    faceDecalMaterial,
    headRadius: headR,
    baseSkinColor,
    dispose,
  };
}

/**
 * Deterministically poses a 3D character rig for the current frame.
 * Safe to invoke on every Remotion frame with zero allocations.
 */
export function poseCharacter(
  rig: CharacterRigHandle,
  pose: CharacterPose
): void {
  const [px, py, pz] = pose.position;
  rig.root.position.set(px, py, pz);
  rig.root.rotation.set(0, pose.bodyYaw ?? 0, 0);

  // Volume-preserving squash & stretch + walk vertical bob
  const walkPhase = pose.walkPhase ?? 0;
  const walkBob =
    walkPhase !== 0 ? Math.abs(Math.sin(walkPhase)) * rig.headRadius * 0.22 : 0;
  const squashY = Math.max(0.55, Math.min(1.6, pose.squashY ?? 1));
  const squashXZ = 1 / Math.sqrt(squashY);

  rig.squashGroup.position.set(0, walkBob, 0);
  rig.squashGroup.scale.set(squashXZ, squashY, squashXZ);
  rig.squashGroup.rotation.set(0, 0, pose.leanZ ?? 0);

  // Head orientation
  rig.headPivot.rotation.set(pose.headPitch ?? 0, pose.headYaw ?? 0, 0);

  // Limb angles: explicit pose overrides or natural walk-cycle pendulum
  const defaultLegSwing = walkPhase !== 0 ? Math.sin(walkPhase) * 0.62 : 0;
  const defaultArmSwing = walkPhase !== 0 ? Math.sin(walkPhase) * 0.52 : 0;

  const legL = pose.legLAngle ?? defaultLegSwing;
  const legR = pose.legRAngle ?? -defaultLegSwing;
  const armL = pose.armLAngle ?? -defaultArmSwing;
  const armR = pose.armRAngle ?? defaultArmSwing;

  rig.legLPivot.rotation.set(legL, 0, 0);
  rig.legRPivot.rotation.set(legR, 0, 0);

  // Subtle reactive knee bend during forward stride
  rig.shinLPivot.rotation.set(Math.max(0, -legL) * 0.55, 0, 0);
  rig.shinRPivot.rotation.set(Math.max(0, -legR) * 0.55, 0, 0);

  // Arm pitch + slight natural elbow flexion
  rig.armLPivot.rotation.set(armL, 0, -0.18);
  rig.armRPivot.rotation.set(armR, 0, 0.18);
  rig.forearmLPivot.rotation.set(-0.2 - Math.abs(armL) * 0.22, 0, 0);
  rig.forearmRPivot.rotation.set(-0.2 - Math.abs(armR) * 0.22, 0, 0);

  // Anger crimson skin flush blend on 3D head material
  const rawFlush =
    typeof pose.angerFlush === "boolean"
      ? pose.angerFlush
        ? 1
        : 0
      : pose.angerFlush;
  const angerFlush = Math.max(
    0,
    Math.min(1, rawFlush ?? rig.config.faceOptions.angerFlush ?? 0)
  );
  rig.headMaterial.color
    .copy(rig.baseSkinColor)
    .lerp(FLUSH_TARGET_COLOR, angerFlush * 0.35);

  // Cached Canvas2D face decal swap
  const expression: ExpressionId = pose.expression ?? "neutral";
  const rawBlink =
    typeof pose.blink === "boolean" ? (pose.blink ? 1 : 0) : pose.blink;
  const nextTex = renderFaceDecalTexture(expression, {
    ...rig.config.faceOptions,
    skinStyle: rig.config.style,
    angerFlush,
    blinkAmount: rawBlink ?? rig.config.faceOptions.blinkAmount ?? 0,
    sweatDrop: pose.sweatDrop ?? rig.config.faceOptions.sweatDrop ?? false,
    sootSmudge: pose.sootSmudge ?? rig.config.faceOptions.sootSmudge ?? false,
  });

  if (rig.faceDecalMaterial.map !== nextTex) {
    rig.faceDecalMaterial.map = nextTex;
    rig.faceDecalMaterial.needsUpdate = true;
  }
}

export function disposeCharacterRig(rig: CharacterRigHandle): void {
  rig.dispose();
}

/**
 * Computes a frame index shifted forward by 0-3 frames so facial expressions and
 * gesture anticipations land slightly ahead of spoken words.
 */
export function frameWithActingLead(
  wordStartFrame: number,
  leadFrames = 2
): number {
  const clampedLead = Math.max(0, Math.min(3, Math.round(leadFrames)));
  return Math.max(0, wordStartFrame - clampedLead);
}

/**
 * Deterministic squash-and-stretch factor + vertical jump offset for a leap over
 * normalized progress u in [0, 1].
 */
export function computeLeapCurve(
  u: number,
  peakHeight: number
): { yOffset: number; squashY: number } {
  const t = Math.max(0, Math.min(1, u));
  if (t < 0.16) {
    // Anticipation crouch
    const k = Math.sin((t / 0.16) * Math.PI);
    return { yOffset: 0, squashY: 1 - 0.18 * k };
  }
  if (t < 0.84) {
    // Parabolic airborne stretch
    const a = (t - 0.16) / 0.68;
    const yOffset = 4 * a * (1 - a) * peakHeight;
    const stretch = 1 + 0.16 * (1 - Math.abs(2 * a - 1));
    return { yOffset, squashY: stretch };
  }
  // Landing impact squash settling back to 1
  const l = (t - 0.84) / 0.16;
  const k = Math.sin(l * Math.PI);
  return { yOffset: 0, squashY: 1 - 0.2 * k };
}

/**
 * React Three Fiber wrapper that renders a 3D outlined character rig and updates
 * its pose deterministically on every Remotion frame with automatic GPU cleanup.
 */
export const CharacterActor: React.FC<{
  config: CharacterConfig;
  pose: CharacterPose;
  children?: React.ReactNode;
}> = ({ config, pose, children }) => {
  const configKey = useMemo(
    () =>
      JSON.stringify({
        id: config.id,
        style: config.style,
        height: config.height,
        torsoShape: config.torsoShape,
        shirtColor: config.shirtColor,
        pantsColor: config.pantsColor,
        outlineColor: config.outlineColor,
        outlineThickness: config.outlineThickness,
        hat: config.hat,
        hatColor: config.hatColor,
        faceOptions: config.faceOptions,
      }),
    [
      config.id,
      config.style,
      config.height,
      config.torsoShape,
      config.shirtColor,
      config.pantsColor,
      config.outlineColor,
      config.outlineThickness,
      config.hat,
      config.hatColor,
      config.faceOptions,
    ]
  );

  const rig = useMemo(() => createCharacterRig(config), [configKey]);

  // Apply pose synchronously so single-frame Remotion still renders are immediately accurate
  poseCharacter(rig, pose);

  useLayoutEffect(() => {
    poseCharacter(rig, pose);
  }, [rig, pose]);

  useEffect(() => {
    return () => {
      disposeCharacterRig(rig);
    };
  }, [rig]);

  return React.createElement(
    "primitive" as unknown as React.ElementType,
    { object: rig.root },
    children
  );
};
