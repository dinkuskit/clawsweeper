# Exact-head review throughput

Objective: minimize median wall ms per intake → preflight → hydration → prompt → render (`cycle_ms`), without changing evidence, review policy or decisions. Secondary: two concurrent shards PR/s, phase costs, updated-head ms, GH invocations, prompt characters. Run `./autoresearch.sh` from the repo root (Node >=24, pnpm, Git, Python 3). The installed pi-autoresearch uses `run_experiment` for both measurement and logging; `.auto/checks.sh` runs the entire suite after each successful measurement. Root log and notebook are aliases of the native session files.

Two different repos, sequential original and updated head per shard, five rounds. Actual dispatch binder against a fake read-only gh, actual Git trees, context, prompt, cache inputs, lease matching and publication renderer. Local gh process startup is part of each read, not a prediction of network RTT. No real admission, model, comment post or external queue. Fixed security and correctness findings test preservation, not model recall. Compare stable fixture outputs against baseline, including full activity and all prompt bytes. Keep only strictly faster passing trials. Stop after 6–10 trials.

Scope: `src/clawsweeper.ts` hydration, Git tree probes, `.github/workflows/clawsweeper-dispatch.yml` read scheduling, focused tests. Never change live infrastructure, policy, leases, prompts, model, depth, head/base/actor validation, apply or merge. No external repo changes.

## Trials
