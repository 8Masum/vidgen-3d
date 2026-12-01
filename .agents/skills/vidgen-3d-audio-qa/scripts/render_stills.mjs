#!/usr/bin/env node
/**
 * VidGen 3D — Windows-Safe Remotion Stills Renderer (ANGLE WebGL, custom TEMP).
 *
 * Bundles a Remotion project once and renders requested frames using Chrome
 * Headless Shell with `chromiumOptions: { gl: "angle" }`.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const DEFAULT_STUDIO = path.join(WORKSPACE_ROOT, "_workspace", "scripts", "remotion-studio");
const DEFAULT_TMP = path.join(WORKSPACE_ROOT, "_workspace", "temp", "remotion-tmp");

function printHelp() {
  console.log(`Usage: node render_stills.mjs [options]

Render one or more frames from a Remotion composition cleanly on Windows (ANGLE WebGL).

Required options:
  --entry <path>       Entry file (absolute or relative to --studio, e.g. src/index.ts)
  --comp <id>          Remotion composition ID
  --frames <spec>      Comma-separated frame indices or ranges (e.g. "0,30,90" or "0-120:30")
  --out <path>         Output directory (writes frame_0000.png) or file prefix

Optional options:
  --scale <number>     Render scale multiplier (default: 0.5)
  --format <png|jpeg>  Output image format (default: png)
  --quality <1-100>    JPEG quality when --format jpeg (default: 90)
  --studio <dir>       Remotion studio directory containing node_modules and .remotion
                       (default: ${DEFAULT_STUDIO})
  --tmp <dir>          TEMP/TMP directory for Remotion bundles
                       (default: ${DEFAULT_TMP})
  --props <json|file>  JSON string or path to JSON file for inputProps
  --browser <path>     Explicit Chrome / Chrome Headless Shell executable path
  --timeout <ms>       Per-frame timeout in milliseconds (default: 180000)
  -h, --help           Show this help message and exit
`);
}

function parseArgs(argv) {
  const opts = {
    scale: 0.5,
    format: "png",
    quality: 90,
    studio: DEFAULT_STUDIO,
    tmp: process.env.REMOTION_TMP || DEFAULT_TMP,
    timeout: 180000,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
    const eqIdx = arg.indexOf("=");
    const key = eqIdx >= 0 ? arg.slice(2, eqIdx) : arg.slice(2);
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : argv[++i];
    if (val === undefined) {
      throw new Error(`Missing value for --${key}`);
    }
    switch (key) {
      case "entry":
      case "comp":
      case "frames":
      case "out":
      case "format":
      case "studio":
      case "tmp":
      case "props":
      case "browser":
        opts[key] = val;
        break;
      case "scale":
        opts.scale = Number(val);
        break;
      case "quality":
        opts.quality = Number(val);
        break;
      case "timeout":
        opts.timeout = Number(val);
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }
  return opts;
}

function parseFrameSpec(spec) {
  const frames = [];
  for (const rawPart of spec.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const rangeMatch = part.match(/^(\d+)-(\d+)(?::(\d+))?$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      const step = rangeMatch[3] ? Number(rangeMatch[3]) : 1;
      if (step <= 0 || end < start) {
        throw new Error(`Invalid frame range: ${part}`);
      }
      for (let f = start; f <= end; f += step) frames.push(f);
    } else if (/^\d+$/.test(part)) {
      frames.push(Number(part));
    } else {
      throw new Error(`Invalid frame token: ${part}`);
    }
  }
  return [...new Set(frames)].sort((a, b) => a - b);
}

function findFileRecursive(dir, targetName, maxDepth = 5) {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, targetName, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

function resolveBrowserExecutable(studioDir, explicitBrowser) {
  if (explicitBrowser) {
    if (!fs.existsSync(explicitBrowser)) {
      throw new Error(`Specified --browser does not exist: ${explicitBrowser}`);
    }
    return explicitBrowser;
  }
  if (process.env.REMOTION_BROWSER_EXECUTABLE && fs.existsSync(process.env.REMOTION_BROWSER_EXECUTABLE)) {
    return process.env.REMOTION_BROWSER_EXECUTABLE;
  }
  // 1. Scan studio/.remotion for installed chrome-headless-shell
  const remotionDir = path.join(studioDir, ".remotion");
  const headlessExe =
    findFileRecursive(remotionDir, "chrome-headless-shell.exe", 6) ||
    findFileRecursive(remotionDir, "chrome-headless-shell", 6);
  if (headlessExe) return headlessExe;

  // 2. Parse remotion.config.ts for Config.setBrowserExecutable(...) path segments
  const cfgPath = path.join(studioDir, "remotion.config.ts");
  if (fs.existsSync(cfgPath)) {
    const cfgText = fs.readFileSync(cfgPath, "utf8");
    const joinMatch = cfgText.match(/setBrowserExecutable\(\s*path\.join\(([\s\S]*?)\)\s*\)/);
    if (joinMatch) {
      const segs = [...joinMatch[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
      if (segs.length > 0) {
        const candidate = path.join(studioDir, ...segs);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
    const strMatch = cfgText.match(/setBrowserExecutable\(\s*["']([^"']+)["']\s*\)/);
    if (strMatch && fs.existsSync(strMatch[1])) return strMatch[1];
  }

  // 3. System Chrome fallback (Windows / macOS / Linux)
  const systemChromes =
    process.platform === "win32"
      ? [
          path.join(process.env.PROGRAMFILES || "C:/Program Files", "Google/Chrome/Application/chrome.exe"),
          path.join(process.env["PROGRAMFILES(X86)"] || "C:/Program Files (x86)", "Google/Chrome/Application/chrome.exe"),
        ]
      : process.platform === "darwin"
        ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  for (const cand of systemChromes) {
    if (fs.existsSync(cand)) return cand;
  }

  return null;
}

function loadInputProps(propsArg) {
  if (!propsArg) return {};
  if (fs.existsSync(propsArg) && fs.statSync(propsArg).isFile()) {
    return JSON.parse(fs.readFileSync(propsArg, "utf8").replace(/^\uFEFF/, ""));
  }
  return JSON.parse(propsArg);
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[render_stills] Argument error: ${err.message}`);
    console.error("Run with --help for usage.");
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  for (const reqField of ["entry", "comp", "frames", "out"]) {
    if (!opts[reqField]) {
      console.error(`[render_stills] Missing required option --${reqField}. Run with --help for usage.`);
      process.exit(2);
    }
  }
  if (!["png", "jpeg"].includes(opts.format)) {
    console.error(`[render_stills] --format must be "png" or "jpeg", got: ${opts.format}`);
    process.exit(2);
  }

  const frames = parseFrameSpec(opts.frames);
  if (frames.length === 0) {
    console.error("[render_stills] No frames parsed from --frames.");
    process.exit(2);
  }

  // Redirect TEMP/TMP/TMPDIR BEFORE loading Remotion so webpack bundles stay in workspace temp
  const tmpDir = path.resolve(opts.tmp);
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.TEMP = tmpDir;
  process.env.TMP = tmpDir;
  process.env.TMPDIR = tmpDir;

  const studioDir = path.resolve(opts.studio);
  const studioPkg = path.join(studioDir, "package.json");
  if (!fs.existsSync(studioPkg)) {
    console.error(`[render_stills] Remotion studio package.json not found at: ${studioPkg}`);
    process.exit(1);
  }

  const entryPoint = path.isAbsolute(opts.entry)
    ? opts.entry
    : path.resolve(studioDir, opts.entry);
  if (!fs.existsSync(entryPoint)) {
    console.error(`[render_stills] Entry point not found: ${entryPoint}`);
    process.exit(1);
  }

  const browserExecutable = resolveBrowserExecutable(studioDir, opts.browser);
  const inputProps = loadInputProps(opts.props);
  const studioRequire = createRequire(studioPkg);
  const { bundle } = studioRequire("@remotion/bundler");
  const { renderStill, selectComposition } = studioRequire("@remotion/renderer");

  const publicDirCandidate = path.join(studioDir, "public");
  const publicDir = fs.existsSync(publicDirCandidate) ? publicDirCandidate : null;
  const chromiumOptions = { gl: "angle" };

  console.log(`[render_stills] Studio:  ${studioDir}`);
  console.log(`[render_stills] Entry:   ${entryPoint}`);
  console.log(`[render_stills] Comp:    ${opts.comp}`);
  console.log(`[render_stills] TEMP:    ${tmpDir}`);
  console.log(`[render_stills] Browser: ${browserExecutable || "(Remotion default)"}`);
  console.log(`[render_stills] Frames:  ${frames.join(", ")} (scale=${opts.scale}, format=${opts.format})`);

  const tBundle = Date.now();
  const serveUrl = await bundle({
    entryPoint,
    ...(publicDir ? { publicDir } : {}),
  });
  console.log(`[render_stills] Bundled in ${((Date.now() - tBundle) / 1000).toFixed(1)}s`);

  const composition = await selectComposition({
    serveUrl,
    id: opts.comp,
    inputProps,
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions,
  });

  // Determine whether --out is a directory or a file prefix
  const outResolved = path.resolve(opts.out);
  const isDirOut =
    opts.out.endsWith("/") ||
    opts.out.endsWith("\\") ||
    (fs.existsSync(outResolved) && fs.statSync(outResolved).isDirectory()) ||
    !path.basename(outResolved).includes("_") && !path.basename(outResolved).endsWith("-");

  if (isDirOut) {
    fs.mkdirSync(outResolved, { recursive: true });
  } else {
    fs.mkdirSync(path.dirname(outResolved), { recursive: true });
  }

  const ext = opts.format === "jpeg" ? "jpg" : "png";
  const onBrowserLog = (l) => {
    if (l.type === "error" || l.type === "warning") {
      console.log(`[browser:${l.type}] ${l.text.slice(0, 300)}`);
    }
  };

  for (const frame of frames) {
    if (frame >= composition.durationInFrames) {
      console.warn(
        `[render_stills] Warning: frame ${frame} >= durationInFrames (${composition.durationInFrames}), clamping to ${composition.durationInFrames - 1}`
      );
    }
    const clampedFrame = Math.min(frame, Math.max(0, composition.durationInFrames - 1));
    const outputFile = isDirOut
      ? path.join(outResolved, `frame_${String(clampedFrame).padStart(4, "0")}.${ext}`)
      : `${outResolved}${clampedFrame}.${ext}`;

    const t0 = Date.now();
    await renderStill({
      composition,
      serveUrl,
      frame: clampedFrame,
      output: outputFile,
      inputProps,
      imageFormat: opts.format,
      ...(opts.format === "jpeg" ? { jpegQuality: opts.quality } : {}),
      scale: opts.scale,
      ...(browserExecutable ? { browserExecutable } : {}),
      chromiumOptions,
      timeoutInMilliseconds: opts.timeout,
      onBrowserLog,
    });
    console.log(
      `[render_stills] Rendered frame ${clampedFrame} -> ${outputFile} (${((Date.now() - t0) / 1000).toFixed(1)}s)`
    );
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(`[render_stills] Fatal error: ${err?.stack || err}`);
  process.exit(1);
});
