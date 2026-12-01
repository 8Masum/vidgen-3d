import * as THREE from "three";

export type ExpressionId =
  | "neutral"
  | "smug"
  | "grin"
  | "laughing"
  | "deadpan"
  | "shocked"
  | "panicked-iris"
  | "angry-teeth"
  | "annoyed"
  | "sleepy"
  | "happy-arcs"
  | "skeptical"
  | "determined"
  | "cringing"
  | "holding-nose"
  | "yelling"
  | "sad"
  | "blinking";

export type FaceSkinStyle = "ivory-stick" | "peach-tube";

export interface FaceFeatureOptions {
  skinStyle?: FaceSkinStyle;
  blush?: boolean;
  freckles?: boolean;
  mustache?: boolean;
  goatee?: boolean;
  monocle?: boolean;
  goggles?: boolean;
  glasses?: boolean;
  sweatDrop?: boolean;
  sootSmudge?: boolean;
  /** 0..1 intensity for crimson cheek/forehead anger flush */
  angerFlush?: number;
  /** 0..1 eyelid closure override (1 = fully closed blink) */
  blinkAmount?: number;
}

export const FACE_DECAL_SIZE = 512;

const INK_IVORY = "#1D1214";
const INK_PEACH = "#1A0A0F";
const BLUSH_CORAL = "#FB9A64";
const BLUSH_IVORY = "#F5A6A0";
const IRIS_BLUE = "#3B8CE8";
const SWEAT_CYAN = "#6BD6F9";
const GOLD_RIM = "#E2B447";
const LEATHER_BROWN = "#6E3F1E";

const textureCache = new Map<string, THREE.CanvasTexture>();

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function buildCacheKey(
  expression: ExpressionId,
  options: Required<FaceFeatureOptions>
): string {
  const flushQ = Math.round(options.angerFlush * 20) / 20;
  const blinkQ = Math.round(options.blinkAmount * 20) / 20;
  return [
    expression,
    options.skinStyle,
    options.blush ? 1 : 0,
    options.freckles ? 1 : 0,
    options.mustache ? 1 : 0,
    options.goatee ? 1 : 0,
    options.monocle ? 1 : 0,
    options.goggles ? 1 : 0,
    options.glasses ? 1 : 0,
    options.sweatDrop ? 1 : 0,
    options.sootSmudge ? 1 : 0,
    flushQ.toFixed(2),
    blinkQ.toFixed(2),
  ].join("|");
}

function normalizeOptions(
  options?: FaceFeatureOptions
): Required<FaceFeatureOptions> {
  const skinStyle: FaceSkinStyle = options?.skinStyle ?? "ivory-stick";
  return {
    skinStyle,
    blush: options?.blush ?? skinStyle === "peach-tube",
    freckles: options?.freckles ?? false,
    mustache: options?.mustache ?? false,
    goatee: options?.goatee ?? false,
    monocle: options?.monocle ?? false,
    goggles: options?.goggles ?? false,
    glasses: options?.glasses ?? false,
    sweatDrop: options?.sweatDrop ?? false,
    sootSmudge: options?.sootSmudge ?? false,
    angerFlush: clamp01(options?.angerFlush ?? 0),
    blinkAmount: clamp01(options?.blinkAmount ?? 0),
  };
}

function drawCheekEffects(
  ctx: CanvasRenderingContext2D,
  opts: Required<FaceFeatureOptions>
): void {
  // Subtle crimson anger flush across upper face/cheeks (transparent outside)
  if (opts.angerFlush > 0.01) {
    const grad = ctx.createRadialGradient(256, 215, 24, 256, 235, 215);
    grad.addColorStop(0, `rgba(224, 38, 38, ${(0.52 * opts.angerFlush).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(216, 46, 46, ${(0.28 * opts.angerFlush).toFixed(3)})`);
    grad.addColorStop(1, "rgba(216, 46, 46, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FACE_DECAL_SIZE, FACE_DECAL_SIZE);
  }

  // Soft coral / rosy cheek blush ovals
  if (opts.blush) {
    const blushColor =
      opts.skinStyle === "peach-tube" ? BLUSH_CORAL : BLUSH_IVORY;
    const alpha = opts.skinStyle === "peach-tube" ? 0.65 : 0.42;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = blushColor;
    for (const cx of [146, 366]) {
      ctx.beginPath();
      ctx.ellipse(cx, 286, 30, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Deterministic cheek freckles
  if (opts.freckles) {
    ctx.save();
    ctx.fillStyle = "rgba(130, 68, 36, 0.72)";
    const dots: Array<[number, number, number]> = [
      [130, 276, 3.2],
      [148, 286, 2.8],
      [164, 274, 3.0],
      [142, 266, 2.6],
      [348, 274, 3.0],
      [364, 286, 2.8],
      [382, 276, 3.2],
      [370, 266, 2.6],
    ];
    for (const [x, y, r] of dots) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Coal/workshop soot smudges on cheeks & brow
  if (opts.sootSmudge) {
    ctx.save();
    const smudges: Array<[number, number, number, number, number]> = [
      [142, 294, 34, 15, -0.25],
      [368, 272, 28, 13, 0.3],
      [210, 146, 26, 10, -0.15],
    ];
    for (const [x, y, rx, ry, rot] of smudges) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
      grad.addColorStop(0, "rgba(32, 30, 34, 0.58)");
      grad.addColorStop(0.65, "rgba(42, 39, 44, 0.28)");
      grad.addColorStop(1, "rgba(42, 39, 44, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawEyeDot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ink: string,
  highlight = true
): void {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (highlight) {
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(cx - rx * 0.28, cy - ry * 0.28, Math.max(3, rx * 0.26), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawScleraEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pupilRx: number,
  pupilRy: number,
  ink: string,
  options: {
    irisColor?: string;
    pupilOffsetX?: number;
    pupilOffsetY?: number;
    topLidFraction?: number;
    bottomLidFraction?: number;
    lidColor?: string;
  } = {}
): void {
  const ox = options.pupilOffsetX ?? 0;
  const oy = options.pupilOffsetY ?? 0;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  // Clip interior for iris, pupil, and lids
  ctx.save();
  ctx.clip();

  if (options.irisColor) {
    ctx.fillStyle = options.irisColor;
    ctx.beginPath();
    ctx.ellipse(
      cx + ox,
      cy + oy,
      pupilRx * 1.55,
      pupilRy * 1.55,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(cx + ox, cy + oy, pupilRx, pupilRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp specular glint
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(
    cx + ox - pupilRx * 0.35,
    cy + oy - pupilRy * 0.35,
    Math.max(2.5, pupilRx * 0.32),
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Optional half-lid or sleepy droop
  if (options.topLidFraction && options.topLidFraction > 0) {
    const lidY = cy - ry + ry * 2 * options.topLidFraction;
    ctx.fillStyle = options.lidColor ?? "#EFE6DE";
    ctx.fillRect(cx - rx - 6, cy - ry - 6, rx * 2 + 12, lidY - (cy - ry - 6));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - rx - 4, lidY);
    ctx.lineTo(cx + rx + 4, lidY);
    ctx.stroke();
  }

  if (options.bottomLidFraction && options.bottomLidFraction > 0) {
    const lidY = cy + ry - ry * 2 * options.bottomLidFraction;
    ctx.fillStyle = options.lidColor ?? "#EFE6DE";
    ctx.fillRect(cx - rx - 6, lidY, rx * 2 + 12, cy + ry + 6 - lidY);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - rx - 4, lidY);
    ctx.lineTo(cx + rx + 4, lidY);
    ctx.stroke();
  }

  ctx.restore();

  // Crisp outer eye contour
  ctx.strokeStyle = ink;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawEyesAndBrows(
  ctx: CanvasRenderingContext2D,
  expression: ExpressionId,
  opts: Required<FaceFeatureOptions>,
  ink: string
): void {
  const leftX = 186;
  const rightX = 326;
  const eyeY = 236;
  const useSclera = opts.skinStyle === "peach-tube";
  const lidFill = opts.skinStyle === "peach-tube" ? "#F2AD73" : "#F0E8E2";
  const effectiveBlink = expression === "blinking" ? 1 : opts.blinkAmount;

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 1. Eyes (blink overrides any open eye state smoothly)
  if (effectiveBlink >= 0.72) {
    ctx.lineWidth = 10;
    for (const cx of [leftX, rightX]) {
      ctx.beginPath();
      ctx.moveTo(cx - 26, eyeY + 2);
      ctx.quadraticCurveTo(cx, eyeY + 14, cx + 26, eyeY + 2);
      ctx.stroke();
    }
  } else {
    const squash = 1 - effectiveBlink * 0.75;

    switch (expression) {
      case "happy-arcs":
      case "laughing": {
        ctx.lineWidth = 11;
        for (const cx of [leftX, rightX]) {
          ctx.beginPath();
          ctx.arc(cx, eyeY + 14, 24, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
        break;
      }

      case "cringing": {
        // Tight comic > < squeeze eyes
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(leftX - 22, eyeY - 16);
        ctx.lineTo(leftX + 18, eyeY);
        ctx.lineTo(leftX - 22, eyeY + 16);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(rightX + 22, eyeY - 16);
        ctx.lineTo(rightX - 18, eyeY);
        ctx.lineTo(rightX + 22, eyeY + 16);
        ctx.stroke();
        break;
      }

      case "sleepy": {
        ctx.lineWidth = 10;
        for (const cx of [leftX, rightX]) {
          ctx.beginPath();
          ctx.arc(cx, eyeY - 6, 24, Math.PI * 0.14, Math.PI * 0.86);
          ctx.stroke();
        }
        break;
      }

      case "deadpan": {
        if (useSclera) {
          drawScleraEye(ctx, leftX, eyeY, 26, 22 * squash, 9, 9 * squash, ink, {
            topLidFraction: 0.48,
            lidColor: lidFill,
          });
          drawScleraEye(ctx, rightX, eyeY, 26, 22 * squash, 9, 9 * squash, ink, {
            topLidFraction: 0.48,
            lidColor: lidFill,
          });
        } else {
          drawEyeDot(ctx, leftX, eyeY + 4, 15, 13 * squash, ink, false);
          drawEyeDot(ctx, rightX, eyeY + 4, 15, 13 * squash, ink, false);
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(leftX - 28, eyeY - 8);
          ctx.lineTo(leftX + 28, eyeY - 8);
          ctx.moveTo(rightX - 28, eyeY - 8);
          ctx.lineTo(rightX + 28, eyeY - 8);
          ctx.stroke();
        }
        break;
      }

      case "smug":
      case "annoyed":
      case "skeptical": {
        const rightLid = expression === "skeptical" ? 0.12 : 0.44;
        const leftLid = 0.46;
        if (useSclera) {
          drawScleraEye(ctx, leftX, eyeY, 27, 25 * squash, 10, 10 * squash, ink, {
            topLidFraction: leftLid,
            pupilOffsetX: expression === "smug" ? 4 : 0,
            lidColor: lidFill,
          });
          drawScleraEye(ctx, rightX, eyeY, 27, 25 * squash, 10, 10 * squash, ink, {
            topLidFraction: rightLid,
            pupilOffsetX: expression === "smug" ? 4 : 0,
            lidColor: lidFill,
          });
        } else {
          drawEyeDot(ctx, leftX, eyeY + 3, 15, 14 * squash, ink);
          drawEyeDot(
            ctx,
            rightX,
            expression === "skeptical" ? eyeY : eyeY + 3,
            15,
            (expression === "skeptical" ? 18 : 14) * squash,
            ink
          );
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(leftX - 24, eyeY - 10);
          ctx.lineTo(leftX + 24, eyeY - 8);
          if (expression !== "skeptical") {
            ctx.moveTo(rightX - 24, eyeY - 8);
            ctx.lineTo(rightX + 24, eyeY - 10);
          }
          ctx.stroke();
        }
        break;
      }

      case "shocked": {
        drawScleraEye(ctx, leftX, eyeY, 34, 38 * squash, 9, 10 * squash, ink);
        drawScleraEye(ctx, rightX, eyeY, 34, 38 * squash, 9, 10 * squash, ink);
        break;
      }

      case "panicked-iris": {
        drawScleraEye(ctx, leftX, eyeY, 35, 39 * squash, 8, 9 * squash, ink, {
          irisColor: IRIS_BLUE,
          pupilOffsetY: 2,
        });
        drawScleraEye(ctx, rightX, eyeY, 35, 39 * squash, 8, 9 * squash, ink, {
          irisColor: IRIS_BLUE,
          pupilOffsetY: 2,
        });
        break;
      }

      case "angry-teeth":
      case "yelling":
      case "determined": {
        if (useSclera) {
          drawScleraEye(ctx, leftX, eyeY, 27, 26 * squash, 10, 10 * squash, ink, {
            topLidFraction: expression === "determined" ? 0.25 : 0.18,
            lidColor: lidFill,
          });
          drawScleraEye(ctx, rightX, eyeY, 27, 26 * squash, 10, 10 * squash, ink, {
            topLidFraction: expression === "determined" ? 0.25 : 0.18,
            lidColor: lidFill,
          });
        } else {
          drawEyeDot(ctx, leftX, eyeY + 2, 16, 17 * squash, ink);
          drawEyeDot(ctx, rightX, eyeY + 2, 16, 17 * squash, ink);
        }
        break;
      }

      case "holding-nose": {
        // Tightly squinted eyes while pinching nose
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(leftX - 24, eyeY + 4);
        ctx.quadraticCurveTo(leftX, eyeY - 12, leftX + 22, eyeY + 6);
        ctx.moveTo(rightX - 22, eyeY + 6);
        ctx.quadraticCurveTo(rightX, eyeY - 12, rightX + 24, eyeY + 4);
        ctx.stroke();
        break;
      }

      case "sad": {
        if (useSclera) {
          drawScleraEye(ctx, leftX, eyeY + 4, 26, 26 * squash, 11, 12 * squash, ink, {
            pupilOffsetY: 4,
          });
          drawScleraEye(ctx, rightX, eyeY + 4, 26, 26 * squash, 11, 12 * squash, ink, {
            pupilOffsetY: 4,
          });
        } else {
          drawEyeDot(ctx, leftX, eyeY + 5, 15, 16 * squash, ink);
          drawEyeDot(ctx, rightX, eyeY + 5, 15, 16 * squash, ink);
        }
        break;
      }

      case "neutral":
      case "grin":
      default: {
        if (useSclera) {
          drawScleraEye(ctx, leftX, eyeY, 27, 29 * squash, 11, 12 * squash, ink);
          drawScleraEye(ctx, rightX, eyeY, 27, 29 * squash, 11, 12 * squash, ink);
        } else {
          drawEyeDot(ctx, leftX, eyeY, 16, 19 * squash, ink);
          drawEyeDot(ctx, rightX, eyeY, 16, 19 * squash, ink);
        }
        break;
      }
    }
  }

  // 2. Eyebrows (thick crisp vector curves for thumbnail-scale readability)
  ctx.strokeStyle = ink;
  ctx.lineWidth = 13;
  ctx.lineCap = "round";

  switch (expression) {
    case "angry-teeth":
    case "yelling": {
      ctx.beginPath();
      ctx.moveTo(leftX - 34, eyeY - 56);
      ctx.lineTo(leftX + 34, eyeY - 26);
      ctx.moveTo(rightX + 34, eyeY - 56);
      ctx.lineTo(rightX - 34, eyeY - 26);
      ctx.stroke();
      break;
    }

    case "determined": {
      ctx.beginPath();
      ctx.moveTo(leftX - 32, eyeY - 46);
      ctx.lineTo(leftX + 30, eyeY - 30);
      ctx.moveTo(rightX + 32, eyeY - 46);
      ctx.lineTo(rightX - 30, eyeY - 30);
      ctx.stroke();
      break;
    }

    case "annoyed": {
      ctx.beginPath();
      ctx.moveTo(leftX - 32, eyeY - 42);
      ctx.lineTo(leftX + 30, eyeY - 34);
      ctx.moveTo(rightX - 30, eyeY - 34);
      ctx.lineTo(rightX + 32, eyeY - 42);
      ctx.stroke();
      break;
    }

    case "shocked":
    case "panicked-iris": {
      ctx.beginPath();
      ctx.moveTo(leftX - 30, eyeY - 58);
      ctx.quadraticCurveTo(leftX, eyeY - 82, leftX + 28, eyeY - 58);
      ctx.moveTo(rightX - 28, eyeY - 58);
      ctx.quadraticCurveTo(rightX, eyeY - 82, rightX + 30, eyeY - 58);
      ctx.stroke();
      break;
    }

    case "sad": {
      ctx.beginPath();
      ctx.moveTo(leftX - 30, eyeY - 30);
      ctx.quadraticCurveTo(leftX, eyeY - 46, leftX + 28, eyeY - 54);
      ctx.moveTo(rightX - 28, eyeY - 54);
      ctx.quadraticCurveTo(rightX, eyeY - 46, rightX + 30, eyeY - 30);
      ctx.stroke();
      break;
    }

    case "skeptical": {
      ctx.beginPath();
      ctx.moveTo(leftX - 30, eyeY - 38);
      ctx.lineTo(leftX + 28, eyeY - 36);
      ctx.moveTo(rightX - 28, eyeY - 48);
      ctx.quadraticCurveTo(rightX + 4, eyeY - 72, rightX + 34, eyeY - 50);
      ctx.stroke();
      break;
    }

    case "smug": {
      ctx.beginPath();
      ctx.moveTo(leftX - 30, eyeY - 44);
      ctx.quadraticCurveTo(leftX, eyeY - 56, leftX + 28, eyeY - 40);
      ctx.moveTo(rightX - 28, eyeY - 48);
      ctx.quadraticCurveTo(rightX + 4, eyeY - 64, rightX + 32, eyeY - 44);
      ctx.stroke();
      break;
    }

    case "deadpan": {
      ctx.beginPath();
      ctx.moveTo(leftX - 30, eyeY - 40);
      ctx.lineTo(leftX + 28, eyeY - 40);
      ctx.moveTo(rightX - 28, eyeY - 40);
      ctx.lineTo(rightX + 30, eyeY - 40);
      ctx.stroke();
      break;
    }

    case "sleepy": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(leftX - 26, eyeY - 40);
      ctx.quadraticCurveTo(leftX, eyeY - 48, leftX + 24, eyeY - 38);
      ctx.moveTo(rightX - 24, eyeY - 38);
      ctx.quadraticCurveTo(rightX, eyeY - 48, rightX + 26, eyeY - 40);
      ctx.stroke();
      break;
    }

    case "cringing":
    case "holding-nose": {
      ctx.beginPath();
      ctx.moveTo(leftX - 28, eyeY - 48);
      ctx.lineTo(leftX + 24, eyeY - 30);
      ctx.moveTo(rightX + 28, eyeY - 48);
      ctx.lineTo(rightX - 24, eyeY - 30);
      ctx.stroke();
      break;
    }

    case "grin":
    case "happy-arcs":
    case "laughing":
    case "neutral":
    case "blinking":
    default: {
      ctx.beginPath();
      ctx.moveTo(leftX - 28, eyeY - 44);
      ctx.quadraticCurveTo(leftX, eyeY - 58, leftX + 26, eyeY - 46);
      ctx.moveTo(rightX - 26, eyeY - 46);
      ctx.quadraticCurveTo(rightX, eyeY - 58, rightX + 28, eyeY - 44);
      ctx.stroke();
      break;
    }
  }
}

function drawTeethGrid(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ink: string,
  curved = false
): void {
  const rx = w / 2;
  const ry = h / 2;
  ctx.save();
  ctx.beginPath();
  if (curved) {
    ctx.moveTo(x - rx, y - ry * 0.45);
    ctx.quadraticCurveTo(x, y - ry * 0.15, x + rx, y - ry * 0.45);
    ctx.quadraticCurveTo(x + rx * 0.92, y + ry * 1.15, x, y + ry * 1.15);
    ctx.quadraticCurveTo(x - rx * 0.92, y + ry * 1.15, x - rx, y - ry * 0.45);
  } else {
    ctx.roundRect(x - rx, y - ry, w, h, 18);
  }
  ctx.closePath();

  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  // Horizontal bite line
  ctx.beginPath();
  ctx.moveTo(x - rx, y + (curved ? 6 : 0));
  ctx.lineTo(x + rx, y + (curved ? 6 : 0));
  ctx.stroke();
  // Vertical teeth dividers
  for (const frac of [-0.5, 0, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(x + rx * frac, y - ry - 4);
    ctx.lineTo(x + rx * frac, y + ry + 14);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = ink;
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();
}

function drawMouth(
  ctx: CanvasRenderingContext2D,
  expression: ExpressionId,
  ink: string
): void {
  const mx = 256;
  const my = 342;

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (expression) {
    case "neutral":
    case "blinking": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 36, my);
      ctx.quadraticCurveTo(mx, my + 12, mx + 36, my);
      ctx.stroke();
      break;
    }

    case "smug": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 42, my + 6);
      ctx.quadraticCurveTo(mx + 14, my + 14, mx + 52, my - 14);
      ctx.stroke();
      break;
    }

    case "grin": {
      drawTeethGrid(ctx, mx, my + 2, 118, 46, ink, true);
      break;
    }

    case "laughing": {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(mx - 64, my - 16);
      ctx.quadraticCurveTo(mx, my - 4, mx + 64, my - 16);
      ctx.quadraticCurveTo(mx + 58, my + 64, mx, my + 64);
      ctx.quadraticCurveTo(mx - 58, my + 64, mx - 64, my - 16);
      ctx.closePath();
      ctx.fillStyle = "#5B1822";
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Upper white tooth bar
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(mx - 68, my - 22, 136, 24);
      // Warm coral tongue
      ctx.fillStyle = "#E8646C";
      ctx.beginPath();
      ctx.ellipse(mx, my + 56, 42, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "deadpan": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 42, my + 4);
      ctx.lineTo(mx + 42, my + 4);
      ctx.stroke();
      break;
    }

    case "shocked": {
      ctx.beginPath();
      ctx.ellipse(mx, my + 12, 32, 42, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#48151D";
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.stroke();
      break;
    }

    case "panicked-iris": {
      // Wavy trembling open horror mouth
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(mx, my + 10, 48, 34, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#48151D";
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(mx - 52, my - 26, 104, 18);
      ctx.fillRect(mx - 52, my + 28, 104, 18);
      ctx.restore();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "angry-teeth": {
      drawTeethGrid(ctx, mx, my + 4, 128, 48, ink, false);
      break;
    }

    case "annoyed": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 44, my + 12);
      ctx.quadraticCurveTo(mx, my - 4, mx + 42, my + 8);
      ctx.stroke();
      break;
    }

    case "sleepy": {
      ctx.beginPath();
      ctx.ellipse(mx + 4, my + 10, 20, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#5B1822";
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.stroke();
      break;
    }

    case "happy-arcs": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 50, my - 4);
      ctx.quadraticCurveTo(mx, my + 38, mx + 50, my - 4);
      ctx.stroke();
      break;
    }

    case "skeptical": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 36, my + 10);
      ctx.quadraticCurveTo(mx + 6, my + 4, mx + 40, my - 6);
      ctx.stroke();
      break;
    }

    case "determined": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 44, my + 6);
      ctx.quadraticCurveTo(mx, my - 8, mx + 44, my + 6);
      ctx.stroke();
      break;
    }

    case "cringing": {
      drawTeethGrid(ctx, mx, my + 6, 114, 38, ink, false);
      break;
    }

    case "holding-nose": {
      // Disgusted frown + stylized pinched-nose hand icon at bridge
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 40, my + 18);
      ctx.quadraticCurveTo(mx, my - 10, mx + 40, my + 18);
      ctx.stroke();

      // Pinched-nose comic mark between eyes
      ctx.fillStyle = "#F3E5DD";
      ctx.beginPath();
      ctx.ellipse(mx, 286, 22, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 10, 276);
      ctx.lineTo(mx - 4, 296);
      ctx.moveTo(mx + 10, 276);
      ctx.lineTo(mx + 4, 296);
      ctx.stroke();
      break;
    }

    case "yelling": {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(mx - 64, my - 22, 128, 86, 28);
      ctx.fillStyle = "#5B1822";
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(mx - 68, my - 24, 136, 20);
      ctx.fillStyle = "#E8646C";
      ctx.beginPath();
      ctx.ellipse(mx, my + 56, 46, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "sad": {
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(mx - 46, my + 24);
      ctx.quadraticCurveTo(mx, my - 14, mx + 46, my + 24);
      ctx.stroke();
      break;
    }
  }
}

function drawFacialAccessories(
  ctx: CanvasRenderingContext2D,
  opts: Required<FaceFeatureOptions>,
  ink: string
): void {
  const leftX = 186;
  const rightX = 326;
  const eyeY = 236;

  // Handlebar mustache
  if (opts.mustache) {
    ctx.save();
    ctx.fillStyle = "#4A3326";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(256, 306);
    ctx.bezierCurveTo(232, 288, 180, 296, 152, 324);
    ctx.bezierCurveTo(176, 336, 228, 332, 256, 322);
    ctx.bezierCurveTo(284, 332, 336, 336, 360, 324);
    ctx.bezierCurveTo(332, 296, 280, 288, 256, 306);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Pointed chin goatee
  if (opts.goatee) {
    ctx.save();
    ctx.fillStyle = "#5A4538";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(228, 392);
    ctx.quadraticCurveTo(256, 384, 284, 392);
    ctx.lineTo(256, 444);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Round ink spectacles
  if (opts.glasses) {
    ctx.save();
    for (const cx of [leftX, rightX]) {
      ctx.fillStyle = "rgba(215, 240, 255, 0.22)";
      ctx.beginPath();
      ctx.arc(cx, eyeY, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 9;
      ctx.stroke();

      // Subtle lens glint
      ctx.strokeStyle = "rgba(255,255,255,0.72)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 22, eyeY - 22);
      ctx.lineTo(cx - 8, eyeY - 30);
      ctx.stroke();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(leftX + 44, eyeY);
    ctx.quadraticCurveTo(256, eyeY - 12, rightX - 44, eyeY);
    ctx.stroke();
    ctx.restore();
  }

  // Gold monocle + hanging chain on viewer's right eye
  if (opts.monocle) {
    ctx.save();
    ctx.fillStyle = "rgba(210, 242, 255, 0.26)";
    ctx.beginPath();
    ctx.arc(rightX, eyeY, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD_RIM;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rightX, eyeY, 48, 0, Math.PI * 2);
    ctx.stroke();

    // Specular diagonal
    ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(rightX - 20, eyeY - 20);
    ctx.lineTo(rightX - 6, eyeY - 28);
    ctx.stroke();

    // Gold chain trailing down cheek
    ctx.strokeStyle = GOLD_RIM;
    ctx.lineWidth = 5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(rightX + 42, eyeY + 12);
    ctx.quadraticCurveTo(rightX + 58, eyeY + 84, rightX + 36, eyeY + 148);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Aviator goggles over eyes with star glint
  if (opts.goggles) {
    ctx.save();
    // Leather strap
    ctx.strokeStyle = LEATHER_BROWN;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(74, eyeY);
    ctx.lineTo(438, eyeY);
    ctx.stroke();

    for (const cx of [leftX, rightX]) {
      // Outer padded rim
      ctx.fillStyle = LEATHER_BROWN;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, 54, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tinted blue-silver lens
      ctx.fillStyle = "rgba(155, 212, 248, 0.55)";
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, 40, 31, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#C9CFD6";
      ctx.lineWidth = 5;
      ctx.stroke();

      // Diagonal lens sheen
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx - 22, eyeY - 14);
      ctx.lineTo(cx - 2, eyeY - 24);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Comic cyan sweat bead at temple
  if (opts.sweatDrop) {
    ctx.save();
    const sx = 412;
    const sy = 172;
    ctx.fillStyle = SWEAT_CYAN;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 30);
    ctx.bezierCurveTo(sx + 24, sy + 2, sx + 22, sy + 28, sx, sy + 28);
    ctx.bezierCurveTo(sx - 22, sy + 28, sx - 24, sy + 2, sx, sy - 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner shine
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(sx - 6, sy + 6, 4.5, 9, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Renders a deterministic high-DPI (512x512) transparent-background Canvas2D face decal
 * texture and caches it by normalized visual parameters.
 * Transparent pixels outside face markings allow 3D sphere shading, cool lavender sky-fill,
 * and 3D hat forehead cast shadows to show cleanly underneath.
 */
export function renderFaceDecalTexture(
  expression: ExpressionId,
  options?: FaceFeatureOptions
): THREE.CanvasTexture {
  const normalized = normalizeOptions(options);
  const key = buildCacheKey(expression, normalized);

  const cached = textureCache.get(key);
  if (cached) {
    return cached;
  }

  const canvas = document.createElement("canvas");
  canvas.width = FACE_DECAL_SIZE;
  canvas.height = FACE_DECAL_SIZE;

  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, FACE_DECAL_SIZE, FACE_DECAL_SIZE);
    const ink =
      normalized.skinStyle === "peach-tube" ? INK_PEACH : INK_IVORY;

    drawCheekEffects(ctx, normalized);
    drawEyesAndBrows(ctx, expression, normalized, ink);
    drawMouth(ctx, expression, ink);
    drawFacialAccessories(ctx, normalized, ink);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  textureCache.set(key, texture);
  return texture;
}

/**
 * Disposes and clears all cached face decal textures.
 */
export function clearFaceDecalCache(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
