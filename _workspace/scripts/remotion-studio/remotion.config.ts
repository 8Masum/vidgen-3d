import { Config } from "@remotion/cli/config";
import fs from "fs";
import path from "path";

function findLocalHeadlessChrome(dir: string, maxDepth = 6): string | null {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  const targets =
    process.platform === "win32"
      ? ["chrome-headless-shell.exe"]
      : ["chrome-headless-shell"];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && targets.includes(entry.name.toLowerCase())) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findLocalHeadlessChrome(full, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

const localBrowser =
  process.env.REMOTION_BROWSER_EXECUTABLE ||
  findLocalHeadlessChrome(path.join(process.cwd(), ".remotion"));

if (localBrowser && fs.existsSync(localBrowser)) {
  Config.setBrowserExecutable(localBrowser);
}
