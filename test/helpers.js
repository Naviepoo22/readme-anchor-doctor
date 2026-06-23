import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const repoRoot = path.resolve(import.meta.dirname, "..");
export const cliPath = path.join(repoRoot, "bin/readme-anchor-doctor.js");

export async function fixture(files) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "readme-anchor-doctor-"));
  for (const [name, content] of Object.entries(files)) {
    const absolute = path.join(root, name);
    await fs.mkdir(path.dirname(absolute), { recursive: true });
    await fs.writeFile(absolute, content);
  }
  return root;
}

export function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8"
  });
}
