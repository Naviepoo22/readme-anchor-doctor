import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fixture, repoRoot, runCli } from "./helpers.js";

test("help and version", async () => {
  const help = runCli(["--help"], repoRoot);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /readme-anchor-doctor/);
  assert.match(help.stdout, /--format text\|json/);
  assert.match(help.stdout, /--fail-on-warnings/);

  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8"));
  const version = runCli(["--version"], repoRoot);
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), pkg.version);
});

test("invalid format exits 2", async () => {
  const root = await fixture({ "README.md": "# Title\n" });
  const result = runCli(["--format", "xml"], root);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Usage error: Invalid --format value: xml/);
});

test("text mode prints OK when there are no diagnostics", async () => {
  const root = await fixture({ "README.md": "# Install\n\nSee [install](#install).\n" });
  const result = runCli(["."], root);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "README Anchor Doctor: OK");
});

test("json output is stable and failing runs still print JSON", async () => {
  const root = await fixture({
    "README.md": "# Title\n\n[Missing](docs/missing.md)\n",
    "docs/guide.md": "# Guide\n"
  });
  const result = runCli(["--format", "json", "."], root);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "");
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.equal(report.errorCount, 1);
  assert.equal(report.warningCount, 0);
  assert.deepEqual(report.filesScanned, ["README.md", "docs/guide.md"]);
  assert.equal(report.diagnostics[0].code, "missing-file");
  assert.equal(report.diagnostics[0].file, "README.md");
  assert.equal(report.diagnostics[0].line, 3);
  assert.equal(report.diagnostics[0].column, 11);
});

test("usage filesystem errors exit 2", async () => {
  const missingRoot = runCli(["--root", "missing", "."], repoRoot);
  assert.equal(missingRoot.status, 2);
  assert.match(missingRoot.stderr, /Root does not exist/);

  const root = await fixture({ "README.md": "# Title\n" });
  const missingPath = runCli(["missing.md"], root);
  assert.equal(missingPath.status, 2);
  assert.match(missingPath.stderr, /Path does not exist/);
});
