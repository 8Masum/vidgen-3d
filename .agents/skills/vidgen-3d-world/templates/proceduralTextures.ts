import * as THREE from "three";

export interface PbrTextureSet {
  /** Base color albedo texture (SRGBColorSpace). */
  map: THREE.CanvasTexture;
  /** Greyscale height/relief map for MeshStandardMaterial.bumpMap (NoColorSpace). */
  bumpMap: THREE.CanvasTexture;
  /** Greyscale roughness map for MeshStandardMaterial.roughnessMap (NoColorSpace). */
  roughnessMap: THREE.CanvasTexture;
  /** Disposes all three GPU textures cleanly. */
  dispose: () => void;
}

export interface PbrTextureOptions {
  /** Deterministic PRNG seed (default `1337`). */
  seed?: number;
  /** Square canvas resolution in px (default `512`). */
  size?: number;
  /** UV tiling repeat `[u, v]` (default `[1, 1]`). */
  repeat?: [number, number];
}

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG & Tileable Value Noise (100% Frame-Reproducible)
// ---------------------------------------------------------------------------

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function tileableValueNoise(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smoothstep(x - x0);
  const fy = smoothstep(y - y0);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const v00 = hash2D(ix0, iy0, seed);
  const v10 = hash2D(ix1, iy0, seed);
  const v01 = hash2D(ix0, iy1, seed);
  const v11 = hash2D(ix1, iy1, seed);

  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fy;
}

function tileableFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let value = 0;
  let amplitude = 0.5;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value +=
      amplitude *
      tileableValueNoise(u * period, v * period, period, period, seed + i * 97);
    norm += amplitude;
    amplitude *= 0.5;
    period *= 2;
  }
  return value / norm;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function createCanvas2d(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D canvas context for procedural texture.");
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat: [number, number] = [1, 1],
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makePbrSet(
  mapCanvas: HTMLCanvasElement,
  bumpCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  repeat: [number, number]
): PbrTextureSet {
  const map = finalizeTexture(mapCanvas, true, repeat, true);
  const bumpMap = finalizeTexture(bumpCanvas, false, repeat, true);
  const roughnessMap = finalizeTexture(roughCanvas, false, repeat, true);
  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Weathered Wood Plank PBR (Stations, Crates, Docks, Cottages)
// ---------------------------------------------------------------------------

export interface WoodPlankOptions extends PbrTextureOptions {
  baseColor?: string;
  grainColor?: string;
  seamColor?: string;
  plankCount?: number;
  baseRoughness?: number;
}

export function createWoodPlankPbr(options: WoodPlankOptions = {}): PbrTextureSet {
  const {
    seed = 101,
    size = 512,
    repeat = [1, 1],
    baseColor = "#C49D74",
    grainColor = "#7B5634",
    seamColor = "#3B2614",
    plankCount = 6,
    baseRoughness = 0.78,
  } = options;

  const rng = createSeededRng(seed);
  const [br, bg, bb] = hexToRgb(baseColor);
  const [gr, gg, gb] = hexToRgb(grainColor);
  const [sr, sg, sb] = hexToRgb(seamColor);

  const mapC = createCanvas2d(size, size);
  const bumpC = createCanvas2d(size, size);
  const roughC = createCanvas2d(size, size);

  const mapImg = mapC.ctx.createImageData(size, size);
  const bumpImg = bumpC.ctx.createImageData(size, size);
  const roughImg = roughC.ctx.createImageData(size, size);

  const plankHeight = size / plankCount;
  const plankOffsets: number[] = [];
  const plankTints: number[] = [];
  const plankJoints: number[] = [];

  for (let p = 0; p < plankCount; p++) {
    plankOffsets.push(rng() * 100);
    plankTints.push(0.88 + rng() * 0.24);
    plankJoints.push(Math.floor((0.18 + rng() * 0.64) * size));
  }

  for (let y = 0; y < size; y++) {
    const plankIdx = Math.min(plankCount - 1, Math.floor(y / plankHeight));
    const localY = (y - plankIdx * plankHeight) / plankHeight;
    const seamDistY = Math.min(localY, 1 - localY) * plankHeight;
    const tint = plankTints[plankIdx];
    const offset = plankOffsets[plankIdx];
    const jointX = plankJoints[plankIdx];

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const idx = (y * size + x) * 4;

      const jointDist = Math.min(Math.abs(x - jointX), size - Math.abs(x - jointX));
      const isHorizontalSeam = seamDistY < 2.2;
      const isVerticalSeam = jointDist < 1.8;
      const seamFactor =
        isHorizontalSeam || isVerticalSeam
          ? 1.0
          : seamDistY < 5.0
            ? (5.0 - seamDistY) / 3.0 * 0.45
            : 0.0;

      const warp = tileableFbm(u * 1.0, (v + offset * 0.01) * 3.0, 4, 3, seed + plankIdx * 17);
      const fiberWave = Math.sin((localY * 18 + warp * 5.2 + offset) * Math.PI);
      const fineGrain = tileableFbm(u * 2.0, v * 12.0, 8, 3, seed + 503);
      const grainMask = Math.max(0, Math.min(1, 0.5 + fiberWave * 0.28 + (fineGrain - 0.5) * 0.65));

      let r = (br * (1 - grainMask * 0.45) + gr * (grainMask * 0.45)) * tint;
      let g = (bg * (1 - grainMask * 0.45) + gg * (grainMask * 0.45)) * tint;
      let b = (bb * (1 - grainMask * 0.45) + gb * (grainMask * 0.45)) * tint;

      r = r * (1 - seamFactor) + sr * seamFactor;
      g = g * (1 - seamFactor) + sg * seamFactor;
      b = b * (1 - seamFactor) + sb * seamFactor;

      const heightVal = clampByte((0.68 - grainMask * 0.22 - seamFactor * 0.58) * 255);
      const roughVal = clampByte(
        (baseRoughness + (grainMask - 0.5) * 0.14 + seamFactor * 0.18) * 255
      );

      mapImg.data[idx] = clampByte(r);
      mapImg.data[idx + 1] = clampByte(g);
      mapImg.data[idx + 2] = clampByte(b);
      mapImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  mapC.ctx.putImageData(mapImg, 0, 0);
  bumpC.ctx.putImageData(bumpImg, 0, 0);
  roughC.ctx.putImageData(roughImg, 0, 0);

  // Subtle painted rivet/nail heads near plank joints.
  for (let p = 0; p < plankCount; p++) {
    const cy1 = p * plankHeight + plankHeight * 0.26;
    const cy2 = p * plankHeight + plankHeight * 0.74;
    const jx = plankJoints[p];
    for (const dx of [-8, 8]) {
      const nx = (jx + dx + size) % size;
      for (const cy of [cy1, cy2]) {
        mapC.ctx.fillStyle = seamColor;
        mapC.ctx.beginPath();
        mapC.ctx.arc(nx, cy, 2.2, 0, Math.PI * 2);
        mapC.ctx.fill();

        bumpC.ctx.fillStyle = "#2A2A2A";
        bumpC.ctx.beginPath();
        bumpC.ctx.arc(nx, cy, 2.4, 0, Math.PI * 2);
        bumpC.ctx.fill();
      }
    }
  }

  return makePbrSet(mapC.canvas, bumpC.canvas, roughC.canvas, repeat);
}

// ---------------------------------------------------------------------------
// 2. Cracked Limestone Cliff PBR (Mediterranean Quarry / Canyon Terraces)
// ---------------------------------------------------------------------------

export interface LimestoneCliffOptions extends PbrTextureOptions {
  litColor?: string;
  midColor?: string;
  crackColor?: string;
  strataBands?: number;
}

export function createLimestoneCliffPbr(
  options: LimestoneCliffOptions = {}
): PbrTextureSet {
  const {
    seed = 202,
    size = 512,
    repeat = [1, 1],
    litColor = "#FFECC7",
    midColor = "#DEC191",
    crackColor = "#524422",
    strataBands = 7,
  } = options;

  const [lr, lg, lb] = hexToRgb(litColor);
  const [mr, mg, mb] = hexToRgb(midColor);
  const [cr, cg, cb] = hexToRgb(crackColor);

  const mapC = createCanvas2d(size, size);
  const bumpC = createCanvas2d(size, size);
  const roughC = createCanvas2d(size, size);

  const mapImg = mapC.ctx.createImageData(size, size);
  const bumpImg = bumpC.ctx.createImageData(size, size);
  const roughImg = roughC.ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macro = tileableFbm(u, v, 4, 4, seed);
      const micro = tileableFbm(u, v, 16, 3, seed + 313);

      // Sedimentary horizontal strata warped organically.
      const strataPhase = (v * strataBands + macro * 1.45) * Math.PI * 2;
      const strata = 0.5 + 0.5 * Math.sin(strataPhase);

      // Ridge-based fracture network: sharp crevices where warped fBm crosses 0.5.
      const crackFieldA = Math.abs(tileableFbm(u + macro * 0.12, v, 6, 4, seed + 71) - 0.5);
      const crackFieldB = Math.abs(tileableFbm(u, v + macro * 0.12, 8, 3, seed + 149) - 0.5);
      const crackA = crackFieldA < 0.022 ? 1 - crackFieldA / 0.022 : 0;
      const crackB = crackFieldB < 0.016 ? (1 - crackFieldB / 0.016) * 0.75 : 0;
      const crack = Math.min(1, Math.max(crackA, crackB));

      const stoneBlend = Math.max(0, Math.min(1, strata * 0.55 + micro * 0.45));
      let r = mr + (lr - mr) * stoneBlend;
      let g = mg + (lg - mg) * stoneBlend;
      let b = mb + (lb - mb) * stoneBlend;

      r = r * (1 - crack * 0.85) + cr * (crack * 0.85);
      g = g * (1 - crack * 0.85) + cg * (crack * 0.85);
      b = b * (1 - crack * 0.85) + cb * (crack * 0.85);

      const heightVal = clampByte(
        (0.55 + strata * 0.22 + (micro - 0.5) * 0.26 - crack * 0.65) * 255
      );
      const roughVal = clampByte((0.82 + (1 - stoneBlend) * 0.08 + crack * 0.1) * 255);

      mapImg.data[idx] = clampByte(r);
      mapImg.data[idx + 1] = clampByte(g);
      mapImg.data[idx + 2] = clampByte(b);
      mapImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  mapC.ctx.putImageData(mapImg, 0, 0);
  bumpC.ctx.putImageData(bumpImg, 0, 0);
  roughC.ctx.putImageData(roughImg, 0, 0);

  return makePbrSet(mapC.canvas, bumpC.canvas, roughC.canvas, repeat);
}

// ---------------------------------------------------------------------------
// 3. Sculpted Cobblestone / Beveled Castle Masonry PBR
// ---------------------------------------------------------------------------

export interface CobblestoneOptions extends PbrTextureOptions {
  stoneColor?: string;
  mortarColor?: string;
  rows?: number;
  cols?: number;
}

export function createCobblestonePbr(options: CobblestoneOptions = {}): PbrTextureSet {
  const {
    seed = 303,
    size = 512,
    repeat = [1, 1],
    stoneColor = "#9C9DA9",
    mortarColor = "#424658",
    rows = 8,
    cols = 6,
  } = options;

  const [sr, sg, sb] = hexToRgb(stoneColor);
  const [mr, mg, mb] = hexToRgb(mortarColor);

  const mapC = createCanvas2d(size, size);
  const bumpC = createCanvas2d(size, size);
  const roughC = createCanvas2d(size, size);

  const mapImg = mapC.ctx.createImageData(size, size);
  const bumpImg = bumpC.ctx.createImageData(size, size);
  const roughImg = roughC.ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const localV = rowF - row;
    const rowShift = (row % 2) * 0.5;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const jitter = (tileableFbm(u, v, 8, 2, seed + 19) - 0.5) * 0.08;
      const colF = (u * cols + rowShift + jitter + cols) % cols;
      const col = Math.floor(colF);
      const localU = colF - col;

      const cellSeed = hash2D(col, row, seed);
      const cellWarm = (hash2D(col + 31, row + 17, seed) - 0.5) * 18;

      // Rounded dome cobble distance profile from cell center.
      const dx = Math.abs(localU - 0.5) * 2;
      const dy = Math.abs(localV - 0.5) * 2;
      const roundedBox = Math.pow(Math.pow(dx, 4) + Math.pow(dy, 4), 0.25);

      const mortarEdge = 0.84;
      const bevelWidth = 0.14;
      let dome = 0;
      if (roundedBox < mortarEdge) {
        const bevelT = Math.min(1, (mortarEdge - roundedBox) / bevelWidth);
        dome = smoothstep(bevelT) * (0.72 + 0.28 * (1 - roundedBox * 0.6));
      }

      const surfaceNoise = tileableFbm(u, v, 16, 3, seed + 419);
      const stoneMask = dome > 0.05 ? Math.min(1, dome * 2.2) : 0;
      const valueMod = 0.86 + cellSeed * 0.26 + (surfaceNoise - 0.5) * 0.12;

      const cr = sr * valueMod + cellWarm;
      const cg = sg * valueMod + cellWarm * 0.6;
      const cb = sb * valueMod - cellWarm * 0.4;

      const r = mr * (1 - stoneMask) + cr * stoneMask;
      const g = mg * (1 - stoneMask) + cg * stoneMask;
      const b = mb * (1 - stoneMask) + cb * stoneMask;

      const heightVal = clampByte((0.12 + dome * 0.82 + (surfaceNoise - 0.5) * 0.08) * 255);
      const roughVal = clampByte(
        (0.92 * (1 - stoneMask) + (0.62 + (surfaceNoise - 0.5) * 0.14) * stoneMask) * 255
      );

      mapImg.data[idx] = clampByte(r);
      mapImg.data[idx + 1] = clampByte(g);
      mapImg.data[idx + 2] = clampByte(b);
      mapImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  mapC.ctx.putImageData(mapImg, 0, 0);
  bumpC.ctx.putImageData(bumpImg, 0, 0);
  roughC.ctx.putImageData(roughImg, 0, 0);

  return makePbrSet(mapC.canvas, bumpC.canvas, roughC.canvas, repeat);
}

// ---------------------------------------------------------------------------
// 4. Mowed Meadow Grass Stripes PBR (Rolling Countryside & Fields)
// ---------------------------------------------------------------------------

export interface MowedGrassOptions extends PbrTextureOptions {
  lightGrassColor?: string;
  darkGrassColor?: string;
  stripeCount?: number;
}

export function createMowedGrassPbr(options: MowedGrassOptions = {}): PbrTextureSet {
  const {
    seed = 404,
    size = 512,
    repeat = [2, 2],
    lightGrassColor = "#64A53D",
    darkGrassColor = "#3B7A24",
    stripeCount = 6,
  } = options;

  const [lr, lg, lb] = hexToRgb(lightGrassColor);
  const [dr, dg, db] = hexToRgb(darkGrassColor);

  const mapC = createCanvas2d(size, size);
  const bumpC = createCanvas2d(size, size);
  const roughC = createCanvas2d(size, size);

  const mapImg = mapC.ctx.createImageData(size, size);
  const bumpImg = bumpC.ctx.createImageData(size, size);
  const roughImg = roughC.ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Soft mowed lawn/hill stripe band.
      const stripeWave = Math.sin(u * stripeCount * Math.PI * 2);
      const stripeT = smoothstep(Math.max(0, Math.min(1, stripeWave * 1.4 + 0.5)));

      const patchNoise = tileableFbm(u, v, 6, 3, seed);
      const bladeNoise = tileableFbm(u * 2, v * 0.5, 32, 3, seed + 221);

      const blend = Math.max(0, Math.min(1, stripeT * 0.65 + patchNoise * 0.25 + bladeNoise * 0.1));
      const r = dr + (lr - dr) * blend + (bladeNoise - 0.5) * 18;
      const g = dg + (lg - dg) * blend + (bladeNoise - 0.5) * 24;
      const b = db + (lb - db) * blend + (bladeNoise - 0.5) * 10;

      const heightVal = clampByte((0.42 + bladeNoise * 0.45 + patchNoise * 0.13) * 255);
      const roughVal = clampByte((0.84 + (1 - blend) * 0.08 + (bladeNoise - 0.5) * 0.08) * 255);

      mapImg.data[idx] = clampByte(r);
      mapImg.data[idx + 1] = clampByte(g);
      mapImg.data[idx + 2] = clampByte(b);
      mapImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  mapC.ctx.putImageData(mapImg, 0, 0);
  bumpC.ctx.putImageData(bumpImg, 0, 0);
  roughC.ctx.putImageData(roughImg, 0, 0);

  return makePbrSet(mapC.canvas, bumpC.canvas, roughC.canvas, repeat);
}

// ---------------------------------------------------------------------------
// 5. Glossy Checkered Interior Tile PBR (Everyday Analogy Kitchen/Floor)
// ---------------------------------------------------------------------------

export interface CheckeredTileOptions extends PbrTextureOptions {
  colorA?: string;
  colorB?: string;
  groutColor?: string;
  tilesPerSide?: number;
  tileRoughness?: number;
}

export function createCheckeredTilePbr(
  options: CheckeredTileOptions = {}
): PbrTextureSet {
  const {
    seed = 505,
    size = 512,
    repeat = [2, 2],
    colorA = "#689C98",
    colorB = "#E1D0B6",
    groutColor = "#9AA19C",
    tilesPerSide = 4,
    tileRoughness = 0.16,
  } = options;

  const [ar, ag, ab] = hexToRgb(colorA);
  const [br, bg, bb] = hexToRgb(colorB);
  const [gr, gg, gb] = hexToRgb(groutColor);

  const mapC = createCanvas2d(size, size);
  const bumpC = createCanvas2d(size, size);
  const roughC = createCanvas2d(size, size);

  const mapImg = mapC.ctx.createImageData(size, size);
  const bumpImg = bumpC.ctx.createImageData(size, size);
  const roughImg = roughC.ctx.createImageData(size, size);

  const tilePx = size / tilesPerSide;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const ty = Math.floor(y / tilePx);
    const ly = y - ty * tilePx;
    const distY = Math.min(ly, tilePx - ly);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const tx = Math.floor(x / tilePx);
      const lx = x - tx * tilePx;
      const distX = Math.min(lx, tilePx - lx);

      const minEdge = Math.min(distX, distY);
      const isGrout = minEdge < 2.5;
      const bevelT = isGrout ? 0 : Math.min(1, (minEdge - 2.5) / 3.5);

      const isA = (tx + ty) % 2 === 0;
      const subtleSpeck = (tileableFbm(u, v, 12, 2, seed) - 0.5) * 8;
      const tileTint = 0.97 + hash2D(tx, ty, seed) * 0.06;

      let r = (isA ? ar : br) * tileTint + subtleSpeck;
      let g = (isA ? ag : bg) * tileTint + subtleSpeck;
      let b = (isA ? ab : bb) * tileTint + subtleSpeck;

      if (isGrout) {
        r = gr;
        g = gg;
        b = gb;
      }

      const heightVal = clampByte((isGrout ? 0.25 : 0.72 + bevelT * 0.25) * 255);
      const roughVal = clampByte(
        (isGrout ? 0.88 : tileRoughness + (1 - bevelT) * 0.14 + Math.abs(subtleSpeck) * 0.008) * 255
      );

      mapImg.data[idx] = clampByte(r);
      mapImg.data[idx + 1] = clampByte(g);
      mapImg.data[idx + 2] = clampByte(b);
      mapImg.data[idx + 3] = 255;

      bumpImg.data[idx] = heightVal;
      bumpImg.data[idx + 1] = heightVal;
      bumpImg.data[idx + 2] = heightVal;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  mapC.ctx.putImageData(mapImg, 0, 0);
  bumpC.ctx.putImageData(bumpImg, 0, 0);
  roughC.ctx.putImageData(roughImg, 0, 0);

  return makePbrSet(mapC.canvas, bumpC.canvas, roughC.canvas, repeat);
}

// ---------------------------------------------------------------------------
// 6. Crisp Diegetic 3D Wooden Sign Texture (Unlit / Semi-Unlit Readable Props)
// ---------------------------------------------------------------------------

export interface DiegeticSignOptions {
  title: string;
  subtitle?: string;
  woodColor?: string;
  inkColor?: string;
  borderColor?: string;
  width?: number;
  height?: number;
  seed?: number;
  planks?: number;
}

export function createDiegeticSignTexture(
  options: DiegeticSignOptions
): THREE.CanvasTexture {
  const {
    title,
    subtitle,
    woodColor = "#C1BEAF",
    inkColor = "#6D2726",
    borderColor = "#4B3B2B",
    width = 1024,
    height = 512,
    seed = 606,
    planks = 4,
  } = options;

  const rng = createSeededRng(seed);
  const { canvas, ctx } = createCanvas2d(width, height);

  ctx.fillStyle = woodColor;
  ctx.fillRect(0, 0, width, height);

  // Subtle deterministic weathered plank bands & grain strokes.
  const plankH = height / planks;
  for (let p = 0; p < planks; p++) {
    const shade = Math.round((rng() - 0.5) * 14);
    ctx.fillStyle = shade >= 0 ? `rgba(255,250,240,${shade * 0.008})` : `rgba(40,28,18,${-shade * 0.008})`;
    ctx.fillRect(0, p * plankH, width, plankH);

    for (let g = 0; g < 14; g++) {
      const gy = p * plankH + rng() * plankH;
      ctx.strokeStyle = `rgba(75,55,35,${0.04 + rng() * 0.06})`;
      ctx.lineWidth = 1 + rng() * 2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        width * 0.33,
        gy + (rng() - 0.5) * 8,
        width * 0.66,
        gy + (rng() - 0.5) * 8,
        width,
        gy
      );
      ctx.stroke();
    }

    if (p > 0) {
      ctx.strokeStyle = "rgba(42,30,20,0.45)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, p * plankH);
      ctx.lineTo(width, p * plankH);
      ctx.stroke();
    }
  }

  // Painted inset frame + corner nails.
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  const nails: Array<[number, number]> = [
    [48, 48],
    [width - 48, 48],
    [48, height - 48],
    [width - 48, height - 48],
  ];
  for (const [nx, ny] of nails) {
    ctx.fillStyle = "#2E2520";
    ctx.beginPath();
    ctx.arc(nx, ny, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // High-contrast lettering readable at 9:16 mobile size.
  ctx.fillStyle = inkColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const titleLines = title.split("\n");
  const baseFontSize = subtitle ? Math.round(height * 0.2) : Math.round(height * 0.24);
  ctx.font = `900 ${baseFontSize}px Georgia, "Times New Roman", serif`;

  const lineGap = baseFontSize * 1.12;
  const totalTitleH = titleLines.length * lineGap;
  const centerY = subtitle ? height * 0.42 : height * 0.52;
  const startY = centerY - totalTitleH / 2 + lineGap / 2;

  titleLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startY + idx * lineGap, width - 110);
  });

  if (subtitle) {
    ctx.font = `700 ${Math.round(height * 0.1)}px "Trebuchet MS", Arial, sans-serif`;
    ctx.fillStyle = borderColor;
    ctx.fillText(subtitle, width / 2, height * 0.78, width - 120);
  }

  return finalizeTexture(canvas, true, [1, 1], false);
}

// ---------------------------------------------------------------------------
// 7. Chalk-on-Rock Blueprint Texture (Transparent Overlay Decal on Cliffs)
// ---------------------------------------------------------------------------

export interface ChalkBlueprintOptions {
  label: string;
  dimensionText?: string;
  numberedDots?: number;
  chalkColor?: string;
  width?: number;
  height?: number;
  seed?: number;
}

export function createChalkBlueprintTexture(
  options: ChalkBlueprintOptions
): THREE.CanvasTexture {
  const {
    label,
    dimensionText = "4 x 2",
    numberedDots = 8,
    chalkColor = "#FFFEF6",
    width = 1024,
    height = 512,
    seed = 707,
  } = options;

  const rng = createSeededRng(seed);
  const { canvas, ctx } = createCanvas2d(width, height);

  ctx.clearRect(0, 0, width, height);

  const drawChalkLine = (x1: number, y1: number, x2: number, y2: number, lineW = 7): void => {
    const steps = 16;
    ctx.strokeStyle = chalkColor;
    ctx.lineCap = "round";
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = pass === 0 ? 0.88 : 0.42;
      ctx.lineWidth = pass === 0 ? lineW : lineW * 1.45;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const jx = (rng() - 0.5) * 4.5;
        const jy = (rng() - 0.5) * 4.5;
        const px = x1 + (x2 - x1) * t + jx;
        const py = y1 + (y2 - y1) * t + jy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  // Hand-sketched rectangular blueprint frame + corner dimension ticks.
  const padX = 90;
  const padY = 80;
  drawChalkLine(padX, padY, width - padX, padY, 6);
  drawChalkLine(width - padX, padY, width - padX, height - padY, 6);
  drawChalkLine(width - padX, height - padY, padX, height - padY, 6);
  drawChalkLine(padX, height - padY, padX, padY, 6);

  // Dimension ticks on top edge.
  drawChalkLine(padX, padY - 34, width - padX, padY - 34, 4);
  drawChalkLine(padX, padY - 50, padX, padY - 18, 4);
  drawChalkLine(width - padX, padY - 50, width - padX, padY - 18, 4);

  ctx.fillStyle = chalkColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 42px "Comic Sans MS", "Trebuchet MS", sans-serif`;
  ctx.fillText(dimensionText, width / 2, padY - 42);

  // Main chalk header.
  ctx.font = `900 84px "Trebuchet MS", Arial, sans-serif`;
  ctx.globalAlpha = 0.94;
  ctx.fillText(label, width / 2, height * 0.44, width - 220);

  // Numbered peg/marker guide row.
  if (numberedDots > 0) {
    const startX = padX + 55;
    const spanX = width - 2 * (padX + 55);
    const rowY = height * 0.72;
    ctx.font = `800 32px "Trebuchet MS", Arial, sans-serif`;
    for (let i = 0; i < numberedDots; i++) {
      const cx = numberedDots === 1 ? width / 2 : startX + (spanX * i) / (numberedDots - 1);
      ctx.strokeStyle = chalkColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, rowY, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(String(i + 1), cx, rowY + 2);
    }
  }

  // Dust chalk speckle mask for tactile rock adhesion.
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.25})`;
    ctx.fillRect(rng() * width, rng() * height, 2 + rng() * 4, 2 + rng() * 4);
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;

  return finalizeTexture(canvas, true, [1, 1], false);
}

// ---------------------------------------------------------------------------
// 8. Parchment Decree / Newspaper Texture (Scrolls & Diegetic Print)
// ---------------------------------------------------------------------------

export interface ParchmentTextureOptions {
  heading: string;
  bodyLines: string[];
  accentWord?: string;
  paperColor?: string;
  inkColor?: string;
  accentColor?: string;
  waxSeal?: boolean;
  width?: number;
  height?: number;
  seed?: number;
}

export function createParchmentTexture(
  options: ParchmentTextureOptions
): THREE.CanvasTexture {
  const {
    heading,
    bodyLines,
    accentWord,
    paperColor = "#F2E2BE",
    inkColor = "#2A1F18",
    accentColor = "#9C2424",
    waxSeal = true,
    width = 768,
    height = 1024,
    seed = 808,
  } = options;

  const rng = createSeededRng(seed);
  const { canvas, ctx } = createCanvas2d(width, height);

  // Warm parchment base with soft aged radial vignette.
  ctx.fillStyle = paperColor;
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    width * 0.15,
    width * 0.5,
    height * 0.5,
    width * 0.78
  );
  grad.addColorStop(0, "rgba(255,250,235,0.18)");
  grad.addColorStop(1, "rgba(130,92,48,0.34)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Deterministic paper fiber speckles.
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(92,66,38,${0.03 + rng() * 0.06})`;
    ctx.fillRect(rng() * width, rng() * height, 2 + rng() * 6, 1 + rng() * 3);
  }

  // Ornamental double border.
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, width - 72, height - 72);
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Heading + rule.
  ctx.fillStyle = inkColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 72px Georgia, "Times New Roman", serif`;
  ctx.fillText(heading, width / 2, 140, width - 140);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(110, 198);
  ctx.lineTo(width - 110, 198);
  ctx.stroke();

  // Body lines with optional crimson accent highlight on a key word.
  ctx.font = `700 44px Georgia, "Times New Roman", serif`;
  const startY = 285;
  const stepY = 74;

  bodyLines.forEach((line, idx) => {
    const y = startY + idx * stepY;
    if (accentWord && line.includes(accentWord)) {
      const parts = line.split(accentWord);
      const beforeW = ctx.measureText(parts[0]).width;
      const accentW = ctx.measureText(accentWord).width;
      const afterW = ctx.measureText(parts[1] ?? "").width;
      const totalW = beforeW + accentW + afterW;
      let cursorX = width / 2 - totalW / 2;

      ctx.textAlign = "left";
      ctx.fillStyle = inkColor;
      ctx.fillText(parts[0], cursorX, y);
      cursorX += beforeW;

      ctx.fillStyle = accentColor;
      ctx.fillText(accentWord, cursorX, y);
      cursorX += accentW;

      ctx.fillStyle = inkColor;
      ctx.fillText(parts[1] ?? "", cursorX, y);
      ctx.textAlign = "center";
    } else {
      ctx.fillStyle = inkColor;
      ctx.fillText(line, width / 2, y, width - 140);
    }
  });

  // Crimson wax seal in lower-right corner.
  if (waxSeal) {
    const sx = width - 150;
    const sy = height - 155;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    for (let a = 0; a < 24; a++) {
      const theta = (a / 24) * Math.PI * 2;
      const rad = 52 + (rng() - 0.5) * 9;
      const px = sx + Math.cos(theta) * rad;
      const py = sy + Math.sin(theta) * rad;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#5D1212";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 36, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizeTexture(canvas, true, [1, 1], false);
}
