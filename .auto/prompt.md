# Exact-head review throughput

Objective: minimize median wall ms per intake → preflight → hydration → prompt → render (`cycle_ms`), without changing evidence, review policy or decisions. Secondary: two concurrent shards PR/s, phase costs, updated-head ms, GH invocations, prompt characters. Run `./autoresearch.sh` from the repo root (Node >=24, pnpm, Git, Python 3). The installed pi-autoresearch uses `run_experiment` for both measurement and logging; `.auto/checks.sh` runs the entire suite after each successful measurement. Root log and notebook are aliases of the native session files.

Two different repos, sequential original and updated head per shard, five rounds. Actual dispatch binder against a fake read-only gh, actual Git trees, context, prompt, cache inputs, lease matching and publication renderer. Local gh process startup is part of each read, not a prediction of network RTT. No real admission, model, comment post or external queue. Fixed security and correctness findings test preservation, not model recall. Compare stable fixture outputs against baseline, including full activity and all prompt bytes. Keep only strictly faster passing trials. Stop after 6–10 trials.

Scope: `src/clawsweeper.ts` hydration, Git tree probes, `.github/workflows/clawsweeper-dispatch.yml` read scheduling, focused tests. Never change live infrastructure, policy, leases, prompts, model, depth, head/base/actor validation, apply or merge. No external repo changes.

## Trials

Run 1 failed unrelated portability checks (Darwin libc, symlink temp path and host Git config). Run 2 established the unchanged review baseline after test-only setup fixes. All comparisons use the same four baseline fingerprints. The two Git changes remove 46 subprocesses for 24 modified files. Each comment optimization targets one redundant request on this chatty fixture, not on a short PR. No cross-run mutable cache.

| Run | Hypothesis / decision | Prior best → observed ms/PR | Updated head ms | Two-shard PR/s | gh calls |
|---:|---|---:|---:|---:|---:|
| 1 | Original code; checks failed, excluded | — → 1438.807 | 1434.168 | 1.372 | 17 |
| 2 | Portable harness; baseline | — → 1458.989 | 1459.355 | 1.357 | 17 |
| 3 | Batch base paths; keep | 1458.989 → 1378.499 | 1378.861 | 1.435 | 17 |
| 4 | Batch fresh head paths; keep | 1378.499 → 1296.982 | 1294.398 | 1.527 | 17 |
| 5 | Share paginated discussion with source revision; keep | 1296.982 → 1260.998 | 1261.264 | 1.576 | 16 |
| 6 | Share inline activity read and filtering; keep | 1260.998 → 1185.306 | 1185.337 | 1.667 | 15 |
| 7 | Reuse confirmed complete timeline page; keep | 1185.306 → 1074.834 | 1075.046 | 1.837 | 14 |
| 8 | Join two independent binder reads; keep | 1074.834 → 1015.322 | 1014.519 | 1.944 | 14 |
| 9 | Final verification; slower than best, discard measurement as a new best (no code delta) | 1015.322 → 1023.540 | 1020.469 | 1.921 | 14 |

Final verification: 29.8% lower cycle latency, 41.6% higher fixture throughput. Every measured run preserved 60/60 seeded finding instances across 20 cycles (three distinct finding types), identical four baseline fingerprints and 120,403 median prompt characters. These are repeated fixtures, not independent model evaluations. Wall times include local subprocess costs; they do not estimate model speed or queue wait. The queue and dispatcher belong to `saari-co/spark-dgx` and were not touched. No change to per-shard sequencing or capacities.

Validation: `pnpm run check` passed on macOS arm64, Node 26.14.0, pnpm 11.10.0. Full suite: 2,627 passed, 0 failed, 9 existing platform skips; changed coverage suite: 12 passed. Use a physical TMPDIR and isolated Git config as in `.auto/checks.sh`. The test-only Darwin shim fails on unexpected capability calls; real Linux checks still require Linux CI. Check the tracked baseline fingerprints before intentionally changing fixture data, prompt or output formatting.
