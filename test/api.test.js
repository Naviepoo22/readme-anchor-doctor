import assert from "node:assert/strict";
import test from "node:test";
import { scanMarkdownLinks, slugifyGitHubHeading } from "../src/index.js";
import { fixture, runCli } from "./helpers.js";

test("slugifyGitHubHeading implements GitHub-style slugs", () => {
  assert.equal(slugifyGitHubHeading("Hello, World!"), "hello-world");
  const existing = new Map();
  assert.equal(slugifyGitHubHeading("Title", existing), "title");
  assert.equal(slugifyGitHubHeading("Title", existing), "title-1");
  assert.equal(slugifyGitHubHeading("Title", existing), "title-2");
  assert.equal(slugifyGitHubHeading("Use `rad`"), "use-rad");
  assert.equal(slugifyGitHubHeading("Über Café"), "über-café");
});

test("API returns same diagnostics as CLI and POSIX paths", async () => {
  const root = await fixture({
    "README.md": "[Missing](docs/missing.md)\n",
    "docs/guide.md": "# Guide\n"
  });
  const api = await scanMarkdownLinks({ root, paths: ["README.md"] });
  const cli = JSON.parse(runCli(["--format", "json", "README.md"], root).stdout);
  assert.deepEqual(api.diagnostics, cli.diagnostics);
  assert.deepEqual(api.filesScanned, ["README.md"]);
});

test("API defaults to current working directory", async () => {
  const root = await fixture({ "README.md": "# Home\n" });
  const previous = process.cwd();
  try {
    process.chdir(root);
    const result = await scanMarkdownLinks();
    assert.equal(result.ok, true);
    assert.deepEqual(result.filesScanned, ["README.md"]);
  } finally {
    process.chdir(previous);
  }
});
