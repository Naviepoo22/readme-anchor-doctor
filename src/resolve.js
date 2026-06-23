import fs from "node:fs/promises";
import path from "node:path";
import { extractHeadings } from "./markdown.js";

export function toPosixPath(filePath) {
  return filePath.split(path.sep).join("/");
}

export function isMarkdownPath(filePath) {
  return /\.(md|markdown)$/i.test(filePath);
}

export function isRemoteDestination(target) {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");
}

function decodeTargetPath(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value.replace(/%20/gi, " ");
  }
}

export function splitTarget(target) {
  const hash = target.indexOf("#");
  const query = target.indexOf("?");
  let cut = target.length;
  if (hash !== -1) cut = Math.min(cut, hash);
  if (query !== -1) cut = Math.min(cut, query);
  const pathPart = target.slice(0, cut);
  const fragment = hash === -1 ? "" : target.slice(hash + 1).split("?")[0];
  return { pathPart: decodeTargetPath(pathPart), fragment: decodeTargetPath(fragment) };
}

function diagnostic(severity, code, link, file, message) {
  return { severity, code, file, line: link.line, column: link.column, target: link.target, message };
}

export function malformedDiagnostic(link, file) {
  return diagnostic("error", "malformed-link", link, file, "Link destination is malformed.");
}

async function pathExists(filePath) {
  try {
    await fs.stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function findCaseMismatch(root, absoluteTarget) {
  const relative = path.relative(root, absoluteTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return false;

  let current = root;
  for (const part of relative.split(path.sep)) {
    let entries;
    try {
      entries = await fs.readdir(current);
    } catch {
      return false;
    }
    if (entries.includes(part)) {
      current = path.join(current, part);
      continue;
    }
    if (entries.some((entry) => entry.toLowerCase() === part.toLowerCase())) return true;
    return false;
  }
  return false;
}

export async function resolveLink({ root, sourceAbs, sourceRel, link, isIgnored, anchorCache }) {
  if (link.malformed || link.target === "" || /[\x00-\x1F\x7F]/.test(link.target)) {
    return malformedDiagnostic(link, sourceRel);
  }
  if (isRemoteDestination(link.target)) return null;

  const lower = link.target.toLowerCase();
  if (lower.startsWith("mailto:") || lower.startsWith("tel:")) return null;
  if (link.image && isRemoteDestination(link.target)) return null;

  const { pathPart, fragment } = splitTarget(link.target);
  const sourceDir = path.dirname(sourceAbs);
  const targetAbs = path.resolve(sourceDir, pathPart || path.basename(sourceAbs));
  const rel = path.relative(root, targetAbs);
  const targetRel = toPosixPath(rel);

  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return diagnostic("error", "missing-file", link, sourceRel, "Link target escapes the repository root.");
  }

  const exists = await pathExists(targetAbs);
  if (!exists) {
    if (await findCaseMismatch(root, targetAbs)) {
      return diagnostic("error", "case-mismatch", link, sourceRel, "Link target path casing differs from the filesystem entry.");
    }
    return diagnostic("error", "missing-file", link, sourceRel, "Link target file does not exist.");
  }
  if (await findCaseMismatch(root, targetAbs)) {
    return diagnostic("error", "case-mismatch", link, sourceRel, "Link target path casing differs from the filesystem entry.");
  }

  if (isIgnored(targetRel)) {
    return diagnostic("warning", "ignored-target", link, sourceRel, "Link target is excluded by ignore rules.");
  }

  if (!fragment || !isMarkdownPath(targetAbs)) return null;

  let anchors = anchorCache.get(targetAbs);
  if (!anchors) {
    anchors = extractHeadings(await fs.readFile(targetAbs, "utf8"));
    anchorCache.set(targetAbs, anchors);
  }
  if (anchors.has(fragment.toLowerCase())) return null;

  return diagnostic(
    "error",
    pathPart ? "missing-anchor" : "self-anchor-missing",
    link,
    sourceRel,
    pathPart ? "Link target heading anchor does not exist." : "Same-file heading anchor does not exist."
  );
}
