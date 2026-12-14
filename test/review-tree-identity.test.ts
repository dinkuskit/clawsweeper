import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pullFileTreeIdentities } from "../dist/clawsweeper.js";

test("tree hydration matches literal source and destination paths at each exact head", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "review-trees-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  for (const name of ["before", "gone", "stable"]) writeFileSync(join(cwd, name), "base");
  git("add", ".");
  git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  git("mv", "before", "new name");
  git("rm", "gone");
  writeFileSync(join(cwd, "-flag"), "added");
  git("add", "--", "-flag");
  git("update-index", "--chmod=+x", "new name");
  git("commit", "-qm", "change");
  const first = git("rev-parse", "HEAD");
  git("update-index", "--chmod=-x", "new name");
  git("commit", "-qm", "mode only");
  const second = git("rev-parse", "HEAD");
  const files = [
    { status: "renamed", previous_filename: "before", filename: "new name" },
    { status: "added", filename: "-flag" },
    { status: "removed", filename: "gone" },
    { status: "copied", previous_filename: "stable", filename: "-flag" },
    { status: "modified", filename: "stable" },
    { status: "modified", filename: "missing" },
    { status: "modified", filename: "stable\n" },
  ];
  const entries = pullFileTreeIdentities(files, cwd, base, first);
  assert.deepEqual(
    entries.map((e) => [e.baseMode, e.headMode, e.treeModesComplete]),
    [
      ["100644", "100755", true],
      [null, "100644", true],
      ["100644", null, true],
      ["100644", "100644", true],
      ["100644", "100644", true],
      [null, null, false],
      [null, null, false],
    ],
  );
  assert.equal(entries[0].headType, "blob");
  assert.equal(pullFileTreeIdentities(files, cwd, base, second)[0].headMode, "100644");
  assert.equal(
    pullFileTreeIdentities(files, cwd, base, "a".repeat(40))[0].treeModesComplete,
    false,
  );
});
