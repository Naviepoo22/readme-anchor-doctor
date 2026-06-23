import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { scanMarkdownLinks } from "../src/index.js";
import { fixture, runCli } from "./helpers.js";

test("relative file links, images, fragments, queries, encoded spaces, and root escape", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "[Sibling](sibling.md)",
      "[Nested](docs/guide.md?x=1#intro)",
      "![Local](assets/logo.png)",
      "[Encoded](docs/My%20File.md)",
      "[Missing](docs/missing.md)",
      "[Escape](../outside.md)"
    ].join("\n"),
    "sibling.md": "# Sibling\n[Parent](README.md)\n",
    "docs/guide.md": "# Intro\n",
    "docs/My File.md": "# Spaced\n",
    "assets/logo.png": "png"
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["missing-file", "missing-file"]);
  assert.equal(result.diagnostics[0].target, "docs/missing.md");
  assert.equal(result.diagnostics[0].line, 6);
  assert.equal(result.diagnostics[0].column, 11);
  assert.equal(result.diagnostics[1].target, "../outside.md");
});

test("heading anchors and duplicate GitHub suffixes", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "## Usage",
      "## Usage",
      "[Self](#usage)",
      "[Self duplicate](#usage-1)",
      "[Cross](docs/guide.md#install)",
      "[Non-md](data.txt#anything)",
      "[Bad self](#missing)",
      "[Bad cross](docs/guide.md#missing)"
    ].join("\n"),
    "docs/guide.md": "# Install\n",
    "data.txt": "plain"
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["self-anchor-missing", "missing-anchor"]);
});

test("inline, reference, collapsed, shortcut, and remote links", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "[Inline](docs/a.md)",
      "[Full][guide]",
      "[Collapsed][]",
      "[Shortcut]",
      "[Remote](https://example.invalid/missing)",
      "[Mail](mailto:test@example.com)",
      "[Tel](tel:+15555555555)",
      "![Remote image](https://example.invalid/image.png)",
      "![Local image](assets/logo.png)",
      "[guide]: docs/guide.md#intro",
      "[Collapsed]: docs/collapsed.md",
      "[Shortcut]: docs/shortcut.md"
    ].join("\n"),
    "docs/a.md": "# A\n",
    "docs/guide.md": "# Intro\n",
    "docs/collapsed.md": "# C\n",
    "docs/shortcut.md": "# S\n",
    "assets/logo.png": "png"
  });
  const result = await scanMarkdownLinks({ root });
  assert.equal(result.ok, true);
  assert.equal(result.diagnostics.length, 0);
});

test("inline links with optional titles validate only the destination", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "[Double](docs/a.md \"Title\")",
      "[Single](docs/a.md 'Title')",
      "[Paren](docs/a.md (Title))"
    ].join("\n"),
    "docs/a.md": "# A\n"
  });
  const result = await scanMarkdownLinks({ root });
  assert.equal(result.ok, true);
  assert.deepEqual(result.diagnostics, []);
});

test("inline destinations with raw control characters are malformed", async () => {
  const root = await fixture({
    "README.md": "[Newline](foo\nbar.md)\n[Control](foo\u0001bar.md)\n"
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["malformed-link", "malformed-link"]);
  assert.equal(result.diagnostics[0].line, 1);
  assert.equal(result.diagnostics[0].column, 11);
  assert.equal(result.diagnostics[1].line, 3);
  assert.equal(result.diagnostics[1].column, 11);
});

test("unused reference definitions are validated at the definition line", async () => {
  const root = await fixture({
    "README.md": "# Home\n\n[bad]: docs/missing.md\n"
  });
  const result = await scanMarkdownLinks({ root });
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, "missing-file");
  assert.equal(result.diagnostics[0].target, "docs/missing.md");
  assert.equal(result.diagnostics[0].line, 3);
  assert.equal(result.diagnostics[0].column, 8);
});

test("used reference definitions are validated once at the definition line", async () => {
  const root = await fixture({
    "README.md": "[Bad][bad]\n\n[bad]: docs/missing.md\n"
  });
  const result = await scanMarkdownLinks({ root });
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, "missing-file");
  assert.equal(result.diagnostics[0].line, 3);
});

test("ignore behavior and fail-on-warnings", async () => {
  const root = await fixture({
    ".gitignore": "ignored.md\ndocs/drafts/\n",
    "README.md": "[Ignored](ignored.md)\n[Draft](docs/drafts/a.md)\n",
    "ignored.md": "# Ignored\n",
    "docs/drafts/a.md": "# Draft\n"
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["ignored-target", "ignored-target"]);
  assert.deepEqual(result.filesScanned, ["README.md"]);

  const noGitignore = await scanMarkdownLinks({ root, gitignore: false });
  assert.equal(noGitignore.ok, true);
  assert.deepEqual(noGitignore.filesScanned, ["README.md", "docs/drafts/a.md", "ignored.md"]);

  const cli = runCli([".", "--fail-on-warnings"], root);
  assert.equal(cli.status, 1);
});

test("repeatable include and ignore limit scan inputs", async () => {
  const root = await fixture({
    "README.md": "[Missing](missing.md)\n",
    "docs/a.md": "[Missing](missing.md)\n",
    "docs/drafts/a.md": "[Missing](missing.md)\n"
  });
  const result = await scanMarkdownLinks({ root, include: ["docs/**/*.md"], ignore: ["docs/drafts/**"] });
  assert.deepEqual(result.filesScanned, ["docs/a.md"]);
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].file, "docs/a.md");
});

test("case mismatch diagnostics", async () => {
  const root = await fixture({
    "README.md": "[Wrong](docs/guide.md)\n[Right](docs/Guide.md)\n",
    "docs/Guide.md": "# Guide\n"
  });
  const result = await scanMarkdownLinks({ root, paths: ["README.md"] });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["case-mismatch"]);
});

test("case mismatch is checked even when stat accepts the wrong-cased path", async (t) => {
  const root = await fixture({
    "README.md": "[Wrong](docs/guide.md)\n",
    "docs/Guide.md": "# Guide\n"
  });
  const wrongCasePath = path.join(root, "docs", "guide.md");
  const realPath = path.join(root, "docs", "Guide.md");
  const stat = fs.stat.bind(fs);

  t.mock.method(fs, "stat", async (filePath, ...args) => {
    if (path.resolve(filePath) === wrongCasePath) return stat(realPath, ...args);
    return stat(filePath, ...args);
  });

  const result = await scanMarkdownLinks({ root, paths: ["README.md"] });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["case-mismatch"]);
});

test("links and headings inside fenced code blocks are ignored", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "```md",
      "[Example](docs/missing.md)",
      "# Fake Anchor",
      "[ref]: docs/missing-reference.md",
      "```",
      "[Bad](#fake-anchor)"
    ].join("\n")
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["self-anchor-missing"]);
  assert.equal(result.diagnostics[0].target, "#fake-anchor");
});

test("links and headings inside indented code blocks are ignored", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "",
      "    [Example](docs/missing.md)",
      "    # Fake Anchor",
      "    [ref]: docs/missing-reference.md",
      "",
      "[Bad](#fake-anchor)"
    ].join("\n")
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["self-anchor-missing"]);
  assert.equal(result.diagnostics[0].target, "#fake-anchor");
});

test("indented paragraph continuation links are still validated", async () => {
  const root = await fixture({
    "README.md": [
      "Intro paragraph",
      "    [Continuation](docs/missing.md)"
    ].join("\n")
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["missing-file"]);
  assert.equal(result.diagnostics[0].target, "docs/missing.md");
  assert.equal(result.diagnostics[0].line, 2);
});

test("links inside blockquoted fenced code are ignored but blockquote links are validated", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "> ```md",
      "> [Hidden](docs/hidden.md)",
      "> # Hidden Anchor",
      "> ```",
      "> [Visible](docs/visible-missing.md)",
      "[Bad](#hidden-anchor)"
    ].join("\n")
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["missing-file", "self-anchor-missing"]);
  assert.equal(result.diagnostics[0].target, "docs/visible-missing.md");
  assert.equal(result.diagnostics[1].target, "#hidden-anchor");
});

test("fenced code is not closed by fence text with trailing non-space content", async () => {
  const root = await fixture({
    "README.md": [
      "# Home",
      "```md",
      "``` not a closer",
      "[Hidden](docs/missing.md)",
      "# Hidden Anchor",
      "```",
      "[Bad](#hidden-anchor)"
    ].join("\n")
  });
  const result = await scanMarkdownLinks({ root });
  assert.deepEqual(result.diagnostics.map((item) => item.code), ["self-anchor-missing"]);
  assert.equal(result.diagnostics[0].target, "#hidden-anchor");
});

test("malformed empty link destination", async () => {
  const root = await fixture({ "README.md": "# Home\n\n[Empty]()\n" });
  const result = await scanMarkdownLinks({ root });
  assert.equal(result.diagnostics[0].code, "malformed-link");
  assert.equal(result.diagnostics[0].target, "");
});
