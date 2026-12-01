#!/usr/bin/env node
/**
 * VidGen 3D — Windows-Safe Full Video Renderer + PNG-Sequence FFmpeg Fallback.
 *
 * Renders Remotion compositions using Chrome Headless Shell + ANGLE WebGL and
 * custom TEMP/TMP. Supports direct renderMedia with automatic fallback to
 * renderFrames (PNG sequence) + system ffmpeg encode & audio mux, plus temp
 * frame cleanup.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const DEFAULT_STUDIO = path.join(WORKSPACE_ROOT, "_workspace", "scripts", "remotion-studio");
const DEFAULT_TMP = path.join(WORKSPACE_ROOT, "_workspace", "temp", "remotion-tmp");

function printHelp() {
  console.log(`Usage: node render_video.mjs [options]

Render a Remotion composition to H.264 MP4 cleanly on Windows (ANGLE WebGL + FFmpeg fallback).

Required options:
  --entry <path>        Entry file (absolute or relative to --studio, e.g. src/index.ts)
  --comp <id>           Remotion composition ID
  --out <file.mp4>      Output MP4 path

Optional options:
  --audio <file>        Optional external mastered audio file (WAV/AAC/MP3) to mux
  --scale <number>      Render scale multiplier (default: 1)
  --crf <int>           H.264 CRF quality (default: 16)
  --fps <number>        Output frame rate override (default: composition fps)
  --sequence-fallback   Skip bundled FFmpeg pipe and render PNG sequence via renderFrames
                        + system ffmpeg encode (also triggered automatically if renderMedia fails)
  --frame-range <a-b>   Optional inclusive frame range (e.g. "0-149")
  --concurrency <n>     Remotion browser tab concurrency (default: auto)
  --studio <dir>        Remotion studio directory (default: ${DEFAULT_STUDIO})
  --tmp <dir>           TEMP/TMP directory for bundles & temp frames
                        (default: ${DEFAULT_TMP})
  --props <json|file>   JSON string or path to JSON file for inputProps
  --browser <path>      Explicit Chrome / Chrome Headless Shell executable path
  --timeout <ms>        Per-frame timeout in milliseconds (default: 180000)
  --keep-frames         Preserve temporary PNG frame directory after sequence encode
  -h, --help            Show this help message and exit
`);
}

function parseArgs(argv) {
  const opts = {
    scale: 1,
    crf: 16,
    fps: null,
    sequenceFallback: false,
    keepFrames: false,
    studio: DEFAULT_STUDIO,
    tmp: process.env.REMOTION_TMP || DEFAULT_TMP,
    timeout: 180000,
    concurrency: null,
    frameRange: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      continue;
    }
    if (arg === "--sequence-fallback") {
      opts.sequenceFallback = true;
      continue;
    }
    if (arg === "--keep-frames") {
      opts.keepFrames = true;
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
      case "out":
      case "audio":
      case "studio":
      case "tmp":
      case "props":
      case "browser":
        opts[key] = val;
        break;
      case "scale":
        opts.scale = Number(val);
        break;
      case "crf":
        opts.crf = Number(val);
        break;
      case "fps":
        opts.fps = Number(val);
        break;
      case "timeout":
        opts.timeout = Number(val);
        break;
      case "concurrency":
        opts.concurrency = /^\d+$/.test(val) ? Number(val) : val;
        break;
      case "frame-range": {
        const m = val.match(/^(\d+)-(\d+)$/);
        if (!m) throw new Error(`Invalid --frame-range "${val}", expected "start-end"`);
        opts.frameRange = [Number(m[1]), Number(m[2])];
        break;
      }
      case "sequence-fallback":
        opts.sequenceFallback = val !== "false" && val !== "0";
        break;
      case "keep-frames":
        opts.keepFrames = val !== "false" && val !== "0";
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }
  return opts;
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
  const remotionDir = path.join(studioDir, ".remotion");
  const headlessExe =
    findFileRecursive(remotionDir, "chrome-headless-shell.exe", 6) ||
    findFileRecursive(remotionDir, "chrome-headless-shell", 6);
  if (headlessExe) return headlessExe;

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

function runFfmpeg(args, label) {
  console.log(`[render_video] Running ffmpeg (${label}): ffmpeg ${args.join(" ")}`);
  const res = spawnSync("ffmpeg", args, { stdio: "inherit", windowsHide: true });
  if (res.error) {
    throw new Error(`Failed to invoke system ffmpeg: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`ffmpeg (${label}) exited with code ${res.status}`);
  }
}

async function renderViaSequence({
  renderFrames,
  composition,
  serveUrl,
  inputProps,
  browserExecutable,
  chromiumOptions,
  opts,
  tmpDir,
  outFile,
  audioFile,
}) {
  const fps = opts.fps || composition.fps;
  const runId = `frames-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const frameDir = path.join(tmpDir, runId);
  fs.mkdirSync(frameDir, { recursive: true });

  const totalExpected = opts.frameRange
    ? opts.frameRange[1] - opts.frameRange[0] + 1
    : composition.durationInFrames;

  let lastLogPct = -10;
  try {
    console.log(`[render_video] Rendering PNG sequence (${totalExpected} frames) -> ${frameDir}`);
    const t0 = Date.now();
    const result = await renderFrames({
      composition,
      serveUrl,
      outputDir: frameDir,
      inputProps,
      imageFormat: "png",
      scale: opts.scale,
      muted: true,
      ...(opts.frameRange ? { frameRange: opts.frameRange } : {}),
      ...(opts.concurrency !== null ? { concurrency: opts.concurrency } : {}),
      ...(browserExecutable ? { browserExecutable } : {}),
      chromiumOptions,
      timeoutInMilliseconds: opts.timeout,
      onStart: ({ frameCount }) => {
        console.log(`[render_video] renderFrames started (${frameCount} frames)`);
      },
      onFrameUpdate: (framesRendered) => {
        const pct = Math.floor((framesRendered / Math.max(1, totalExpected)) * 100);
        if (pct >= lastLogPct + 10 || framesRendered === totalExpected) {
          lastLogPct = pct;
          console.log(`[render_video] Frames rendered: ${framesRendered}/${totalExpected} (${pct}%)`);
        }
      },
      onBrowserLog: (l) => {
        if (l.type === "error" || l.type === "warning") {
          console.log(`[browser:${l.type}] ${l.text.slice(0, 300)}`);
        }
      },
    });
    console.log(
      `[render_video] PNG sequence finished (${result.frameCount} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s)`
    );

    let seqPattern = result?.assetsInfo?.imageSequenceName;
    let startNumber = result?.assetsInfo?.firstFrameIndex ?? 0;
    if (!seqPattern) {
      const pngs = fs.readdirSync(frameDir).filter((f) => f.endsWith(".png")).sort();
      if (pngs.length === 0) throw new Error(`No PNG frames written to ${frameDir}`);
      const m = pngs[0].match(/^(.*?)(\d+)\.png$/);
      if (!m) throw new Error(`Unexpected frame filename format: ${pngs[0]}`);
      seqPattern = path.join(frameDir, `${m[1]}%0${m[2].length}d.png`);
      startNumber = Number(m[2]);
    }

    const ffArgs = [
      "-y",
      "-framerate",
      String(fps),
      "-start_number",
      String(startNumber),
      "-i",
      seqPattern,
    ];
    if (audioFile) {
      ffArgs.push("-i", audioFile);
    }
    ffArgs.push(
      "-map",
      "0:v:0",
      ...(audioFile ? ["-map", "1:a:0"] : []),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      String(opts.crf),
      "-movflags",
      "+faststart"
    );
    if (audioFile) {
      ffArgs.push("-c:a", "aac", "-b:a", "192k", "-shortest");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push(outFile);

    runFfmpeg(ffArgs, audioFile ? "encode+mux" : "encode-silent");
  } finally {
    if (!opts.keepFrames && fs.existsSync(frameDir)) {
      fs.rmSync(frameDir, { recursive: true, force: true });
      console.log(`[render_video] Cleaned up temp PNG directory: ${frameDir}`);
    }
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[render_video] Argument error: ${err.message}`);
    console.error("Run with --help for usage.");
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  for (const reqField of ["entry", "comp", "out"]) {
    if (!opts[reqField]) {
      console.error(`[render_video] Missing required option --${reqField}. Run with --help for usage.`);
      process.exit(2);
    }
  }

  const tmpDir = path.resolve(opts.tmp);
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.TEMP = tmpDir;
  process.env.TMP = tmpDir;
  process.env.TMPDIR = tmpDir;

  const studioDir = path.resolve(opts.studio);
  const studioPkg = path.join(studioDir, "package.json");
  if (!fs.existsSync(studioPkg)) {
    console.error(`[render_video] Remotion studio package.json not found at: ${studioPkg}`);
    process.exit(1);
  }

  const entryPoint = path.isAbsolute(opts.entry)
    ? opts.entry
    : path.resolve(studioDir, opts.entry);
  if (!fs.existsSync(entryPoint)) {
    console.error(`[render_video] Entry point not found: ${entryPoint}`);
    process.exit(1);
  }

  const audioFile = opts.audio ? path.resolve(opts.audio) : null;
  if (audioFile && !fs.existsSync(audioFile)) {
    console.error(`[render_video] Audio file not found: ${audioFile}`);
    process.exit(1);
  }

  const outFile = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });

  const browserExecutable = resolveBrowserExecutable(studioDir, opts.browser);
  const inputProps = loadInputProps(opts.props);
  const studioRequire = createRequire(studioPkg);
  const { bundle } = studioRequire("@remotion/bundler");
  const { renderFrames, renderMedia, selectComposition } = studioRequire("@remotion/renderer");

  const publicDirCandidate = path.join(studioDir, "public");
  const publicDir = fs.existsSync(publicDirCandidate) ? publicDirCandidate : null;
  const chromiumOptions = { gl: "angle" };

  console.log(`[render_video] Studio:   ${studioDir}`);
  console.log(`[render_video] Entry:    ${entryPoint}`);
  console.log(`[render_video] Comp:     ${opts.comp}`);
  console.log(`[render_video] Output:   ${outFile}`);
  console.log(`[render_video] Audio:    ${audioFile || "(none / composition audio)"}`);
  console.log(`[render_video] TEMP:     ${tmpDir}`);
  console.log(`[render_video] Browser:  ${browserExecutable || "(Remotion default)"}`);
  console.log(
    `[render_video] Mode:     ${opts.sequenceFallback ? "PNG-sequence + system ffmpeg" : "renderMedia (auto PNG-sequence fallback)"}`
  );

  const tBundle = Date.now();
  const serveUrl = await bundle({
    entryPoint,
    ...(publicDir ? { publicDir } : {}),
  });
  console.log(`[render_video] Bundled in ${((Date.now() - tBundle) / 1000).toFixed(1)}s`);

  const selected = await selectComposition({
    serveUrl,
    id: opts.comp,
    inputProps,
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions,
  });
  const composition = opts.fps ? { ...selected, fps: opts.fps } : selected;

  if (opts.sequenceFallback) {
    await renderViaSequence({
      renderFrames,
      composition,
      serveUrl,
      inputProps,
      browserExecutable,
      chromiumOptions,
      opts,
      tmpDir,
      outFile,
      audioFile,
    });
    console.log(`[render_video] Done -> ${outFile}`);
    process.exit(0);
  }

  const directTarget = audioFile
    ? path.join(tmpDir, `video-only-${Date.now()}.mp4`)
    : outFile;

  try {
    let lastLogPct = -10;
    const t0 = Date.now();
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      pixelFormat: "yuv420p",
      crf: opts.crf,
      scale: opts.scale,
      outputLocation: directTarget,
      inputProps,
      muted: Boolean(audioFile),
      ...(opts.frameRange ? { frameRange: opts.frameRange } : {}),
      ...(opts.concurrency !== null ? { concurrency: opts.concurrency } : {}),
      ...(browserExecutable ? { browserExecutable } : {}),
      chromiumOptions,
      timeoutInMilliseconds: opts.timeout,
      onProgress: ({ progress }) => {
        const pct = Math.floor(progress * 100);
        if (pct >= lastLogPct + 10) {
          lastLogPct = pct;
          console.log(`[render_video] renderMedia progress: ${pct}%`);
        }
      },
      onBrowserLog: (l) => {
        if (l.type === "error" || l.type === "warning") {
          console.log(`[browser:${l.type}] ${l.text.slice(0, 300)}`);
        }
      },
    });
    console.log(`[render_video] renderMedia finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

    if (audioFile) {
      try {
        runFfmpeg(
          [
            "-y",
            "-i",
            directTarget,
            "-i",
            audioFile,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            "-shortest",
            outFile,
          ],
          "mux-audio"
        );
      } finally {
        if (fs.existsSync(directTarget)) fs.rmSync(directTarget, { force: true });
      }
    }
    console.log(`[render_video] Done -> ${outFile}`);
  } catch (err) {
    if (audioFile && fs.existsSync(directTarget)) {
      fs.rmSync(directTarget, { force: true });
    }
    console.warn(
      `[render_video] Direct renderMedia failed (${err?.message || err}); falling back to PNG-sequence + system ffmpeg...`
    );
    await renderViaSequence({
      renderFrames,
      composition,
      serveUrl,
      inputProps,
      browserExecutable,
      chromiumOptions,
      opts,
      tmpDir,
      outFile,
      audioFile,
    });
    console.log(`[render_video] Done (via PNG-sequence fallback) -> ${outFile}`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(`[render_video] Fatal error: ${err?.stack || err}`);
  process.exit(1);
});
