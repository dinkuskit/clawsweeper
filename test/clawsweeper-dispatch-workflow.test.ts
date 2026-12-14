import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";

const source = readFileSync(".github/workflows/clawsweeper-dispatch.yml", "utf8");
const workflow = parse(source) as {
  jobs: {
    bind: { if?: string; steps: { id: string; run: string }[] };
    review: Record<string, unknown>;
  };
};

test("dispatch joins both reads and rejects stale identity, invalid tuples, drafts and read failures", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dispatch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = workflow.jobs.bind.steps.find((step) => step.id === "live")!.run;
  const binder = script.split("<<'PYBIND'\n")[1]!.split("\nPYBIND")[0]!;
  const event = join(dir, "event.json");
  writeFileSync(event, JSON.stringify({ action: "opened" }));
  const base = "a".repeat(40),
    head = "b".repeat(40);
  const pull = {
    state: "open",
    draft: false,
    base: { repo: { id: 42 }, ref: "main", sha: base },
    head: { sha: head },
  };
  const repo = { id: 42, default_branch: "main" };
  const run = (repository: unknown, pr: unknown) => {
    const output = join(dir, "result");
    writeFileSync(output, "");
    const result = spawnSync("python3", ["-I", "-"], {
      env: {
        PATH: process.env.PATH,
        TARGET_REPO: "fixture/project",
        TARGET_ID: "42",
        PR_NUMBER: "7",
        GITHUB_EVENT_NAME: "pull_request_target",
        GITHUB_EVENT_PATH: event,
        GITHUB_OUTPUT: output,
      },
      input: `import json, subprocess, threading
reads = threading.Barrier(2, timeout=5)
responses = json.loads('${JSON.stringify({ "repos/fixture/project": repository, "repos/fixture/project/pulls/7": pr })}')
def read(args, text):
    assert args[:2] == ['gh', 'api'] and len(args) == 3
    reads.wait()
    response = responses[args[2]]
    if response is None: raise OSError('fixture read failed')
    return json.dumps(response)
subprocess.check_output = read
${binder}`,
      encoding: "utf8",
    });
    return { status: result.status, output: readFileSync(output, "utf8") };
  };
  assert.deepEqual(run(repo, pull), {
    status: 0,
    output: `requested=true\npr_number=7\nbase_sha=${base}\nhead_sha=${head}\npublish=true\nforce_label_by=\n`,
  });
  for (const [repository, pr] of [
    [null, pull],
    [repo, null],
    [{ ...repo, id: 43 }, pull],
    [repo, { ...pull, head: { sha: "short" } }],
  ]) {
    assert.deepEqual(run(repository, pr), { status: 1, output: "" });
  }
  for (const pr of [
    { ...pull, draft: true },
    { ...pull, base: { ...pull.base, repo: { id: 43 } } },
  ]) {
    assert.deepEqual(run(repo, pr), { status: 0, output: "requested=false\n" });
  }
});

test("dispatch binder admits only ID-verified trusted bots and maintainer labels", () => {
  const bindIf = String(workflow.jobs.bind.if ?? "");
  assert.match(bindIf, /vars\.CLAWSWEEPER_SPARK_ENABLED == 'true'/);
  assert.match(bindIf, /github\.event_name != 'pull_request_target'/);
  assert.match(
    source,
    /TRUSTED_BOTS = \{'smoky-agent\[bot\]': 343990805, 'dinkuskit-release\[bot\]': 342199489\}/,
  );
  assert.match(source, /\(user or \{\}\)\.get\('id'\) != expected/);
  assert.match(
    source,
    /user\.get\('login'\) == 'dinkuskit-release\[bot\]' and not target\.startswith\('dinkuskit\/'\)/,
  );
  assert.match(source, /author\.get\('type'\) == 'Bot' and not bot_trusted\(author\): skip\(\)/);
  assert.match(
    source,
    /\(event\.get\('label'\) or \{\}\)\.get\('name'\) != 'clawsweeper:review': skip\(\)/,
  );
  assert.match(source, /permission not in \('admin', 'maintain', 'write'\): skip\(\)/);
  assert.match(source, /force_label_by = sender\['login'\]/);
  assert.doesNotMatch(source, /CLAWSWEEPER_TRUSTED_BOTS|cursor\[bot\]/);
});

test("dispatch binder keeps issue_comment bot refusal in the bind script", () => {
  assert.match(source, /if kind == 'issue_comment':/);
  assert.match(source, /comment\['user'\]\['type'\] == 'Bot': skip\(\)/);
  assert.doesNotMatch(
    String(workflow.jobs.bind.if ?? ""),
    /issue_comment.*trusted|CLAWSWEEPER_TRUSTED_BOTS.*issue_comment/s,
  );
});

test("dispatch binder still clean-skips draft PRs before review", () => {
  assert.match(source, /pull\['state'\] != 'open' or pull\['draft'\]: skip\(\)/);
  assert.equal(workflow.jobs.review.if, "needs.bind.outputs.requested == 'true'");
});

test("dispatch binder binds pull.base.sha directly without aborting when main advances", () => {
  assert.match(source, /base = pull\['base'\]\['sha'\]/);
  assert.doesNotMatch(source, /Base moved during admission|git\/ref\/heads/);
});
