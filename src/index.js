import fs from "node:fs/promises";
import path from "node:path";
import { extractMarkdownLinks, slugifyGitHubHeading } from "./markdown.js";
import { isMarkdownPath, resolveLink, toPosixPath } from "./resolve.js";

const DEFAULT_INCLUDE = ["**/*.md", "**/*.markdown"];

function escapeRegex(value) {
  return value.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}

function globToRegex(pattern) {
  let regex = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          regex += "(?:.*/)?";
          i += 2;
        } else {
          regex += ".*";
          i += 1;
        }
      } else {
        regex += "[^/]*";
      }
    } else if (char === "?") {
      regex += "[^/]";
    } else {
      regex += escapeRegex(char);
    }
  }
  return new RegExp(`^${regex}$`);
}

function makeMatcher(patterns) {
  const regexes = patterns.map((pattern) => globToRegex(pattern.replace(/\\/g, "/")));
  return (relativePath) => regexes.some((regex) => regex.test(relativePath));
}

function normalizeIgnorePattern(pattern) {
  let value = pattern.trim();
  if (!value || value.startsWith("#")) return [];
  value = value.replace(/\\/g, "/").replace(/^\//, "");
  if (value.endsWith("/")) value += "**";
  if (!value.includes("/")) return [value, `**/${value}`];
  return [value];
}

async function readGitignorePatterns(root) {
  try {
    const text = await fs.readFile(path.join(root, ".gitignore"), "utf8");
    return text.split(/\r?\n/).flatMap(normalizeIgnorePattern).filter((p) => !p.startsWith("!"));
  } catch {
    return [];
  }
}

async function statOrThrow(filePath, message) {
  try {
    return await fs.stat(filePath);
  } catch (error) {
    const usage = new Error(message);
    usage.code = "USAGE";
    usage.cause = error;
    throw usage;
  }
}

async function walk(root, dir, out, include, ignored) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git") continue;
    const absolute = path.join(dir, entry.name);
    const relative = toPosixPath(path.relative(root, absolute));
    if (ignored(relative) || (entry.isDirectory() && ignored(`${relative}/`))) continue;
    if (entry.isDirectory()) {
      await walk(root, absolute, out, include, ignored);
    } else if (entry.isFile() && include(relative)) {
      out.push(absolute);
    }
  }
}

async function discoverFiles(root, paths, include, ignored) {
  const files = [];
  for (const requested of paths) {
    const absolute = path.resolve(root, requested);
    const relative = path.relative(root, absolute);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      const error = new Error(`Path is outside root: ${requested}`);
      error.code = "USAGE";
      throw error;
    }
    const stat = await statOrThrow(absolute, `Path does not exist: ${requested}`);
    const relPosix = toPosixPath(relative || ".");
    if (stat.isDirectory()) {
      await walk(root, absolute, files, include, ignored);
    } else if (stat.isFile() && include(relPosix) && !ignored(relPosix)) {
      files.push(absolute);
    }
  }
  return [...new Set(files)].sort((a, b) => toPosixPath(path.relative(root, a)).localeCompare(toPosixPath(path.relative(root, b))));
}

function sortDiagnostics(diagnostics) {
  return diagnostics.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      a.code.localeCompare(b.code)
  );
}

export async function scanMarkdownLinks(options = {}) {
  const root = path.resolve(options.root ?? process.cwd());
  const rootStat = await statOrThrow(root, `Root does not exist or is unreadable: ${root}`);
  if (!rootStat.isDirectory()) {
    const error = new Error(`Root is not a directory: ${root}`);
    error.code = "USAGE";
    throw error;
  }

  const gitignorePatterns = options.gitignore === false ? [] : await readGitignorePatterns(root);
  const ignored = makeMatcher([...gitignorePatterns, ...(options.ignore ?? []).flatMap(normalizeIgnorePattern)]);
  const include = makeMatcher(options.include?.length ? options.include : DEFAULT_INCLUDE);
  const files = await discoverFiles(root, options.paths?.length ? options.paths : ["."], include, ignored);
  const diagnostics = [];
  const anchorCache = new Map();

  for (const file of files) {
    if (!isMarkdownPath(file)) continue;
    const sourceRel = toPosixPath(path.relative(root, file));
    const links = extractMarkdownLinks(await fs.readFile(file, "utf8"));
    for (const link of links) {
      const diagnostic = await resolveLink({ root, sourceAbs: file, sourceRel, link, isIgnored: ignored, anchorCache });
      if (diagnostic) diagnostics.push(diagnostic);
    }
  }

  sortDiagnostics(diagnostics);
  const errorCount = diagnostics.filter((item) => item.severity === "error").length;
  const warningCount = diagnostics.filter((item) => item.severity === "warning").length;

  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    filesScanned: files.map((file) => toPosixPath(path.relative(root, file))).sort(),
    diagnostics
  };
}

export { slugifyGitHubHeading };
