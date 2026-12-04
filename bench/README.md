# bench/: before and after, measured

The same 8 feature tasks (`tasks/T1`–`T8`), done by two real coding agents under each condition. The checks in `checks/` count rule violations.

| Condition | What the agent gets |
|---|---|
| `none` | The app code and a short `CLAUDE.md` / `AGENTS.md` (what the service is, where the tests are). No standards. |
| `file` | The same file with **every standard pasted in** (the usual "memory file" approach). |
| `memory` | The same short file plus one paragraph saying the standards live in the shared Meko datapack. The agent is connected to its own freshly seeded datapack. Datapack layout `v1` loads knowledge-base documents only. |
| `memory` with `--datapack v2` | As above, plus one short Meko memory per standard and one line asking agents to search once per topic. Reported as "Shared Meko memory (v2)". |

Every run:
1. Copies `app/` into a fresh workspace under a random `/tmp/rbw-*` folder and commits it as the baseline.
2. Runs the agent headless (`claude -p`, `codex exec`) in a **bubblewrap sandbox** (`agents/lib.ts`). The sandbox shows only its own workspace in `/tmp`, an empty `~/cloud-work`, and private Claude/Codex session folders.
3. Gives the task prompt, which is identical in every condition and never mentions the standards, then runs `checks/` with the test suite against the baseline.
4. If there are violations, sends the same session the violations plus the full text of each broken rule. Up to 2 rework turns, with the same feedback in every condition.
5. Saves `T*-agent-condition.json` (scores per turn, token usage, every Meko call), a patch after every turn, the agent's raw log for every turn, and `outsidePaths`: any `/tmp` or `~/cloud-work` path in the logs that isn't the run's own workspace.

```bash
node --no-warnings bench/run.ts --run <id> --conditions none,file,memory --concurrency 5 --rework 2 [--datapack v2]
node --no-warnings bench/report.ts <id> [<id> ...] [--out bench/results/final]
node --no-warnings bench/rescore.ts <id>     # re-score saved patches with the current checks
```

## Run log

| Run | Conditions | Datapack | Code commit | Notes |
|---|---|---|---|---|
| `_discarded/smoke-1` | memory | v1 | before git | Pipeline smoke test (one task). Not used. |
| `_discarded/meko-2026-12-04` | none, memory | v1 | before git | **Contaminated** (no sandbox: Codex read sibling workspaces). Not used. See `_discarded/README.md`. |
| `_discarded/meko-2026-12-04b` | none, file, memory | v1 | 03559a3 | Stopped by a bug in the feedback step. Not used. |
| `meko-2026-12-04c` | none, file, memory | v1 | 05d55f5 | First clean run. `gitDirty` was true only because this run's own log file had just been created. |
| `meko-2026-12-04d` | memory | v2 | 971ce14 | v2 layout. `gitDirty` was true only because run c's result files were not yet committed. From commit f9ad12d, the flag ignores `bench/results` and `demo/output`. |

Later repeats are listed in `results/final/REPORT.md`, which pools every run used.

## Reading the numbers

- **Violations per run, first attempt:** what the agent produced before anyone said anything.
- **...excluding ADR-007:** the same figure without the "errors are problem+json" decision. The old `sendError` pattern is everywhere in the code base, so agents without the decision copy it, and one feature can add many calls.
- **Distinct rules broken per run:** how many different standards were broken, however many times each.
- **Rework turns / rules restated:** how many follow-up prompts were needed, and how many standards a person would have had to repeat.
- **Tokens:** from each CLI's own usage report. "Tokens saved" is Meko's own estimate, not our measurement.
