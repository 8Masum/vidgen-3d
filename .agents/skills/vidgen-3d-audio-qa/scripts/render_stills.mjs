#!/usr/bin/env node
/**
 * VidGen 3D — HyperFrames Stills / Snapshot Renderer.
 *
 * Replaces Remotion stills rendering with HyperFrames CLI (`plugin-cli.mjs snapshot`).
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
  console.log(`Usage: node render_stills.mjs [options]

Capture verification snapshots from a HyperFrames project.

Options:
  --project <dir>      HyperFrames project directory containing index.html (default: cwd)
  --at <times>         Comma-separated timestamps in seconds (e.g. "0.5,2.0,5.0")
  --range <start,end>  Time range in seconds (e.g. "0,15")
  --composition <id>   Optional sub-composition id
  -h, --help           Show this help message and exit
`);
}

function parseArgs(argv) {
  const opts = {
    project: process.cwd(),
    at: null,
    range: null,
    composition: null,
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
    if (val === undefined) throw new Error(`Missing value for --${key}`);
    switch (key) {
      case "project":
      case "at":
      case "range":
      case "composition":
        opts[key] = val;
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const projectDir = path.resolve(opts.project);
  const launcher = resolveHyperframesLauncher();

  if (!fs.existsSync(path.join(projectDir, "index.html"))) {
    throw new Error(`HyperFrames index.html not found in ${projectDir}`);
  }

  const args = [launcher, "snapshot"];
  if (opts.at) args.push("--at", opts.at);
  if (opts.range) args.push("--range", opts.range);
  if (opts.composition) args.push("--composition", opts.composition);

  const res = spawnSync(process.execPath, args, { cwd: projectDir, stdio: "inherit" });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

main();
