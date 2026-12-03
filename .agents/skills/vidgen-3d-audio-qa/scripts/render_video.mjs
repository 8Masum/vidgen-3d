#!/usr/bin/env node
/**
 * VidGen 3D — HyperFrames Full Video Renderer.
 *
 * Replaces Remotion with HyperFrames CLI (`plugin-cli.mjs render`) and optional
 * FFmpeg external audio muxing.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

function resolveHyperframesLauncher() {
  const home = os.homedir();
  const candidates = [
    process.env.HYPERFRAMES_CLI_LAUNCHER,
    path.join(home, ".gemini", "config", "skills", "hyperframes", "scripts", "plugin-cli.mjs"),
    path.join(home, ".claude", "skills", "hyperframes", "scripts", "plugin-cli.mjs"),
    path.join(home, ".agents", "skills", "hyperframes", "scripts", "plugin-cli.mjs"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    "HyperFrames launcher (plugin-cli.mjs) not found in ~/.gemini/config/skills, ~/.claude/skills, or ~/.agents/skills."
  );
}

function printHelp() {
  console.log(`Usage: node render_video.mjs [options]

Render a HyperFrames 2D composite project to H.264 MP4.

Required options:
  --project <dir>       HyperFrames project directory containing index.html
  --out <file.mp4>      Output MP4 path

Optional options:
  --quality <level>     HyperFrames render quality: draft | looks | delivery (default: delivery)
  --audio <file>        Optional external mastered audio file (WAV/AAC/MP3) to mux via ffmpeg
  --fps <number>        Output frame rate override (default: project data-fps)
  --skip-check          Skip 'hyperframes check --json' preflight
  -h, --help            Show this help message and exit
`);
}

function parseArgs(argv) {
  const opts = {
    project: process.cwd(),
    quality: "delivery",
    audio: null,
    fps: null,
    skipCheck: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      continue;
    }
    if (arg === "--skip-check") {
      opts.skipCheck = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
    const eqIdx = arg.indexOf("=");
    const key = eqIdx >= 0 ? arg.slice(2, eqIdx) : arg.slice(2);
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : argv[++i];
    if (val === undefined) throw new Error(`Missing value for --${key}`);
    switch (key) {
      case "project":
      case "out":
      case "quality":
      case "audio":
        opts[key] = val;
        break;
      case "fps":
        opts.fps = Number(val);
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }
  return opts;
}

function runCommand(cmd, args, cwd) {
  const res = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!opts.out) {
    throw new Error("Missing required option: --out <file.mp4>");
  }

  const projectDir = path.resolve(opts.project);
  const outPath = path.resolve(opts.out);
  const launcher = resolveHyperframesLauncher();

  if (!fs.existsSync(path.join(projectDir, "index.html"))) {
    throw new Error(`HyperFrames index.html not found in ${projectDir}`);
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  if (!opts.skipCheck) {
    console.log("Running HyperFrames preflight check...");
    runCommand(process.execPath, [launcher, "check", "--json"], projectDir);
  }

  const renderTarget = opts.audio
    ? path.join(os.tmpdir(), `hf-video-only-${Date.now()}.mp4`)
    : outPath;

  const renderArgs = [launcher, "render", "--quality", opts.quality, "-o", renderTarget];
  if (opts.fps) {
    renderArgs.push("--fps", String(opts.fps));
  }

  console.log(`Rendering HyperFrames project (${opts.quality})...`);
  runCommand(process.execPath, renderArgs, projectDir);

  if (opts.audio) {
    const audioPath = path.resolve(opts.audio);
    if (!fs.existsSync(audioPath)) {
      throw new Error(`External audio file not found: ${audioPath}`);
    }
    console.log("Muxing external mastered audio via ffmpeg...");
    runCommand(
      "ffmpeg",
      [
        "-y",
        "-i",
        renderTarget,
        "-i",
        audioPath,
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
        outPath,
      ],
      projectDir
    );
    fs.rmSync(renderTarget, { force: true });
  }

  console.log(`Done: ${outPath}`);
}

main();
