#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanMarkdownLinks } from "../src/index.js";

const USAGE = `Usage: readme-anchor-doctor [paths...] [--root <dir>] [--format text|json] [--ignore <glob>] [--include <glob>] [--fail-on-warnings] [--no-gitignore]

Options:
  --root <dir>          Repository root used to resolve relative links.
  --format text|json    Output format. Defaults to text.
  --ignore <glob>       Exclude files or directories relative to root. Repeatable.
  --include <glob>      Include Markdown files relative to root. Repeatable.
  --fail-on-warnings    Exit 1 when warnings exist.
  --no-gitignore        Do not read root .gitignore.
  --help                Print this help.
  --version             Print package version.`;

function usageError(message) {
  const error = new Error(message);
  error.code = "USAGE";
  return error;
}

function parseArgs(argv) {
  const options = { paths: [], ignore: [], include: [], format: "text", gitignore: true, failOnWarnings: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help") return { help: true };
    if (arg === "--version") return { version: true };
    if (arg === "--fail-on-warnings") {
      options.failOnWarnings = true;
    } else if (arg === "--no-gitignore") {
      options.gitignore = false;
    } else if (arg === "--root" || arg === "--format" || arg === "--ignore" || arg === "--include") {
      const value = argv[++i];
      if (!value) throw usageError(`Missing value for ${arg}`);
      if (arg === "--root") options.root = value;
      if (arg === "--format") options.format = value;
      if (arg === "--ignore") options.ignore.push(value);
      if (arg === "--include") options.include.push(value);
    } else if (arg.startsWith("--")) {
      throw usageError(`Unknown option: ${arg}`);
    } else {
      options.paths.push(arg);
    }
  }

  if (!["text", "json"].includes(options.format)) throw usageError(`Invalid --format value: ${options.format}`);
  return options;
}

async function version() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const packageJson = JSON.parse(await readFile(path.join(here, "..", "package.json"), "utf8"));
  return packageJson.version;
}

function formatText(result) {
  if (result.diagnostics.length === 0) return "README Anchor Doctor: OK";
  return result.diagnostics
    .map((item) => `${item.file}:${item.line}:${item.column} ${item.severity} ${item.code} ${item.target}`)
    .join("\n");
}

async function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.help) {
      console.log(USAGE);
      return 0;
    }
    if (parsed.version) {
      console.log(await version());
      return 0;
    }

    const result = await scanMarkdownLinks({
      root: parsed.root,
      paths: parsed.paths,
      include: parsed.include,
      ignore: parsed.ignore,
      gitignore: parsed.gitignore
    });

    if (parsed.format === "json") {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatText(result));
    }

    return result.errorCount > 0 || (parsed.failOnWarnings && result.warningCount > 0) ? 1 : 0;
  } catch (error) {
    console.error(`Usage error: ${error.message}`);
    return error.code === "USAGE" ? 2 : 2;
  }
}

process.exitCode = await main();
