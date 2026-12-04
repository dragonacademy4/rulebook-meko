# demo/: learn once, and design to merge

Both scripts run real agents against real Meko (local open-source release) and write everything they see into `output/<script>-<time>/`. That covers the transcript, every Meko call (`memory-log.jsonl`), the agents' raw logs, patches and `summary.json`.

## `learn-once.ts`

1. A Meko datapack is seeded with the standards **minus ADR-007**.
2. **Claude Code** builds "cancel a booking". In the prompt, the tech lead announces a new decision: errors become problem+json via `sendProblem`. Claude saves it with `memory_add`.
3. The lead approves it: `memory_promote` moves it into the knowledge base.
4. **Codex CLI** starts a fresh session on an unrelated feature (a waitlist). Errors are never mentioned. We check whether its Meko searches returned the decision and whether its code follows it.
5. **Control:** the same Codex task against a datapack that never learned the decision.

PASS means: Claude saved the decision, Codex's search returned it, Codex's new code uses `sendProblem`, and it adds no new `sendError` calls.

| Run | Sandbox | Result | Codex (learned) | Control (not learned) |
|---|---|---|---|---|
| `learn-once-2026-12-04T02-34-15` | no (before the sandbox existed) | PASS | `sendProblem` ×10, new `sendError` 0 | `sendProblem` 0, new `sendError` 8 |
| `learn-once-2026-12-04T02-59-32` | yes | PASS | `sendProblem` ×9, new `sendError` 0, 0 violations | `sendProblem` 0, new `sendError` 9 |
| `learn-once-2026-12-04T03-04-54` | yes | PASS | `sendProblem` ×9, new `sendError` 0 | not run (`--skip-control`) |
| `learn-once-2026-12-04T03-10-25` | yes | PASS | `sendProblem` ×9, new `sendError` 0 | not run (`--skip-control`) |

| `learn-once-2026-12-04T04-56-09` | yes | PASS | **Offline stand-in backend** (`--backend local`, SQLite, not Meko): `sendProblem` ×10, new `sendError` 0, 0 violations | `sendProblem` 0, new `sendError` 8 |

Sandboxed on Meko: 3 of 3 PASS. The offline stand-in also passed. An earlier offline run at 04:53 failed because of a harness bug, not the agents: the sandbox hid the SQLite file, so no memory calls happened. It was fixed in `agents/lib.ts`, and that run was not kept. In two of the runs, Codex's code broke one or two *other* standards (for example R10's ID-prefix list); the summary shows them.

## `lifecycle.ts`

Design note (Claude Code), then implementation (Codex CLI), then `checks/` and tests, then review (Claude Code, fresh session, verdict as JSON), then fixes (Codex, same session), then a **merge gate**. The gate merges only if the reviewer approves, there are 0 violations and the tests pass. The whole run is also recorded in the datapack as one Meko conversation: each step is a message with `reasoning` and `plan`, plus artifacts for the design note, reviews and log.

Each row comes from that run's `summary.json`:

| Run | Sandbox | Fix-round cap | Outcome |
|---|---|---|---|
| `lifecycle-2026-12-04T02-38-27` | no | 2 | Merged first time: 0 violations, reviewer approved. Trace not yet recorded in this version. |
| `lifecycle-2026-12-04T02-43-40` | no | 2 | Merged after 2 fix rounds. The reviewer caught that changed handlers still used the deprecated `sendError`, an ADR-007 subtlety the static checks don't see. Codex saved the review decision to Meko on its own. |
| `lifecycle-2026-12-04T03-13-43` | yes | 2 | **Not merged.** Checks were clean, but after 2 fix rounds the reviewer still had valid ADR-007 comments on other changed handlers, so the gate refused the merge. |
| `lifecycle-2026-12-04T04-09-19` | yes | 3 | **Merged** after 2 fix rounds. Round 0: 1 check violation (the reviewer approved, but the gate needs clean checks). Round 1: checks clean, reviewer asked for 2 changes. Round 2: approved, merged. Meko trace conversation recorded; `datapack_metrics` context efficiency 88%. |

Totals: 4 runs, 3 merged (1 of them sandboxed), 1 refused by the gate.
