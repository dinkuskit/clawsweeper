import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";

const text = (path) => readFileSync(path, "utf8");
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const date = "2026-05-21T00:00:00Z";
const files = Array.from({ length: 24 }, (_, i) =>
  i % 3 ? `src/rule ${i}.ts` : `test/rule ${i}.test.ts`,
);
const repos = ["dinkuskit/inventory", "dinkuskit/commerce"];
const rounds = 5;
const reference = ".auto/reference.json";

function fixture(dir) {
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
        GIT_AUTHOR_NAME: "Reviewer",
        GIT_COMMITTER_NAME: "Reviewer",
        GIT_AUTHOR_EMAIL: "review@example.invalid",
        GIT_COMMITTER_EMAIL: "review@example.invalid",
      },
    }).trim();
  git("init", "-q", "-b", "main", "--object-format=sha1");
  mkdirSync(join(dir, "src"));
  mkdirSync(join(dir, "test"));
  return [0, 1, 2].map((rev) => {
    for (const file of files) writeFileSync(join(dir, file), `export const revision = ${rev};\n`);
    git("add", ".");
    git("commit", "-qm", `Revision ${rev}`);
    return git("rev-parse", "HEAD");
  });
}

function routes(repo, number, base, head, rev) {
  const path = `repos/${repo}`;
  const issue = {
    number,
    state: "open",
    title: "Enforce request ownership",
    body: "Check ownership before updating inventory.",
    html_url: `https://github.com/${repo}/pull/${number}`,
    user: { type: "User", login: "contributor" },
    labels: [],
    created_at: date,
    updated_at: date,
    author_association: "CONTRIBUTOR",
    comments: 36,
    pull_request: {},
  };
  const comments = (count) =>
    Array.from({ length: count }, (_, id) => ({
      id: id + 1,
      user: issue.user,
      created_at: date,
      updated_at: date,
      body: `Review ${id}: verify denied access at revision ${rev}`,
      path: files[id % files.length],
      line: 1,
    }));
  const changes = files.map((filename) => ({
    filename,
    status: "modified",
    additions: 1,
    deletions: 1,
    changes: 2,
    patch: `@@ -1 +1 @@\n-export const revision = 0;\n+export const revision = ${rev};`,
  }));
  return {
    [path]: { id: 42, default_branch: "main" },
    [`${path}/issues/${number}`]: issue,
    [`${path}/issues/${number}/comments`]: comments(36),
    [`${path}/issues/${number}/timeline`]: comments(93).map((c) => ({
      ...c,
      event: "commented",
      actor: c.user,
    })),
    [`${path}/pulls/${number}`]: {
      ...issue,
      base: { ref: "main", sha: base, repo: { id: 42 } },
      head: { ref: "fix", sha: head },
      draft: false,
      changed_files: files.length,
      commits: 1,
      review_comments: 48,
    },
    [`${path}/pulls/${number}/files`]: changes,
    [`${path}/pulls/${number}/commits`]: [
      { sha: head, author: issue.user, commit: { message: `Revision ${rev}` } },
    ],
    [`${path}/pulls/${number}/comments`]: comments(48),
    [`${path}/pulls/${number}/reviews`]: [],
    [`${path}/commits/${head}/check-runs`]: {
      total_count: 1,
      check_runs: [{ name: "security", status: "completed", conclusion: "failure" }],
    },
    [`${path}/commits/${head}/status`]: {
      total_count: 1,
      statuses: [{ context: "ci", state: "pending" }],
    },
    graphql: {
      data: {
        repository: {
          pullRequest: {
            reviewThreads: {
              nodes: [{ id: "t", isResolved: false }],
              pageInfo: { hasNextPage: false },
            },
          },
        },
      },
    },
  };
}

function report(repo, number, head) {
  return `---
repository: ${repo}
type: pull_request
number: ${number}
pull_head_sha: ${head}
decision: keep_open
confidence: high
close_reason: none
reviewed_at: ${date}
---

## Summary

Require ownership checks before mutation.

## Security Review

Status: needs_attention

Summary: Ownership is unverified.

Concerns:

- **[high] Verify ownership:** \`src/rule 1.ts:1\`
  - body: Require a matching owner before writing inventory.
  - confidence: 0.91

## Review Findings

Overall correctness: patch is incorrect

Overall confidence: 0.93

Full review comments:

- **[P1] Validate missing records:** \`src/rule 2.ts:1\`
  - body: Reject missing records rather than updating the default row.
  - confidence: 0.95

- **[P2] Cover missing records:** \`test/rule 0.test.ts:1\`
  - body: Add a regression case for a missing row.
  - confidence: 0.91
`;
}

async function shard(dir, index, shas) {
  // Expose private entry points only to this process; execute the compiled functions unchanged.
  registerHooks({
    load(url, context, next) {
      const result = next(url, context);
      if (url.endsWith("/dist/clawsweeper.js"))
        result.source +=
          "\nexport {setTargetRepo,fetchItem,collectItemContext,completeActivityContextSymbol};";
      return result;
    },
  });
  const engine = await import("../dist/clawsweeper.js");
  const repo = repos[index],
    number = 100 + index,
    base = shas[0];
  engine.setTargetRepo(repo);
  const workflow = parse(text(".github/workflows/clawsweeper-dispatch.yml"));
  const binder = workflow.jobs.bind.steps
    .find((s) => s.id === "live")
    .run.split("<<'PYBIND'\n")[1]
    .split("\nPYBIND")[0];
  const results = [];
  for (let r = 0; r < rounds; ++r)
    for (const rev of [1, 2]) {
      const head = shas[rev],
        path = join(dir, `${index}-${r}-${rev}`);
      const data = routes(repo, number, base, head, rev);
      writeFileSync(path, JSON.stringify(data));
      const env = {
        FIXTURE: path,
        TARGET_REPO: repo,
        TARGET_ID: "42",
        PR_NUMBER: String(number),
        GITHUB_EVENT_NAME: "pull_request_target",
        GITHUB_EVENT_PATH: path + ".event",
        GITHUB_OUTPUT: path + ".output",
      };
      writeFileSync(
        env.GITHUB_EVENT_PATH,
        JSON.stringify({ action: rev === 1 ? "opened" : "synchronize" }),
      );
      Object.assign(process.env, env);
      const started = performance.now();
      execFileSync("python3", ["-I", "-"], { input: binder });
      const bound = text(env.GITHUB_OUTPUT);
      assert.equal(
        bound,
        `requested=true\npr_number=${number}\nbase_sha=${base}\nhead_sha=${head}\npublish=true\nforce_label_by=\n`,
      );
      const { item, state } = engine.fetchItem(number);
      assert.equal(state, "open");
      assert.equal(item.kind, "pull_request");
      const hydratedAt = performance.now();
      const ctx = engine.collectItemContext(item, {
        reviewCacheDigest: true,
        fullTimelineForRelations: true,
        reviewCacheGitDir: dir,
      });
      const git = { mainSha: base, latestRelease: null, releaseStateComplete: true };
      const digest = engine.itemContentDigestForTest(item, ctx, git);
      const prompt = engine.reviewPromptForTest(item, ctx, git);
      const renderedAt = performance.now();
      const output = engine.renderReviewCommentFromReport(report(repo, number, head), "none");
      const end = performance.now();
      const activity = ctx[engine.completeActivityContextSymbol];
      assert.equal(ctx.pullRequest.base.sha, base);
      assert.equal(ctx.pullRequest.head.sha, head);
      for (const stale of [base, shas[3 - rev], null])
        assert.equal(engine.reviewLeaseStillMatchesContextForTest(item.kind, stale, head), false);
      assert.equal(ctx.pullChecks.checkRuns[0].conclusion, "failure");
      assert.equal(ctx.pullChecks.statuses[0].state, "pending");
      assert.deepEqual(
        [activity.comments.length, activity.timeline.length, activity.pullReviewComments.length],
        [36, 93, 48],
      );
      assert.deepEqual(
        ctx.semanticPullFiles.map((f) => f.patch),
        data[`repos/${repo}/pulls/${number}/files`].map((f) => f.patch),
      );
      assert.ok(
        ctx.semanticPullFiles.every(
          (f) => f.treeModesComplete && f.baseMode === "100644" && f.headMode === "100644",
        ),
      );
      for (const file of files) assert.ok(prompt.includes(file));
      for (const needle of [
        "Validate missing records",
        "Cover missing records",
        "Verify ownership",
        "clawsweeper-security:security-sensitive",
        `sha=${head}`,
      ])
        assert.ok(output.includes(needle), needle);
      assert.doesNotMatch(output, /clawsweeper-(?:review-state:ready|verdict:(?:pass|close))/);
      const fingerprint = hash({ bound, item, ctx, activity, digest, prompt, output });
      results.push({
        rev,
        fingerprint,
        cycle_ms: end - started,
        intake_ms: hydratedAt - started,
        context_ms: renderedAt - hydratedAt,
        render_ms: end - renderedAt,
        gh_calls: text(path + ".calls")
          .trim()
          .split("\n").length,
        prompt_chars: prompt.length,
      });
    }
  console.log(JSON.stringify(results));
}

if (process.argv[2]) {
  await shard(process.argv[2], Number(process.argv[3]), process.argv.slice(4));
} else {
  const dir = mkdtempSync(join(tmpdir(), "rails-"));
  try {
    const shas = fixture(dir);
    const start = performance.now();
    const batches = await Promise.all(
      repos.map(async (_, i) => {
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [import.meta.filename, dir, String(i), ...shas],
          {
            env: {
              ...process.env,
              PATH: `${resolve(".auto")}:${process.env.PATH}`,
              GH_BIN: resolve(".auto/gh"),
            },
          },
        );
        return JSON.parse(stdout);
      }),
    );
    const wall = performance.now() - start;
    const fingerprints = batches.map((batch) => batch.slice(0, 2).map((x) => x.fingerprint));
    for (const [i, batch] of batches.entries())
      for (const row of batch) assert.equal(row.fingerprint, fingerprints[i][row.rev - 1]);
    if (!existsSync(reference))
      writeFileSync(reference, JSON.stringify(fingerprints, null, 2) + "\n", { flag: "wx" });
    assert.deepEqual(
      fingerprints,
      JSON.parse(text(reference)),
      "review evidence diverged from baseline",
    );
    const rows = batches.flat();
    const metric = (key, x) => console.log(`METRIC ${key}=${x.toFixed(3)}`);
    for (const key of [
      "cycle_ms",
      "intake_ms",
      "context_ms",
      "render_ms",
      "gh_calls",
      "prompt_chars",
    ])
      metric(key, median(rows.map((x) => x[key])));
    metric("updated_ms", median(rows.filter((x) => x.rev === 2).map((x) => x.cycle_ms)));
    metric("prs_per_s", (1000 * rows.length) / wall);
    metric("preserved_findings", rows.length * 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
