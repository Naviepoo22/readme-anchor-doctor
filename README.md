# README Anchor Doctor

README Anchor Doctor is a no-network CLI for maintainers and AI agents that checks local Markdown links, GitHub-style heading anchors, and case-sensitive repository paths before docs changes land.

## Overview

README Anchor Doctor scans Markdown files in a repository and validates local relative links, same-file anchors, cross-file anchors, local image targets, ignored targets, and path casing. It reports diagnostics with stable file, line, column, code, and target fields.

The scanner is deterministic and headless. It does not call the network, does not use the GitHub API, and does not write files while scanning.

## Why this exists

Documentation refactors break links silently, especially when files move, sections are renamed, or duplicate headings need GitHub suffixes like `#usage-1`. Many failures only show up after review or after a reader clicks a stale link.

This tool catches those local repository issues before push or CI merge, with output that is useful to humans and easy for automation to parse.

## Who should use this

Repository maintainers, docs contributors, pre-commit users, CI maintainers, and autonomous coding agents that edit Markdown should use README Anchor Doctor before committing docs changes.

## Highlights

- Local relative Markdown link checks.
- GitHub-style heading anchor checks.
- Duplicate heading suffix handling.
- Case mismatch diagnostics.
- `.gitignore`, `--ignore`, and `--include` support.
- Text and JSON output.
- No network requests.

## Demo

```sh
npx readme-anchor-doctor .
```

Expected successful output:

```text
README Anchor Doctor: OK
```

Failing-output style example:

```text
README.md:12:18 error missing-anchor docs/guide.md#install
```

## Installation

```sh
npm install --save-dev readme-anchor-doctor
```

Local development install from a clone:

```sh
git clone https://github.com/OWNER/readme-anchor-doctor.git
cd readme-anchor-doctor
npm install
npm test
```

## Quickstart

```sh
npx readme-anchor-doctor --format json .
```

Expected JSON snippet:

```json
{
  "ok": true,
  "errorCount": 0,
  "warningCount": 0,
  "filesScanned": ["README.md"],
  "diagnostics": []
}
```

## Usage

```sh
readme-anchor-doctor [paths...] [--root <dir>] [--format text|json] [--ignore <glob>] [--include <glob>] [--fail-on-warnings] [--no-gitignore]
readme-anchor-doctor --help
readme-anchor-doctor --version
```

Options:

| Option | Behavior |
| --- | --- |
| `paths...` | Files or directories to scan. Defaults to `.`. Directories are walked recursively. |
| `--root <dir>` | Repository root used to resolve relative links and ignore rules. Defaults to `process.cwd()`. |
| `--format text` | Default human-readable report. Prints `README Anchor Doctor: OK` when there are no diagnostics. |
| `--format json` | Prints one JSON object with `ok`, `errorCount`, `warningCount`, `filesScanned`, and `diagnostics`. |
| `--ignore <glob>` | Repeatable glob pattern to exclude files or directories relative to root. |
| `--include <glob>` | Repeatable glob pattern for Markdown files to include relative to root. Defaults to `**/*.md` and `**/*.markdown`. |
| `--fail-on-warnings` | Exits non-zero when warnings exist. Without it, warnings do not fail the command. |
| `--no-gitignore` | Do not read `.gitignore`. By default, root `.gitignore` patterns are applied. |
| `--help` | Prints usage and exits `0`. |
| `--version` | Prints package version and exits `0`. |

Filesystem writes: the scanner does not write files during scans.

Git behavior: the scanner reads root `.gitignore` by default but does not run Git commands, create commits, or inspect history.

Network behavior: the scanner does not make network requests and ignores remote URL status.

Overwrite behavior: no files are overwritten by the scanner.

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | No errors, and no warnings when `--fail-on-warnings` is set. |
| `1` | Link or anchor diagnostics were found that should fail the run. |
| `2` | CLI usage error, unreadable root, invalid format, or invalid option value. |

JSON output has a stable object shape for automation:

```json
{
  "ok": false,
  "errorCount": 1,
  "warningCount": 0,
  "filesScanned": ["README.md"],
  "diagnostics": [
    {
      "severity": "error",
      "code": "missing-file",
      "file": "README.md",
      "line": 4,
      "column": 12,
      "target": "docs/missing.md",
      "message": "Link target file does not exist."
    }
  ]
}
```

## Configuration

```sh
readme-anchor-doctor docs README.md --ignore "docs/drafts/**"
readme-anchor-doctor . --include "docs/**/*.md" --no-gitignore
readme-anchor-doctor . --fail-on-warnings
```

`.gitignore` patterns are read from the repository root unless `--no-gitignore` is used. `--ignore` excludes scan inputs and reports links to excluded existing targets as `ignored-target` warnings. `--include` limits which Markdown files are scanned. `--root` controls the boundary for resolving links and rejecting paths that escape the repository. `--fail-on-warnings` makes warnings fail CI with exit code `1`.

## API

```js
import { scanMarkdownLinks, slugifyGitHubHeading } from "readme-anchor-doctor";

const result = await scanMarkdownLinks({ root: process.cwd(), paths: ["README.md"] });
console.log(result.ok);

const slug = slugifyGitHubHeading("Hello, World!");
console.log(slug);
```

`scanMarkdownLinks()` returns the same result shape as JSON CLI output. Paths in results are repository-relative POSIX paths. `slugifyGitHubHeading(headingText, existing)` mutates the optional `Map` so callers can compute duplicate heading suffixes in document order.

## For AI agents and CI

```sh
readme-anchor-doctor --format json .
```

Agents should parse `diagnostics[]` and use `code`, `file`, `line`, `column`, and `target` to patch docs. The command is deterministic, headless, and performs no network I/O, so it is suitable for CI and pre-commit checks.

## Development

```sh
npm install
npm test
```

Node `>=20` is required. The project has no runtime dependencies.

## Testing

The test suite uses Node's built-in test runner and temporary local fixtures. It does not touch the network.

```sh
npm test
```

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `missing-anchor` | Heading text changed or duplicate suffix is wrong. | Update the fragment to the generated GitHub slug. |
| `case-mismatch` | Link casing differs from the directory entry. | Match the exact filename casing. |
| `ignored-target` | Link points at a file excluded by `.gitignore` or `--ignore`. | Link to a tracked doc or run with `--no-gitignore` if intentional. |
| Exit code `2` | CLI usage or filesystem error. | Check flags, root path, and path arguments. |

## Contributing

Add deterministic tests for every new diagnostic or option, avoid network-dependent behavior, and run `npm test` before opening a pull request.

## License

README Anchor Doctor is released under the [MIT License](LICENSE).
