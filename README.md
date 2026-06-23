# README Anchor Doctor

README Anchor Doctor is an offline CLI and Node API that checks whether a repository's Markdown docs still point to real local files and real GitHub-style heading anchors.

It is built for maintainers, documentation contributors, CI pipelines, pre-commit hooks, and AI coding agents that edit README files and docs.

## Why this exists

Broken README links are easy to miss:

- A docs file gets renamed, but `README.md` still links to the old path.
- A heading changes from `## Install` to `## Setup`, but the table of contents still links to `#install`.
- Two headings have the same text, so GitHub uses `#usage` and `#usage-1`, but the docs link to the wrong one.
- A link works on macOS or Windows, but fails in Linux CI because `Guide.md` and `guide.md` are different names.
- An AI agent edits docs and needs exact file/line/column diagnostics to repair links automatically.

README Anchor Doctor focuses on those local repository problems. It does not call the network and does not check whether external URLs are alive.

## The niche

This project is not trying to replace every link checker.

Use `lychee` or `markdown-link-check` when you mainly need broad URL checking across websites, HTML, Markdown, and remote links.

Use `markdownlint` when you mainly need Markdown style rules.

Use README Anchor Doctor when you want a small, deterministic checker for GitHub README/doc refactors:

- local relative Markdown links
- local image paths
- same-file and cross-file heading anchors
- GitHub-style heading slugs, including duplicate suffixes such as `#usage-1`
- path casing problems that break on Linux
- `.gitignore` and explicit ignore rules
- stable JSON diagnostics for CI and AI agents

## What it checks

README Anchor Doctor scans `.md` and `.markdown` files and validates local destinations such as:

```md
[Guide](docs/guide.md)
[Install](docs/guide.md#install)
[Usage](#usage)
![Logo](assets/logo.png)
[Reference link][guide]

[guide]: docs/guide.md#intro
```

It reports problems including:

- `missing-file` — a local target file does not exist, or a link escapes the repository root.
- `missing-anchor` — a cross-file Markdown heading anchor does not exist.
- `self-anchor-missing` — a same-file `#anchor` does not match a heading in that file.
- `case-mismatch` — a path exists only with different filename casing.
- `ignored-target` — a link points to a file excluded by `.gitignore` or `--ignore`.
- `malformed-link` — a destination is empty, unterminated, or contains raw control characters.

It intentionally ignores:

- remote URLs such as `https://example.com`
- protocol-relative URLs such as `//example.com/file`
- `mailto:` and `tel:` links
- remote image URLs
- links and headings inside fenced or indented code blocks

## Quick demo

```sh
npx readme-anchor-doctor .
```

Successful output:

```text
README Anchor Doctor: OK
```

Example failure:

```text
README.md:12:18 error missing-anchor docs/guide.md#install
```

For automation, use JSON:

```sh
npx readme-anchor-doctor --format json .
```

Example JSON shape:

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

## Installation

As a project dev dependency after the package is available on npm:

```sh
npm install --save-dev readme-anchor-doctor
```

Then run:

```sh
npx readme-anchor-doctor .
```

From a local clone:

```sh
npm install
npm test
node bin/readme-anchor-doctor.js .
```

## CLI usage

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
| `--include <glob>` | Repeatable glob pattern for Markdown files to include. Defaults to `**/*.md` and `**/*.markdown`. |
| `--fail-on-warnings` | Exits non-zero when warnings exist. Without it, warnings do not fail the command. |
| `--no-gitignore` | Do not read root `.gitignore`. By default, root `.gitignore` patterns are applied. |
| `--help` | Prints usage and exits `0`. |
| `--version` | Prints package version and exits `0`. |

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | No errors, and no warnings when `--fail-on-warnings` is set. |
| `1` | Link or anchor diagnostics were found that should fail the run. |
| `2` | CLI usage error, unreadable root, invalid format, or invalid option value. |

## Common workflows

Check the whole repo:

```sh
readme-anchor-doctor .
```

Check only docs:

```sh
readme-anchor-doctor docs README.md
```

Check docs and fail CI on ignored-target warnings too:

```sh
readme-anchor-doctor . --fail-on-warnings
```

Ignore draft docs:

```sh
readme-anchor-doctor . --ignore "docs/drafts/**"
```

Only scan a documentation subtree:

```sh
readme-anchor-doctor . --include "docs/**/*.md"
```

Disable `.gitignore` handling:

```sh
readme-anchor-doctor . --no-gitignore
```

## Node API

```js
import { scanMarkdownLinks, slugifyGitHubHeading } from "readme-anchor-doctor";

const result = await scanMarkdownLinks({
  root: process.cwd(),
  paths: ["README.md", "docs"]
});

if (!result.ok) {
  console.log(result.diagnostics);
}

const slug = slugifyGitHubHeading("Hello, World!");
console.log(slug); // "hello-world"
```

TypeScript declarations are included.

```ts
export interface DoctorOptions {
  root?: string;
  paths?: string[];
  include?: string[];
  ignore?: string[];
  gitignore?: boolean;
}

export interface DoctorResult {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  filesScanned: string[];
  diagnostics: Diagnostic[];
}

export function scanMarkdownLinks(options?: DoctorOptions): Promise<DoctorResult>;
export function slugifyGitHubHeading(headingText: string, existing?: Map<string, number>): string;
```

## For CI

Example GitHub Actions job:

```yaml
name: docs-links

on:
  pull_request:
  push:
    branches: [main]

jobs:
  docs-links:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npx readme-anchor-doctor . --fail-on-warnings
```

## For AI agents

Use JSON mode so an agent can patch the right file without guessing:

```sh
readme-anchor-doctor --format json .
```

Each diagnostic includes:

- `code` — machine-readable reason, such as `missing-anchor` or `case-mismatch`
- `file` — repository-relative Markdown source file
- `line` and `column` — where the link destination starts
- `target` — raw Markdown destination
- `message` — short human-readable explanation

This makes the tool useful as a post-edit check for autonomous documentation changes.

## Behavior details

- Paths are resolved relative to the source Markdown file.
- `./`, `../`, query strings, fragments, and URL-encoded spaces are handled.
- Links that escape `--root` are rejected.
- Heading anchors are checked only for Markdown targets. Non-Markdown local files may have fragments, but only file existence is checked.
- GitHub-style heading slugs are lowercased, punctuation is removed, whitespace becomes `-`, non-ASCII letters are preserved, and duplicate headings receive `-1`, `-2`, and later suffixes.
- Fenced code blocks and indented code blocks are ignored for links, reference definitions, and headings.
- The scanner reads root `.gitignore` by default but does not run Git commands.
- The scanner does not write files and does not make network requests.

## Development

Requirements:

- Node.js 20 or newer

Run tests:

```sh
npm test
```

Run the CLI from this repository:

```sh
node bin/readme-anchor-doctor.js .
node bin/readme-anchor-doctor.js --format json .
```

Check the package contents:

```sh
npm pack --dry-run
```

## Project layout

```text
bin/readme-anchor-doctor.js  CLI argument parsing and output
src/index.js                 file discovery, ignore handling, public scan API
src/markdown.js              Markdown links, references, headings, GitHub slugs
src/resolve.js               path resolution, case checks, anchor validation
types/index.d.ts             public TypeScript declarations
test/*.test.js               Node test runner coverage
```

## Limitations

README Anchor Doctor deliberately stays small and offline.

It does not:

- check remote URL status
- call GitHub or any other API
- parse every advanced Markdown extension
- validate HTML anchors inside Markdown
- replace a full Markdown style linter

Those tradeoffs keep it fast, deterministic, and safe to run in CI, pre-commit hooks, and AI-agent loops.

## License

MIT. See [LICENSE](LICENSE).
