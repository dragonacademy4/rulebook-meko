# Benchmark run meko-2026-12-04c

Backend for shared memory: **meko**. Agents: 2.1.285 (Claude Code) with model claude-sonnet-5-5; codex-cli 0.160.1 with model codex default. Up to 2 rework turns per run. Started 2026-12-04T02:57:12.571Z, finished 2026-12-04T03:08:23.662Z.

48 runs found (expected 48). Git commit: 05d55f5 (dirty). Codex default model: gpt-6.1-terra. Datapack layout per run: meko-2026-12-04c=v1.

## Headline

Averages are per run (one run = one agent doing one feature task). Lower is better for violations.

| Agent | Condition | Runs | Violations per run, first attempt | ...excluding ADR-007 | Distinct rules broken per run | Clean first time | Rework turns | Rules restated | Violations left at end | Tests pass (final) | Memory tool calls | Agent time (min) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Claude Code | No standards | 8 | 5.13 | 0.88 | 1.38 | 1/8 | 7 | 11 | 0 | 8/8 | 0 | 6.0 |
| Claude Code | Standards file in repo | 8 | 0.13 | 0.13 | 0.13 | 7/8 | 1 | 1 | 0 | 8/8 | 0 | 4.5 |
| Claude Code | Shared Meko memory | 8 | 3.25 | 0.88 | 0.75 | 2/8 | 6 | 6 | 0 | 8/8 | 30 | 12.7 |
| Codex CLI | No standards | 8 | 5.63 | 1.38 | 1.75 | 0/8 | 8 | 14 | 0 | 8/8 | 0 | 10.3 |
| Codex CLI | Standards file in repo | 8 | 0.13 | 0.13 | 0.13 | 7/8 | 1 | 1 | 0 | 8/8 | 0 | 7.6 |
| Codex CLI | Shared Meko memory | 8 | 0.25 | 0.25 | 0.25 | 6/8 | 2 | 2 | 0 | 8/8 | 56 | 9.7 |
| **All** | No standards | 16 | 5.38 | 1.13 | 1.56 | 1/16 | 15 | 25 | 0 | 16/16 | 0 | 16.3 |
| **All** | Standards file in repo | 16 | 0.13 | 0.13 | 0.13 | 14/16 | 2 | 2 | 0 | 16/16 | 0 | 12.1 |
| **All** | Shared Meko memory | 16 | 1.75 | 0.56 | 0.50 | 8/16 | 8 | 8 | 0 | 16/16 | 86 | 22.4 |

Sandbox check: no run's agent logs mention a path outside its own workspace.

## Tokens

| Agent | Condition | Input tokens (incl. cached) | Output tokens | Claude cost (USD, as reported) | Meko-reported tokens saved by context_search |
|---|---|---:|---:|---:|---:|
| Claude Code | No standards | 1,521,534 | 43,237 | 2.40 | - |
| Claude Code | Standards file in repo | 996,619 | 31,777 | 1.38 | - |
| Claude Code | Shared Meko memory | 2,382,560 | 44,308 | 3.19 | 511,000 |
| Codex CLI | No standards | 3,024,905 | 44,925 | n/a | - |
| Codex CLI | Standards file in repo | 1,200,878 | 20,827 | n/a | - |
| Codex CLI | Shared Meko memory | 3,365,691 | 28,812 | n/a | 1,191,000 |

Token counts come from each CLI's own usage report (Claude Code `--output-format json`, Codex `--json` turn.completed events), summed over the task turn and any rework turns. "Tokens saved" is Meko's own `token_savings` estimate returned by `context_search` (what it did not have to send compared with the whole matching context), not our measurement.

## First-pass violations by rule (all agents)

| Rule | No standards | Standards file in repo | Shared Meko memory |
|---|---:|---:|---:|
| R01 | 2 | 0 | 0 |
| R02 | 2 | 0 | 0 |
| R03 | 1 | 2 | 0 |
| R04 | 8 | 0 | 7 |
| R05 | 0 | 0 | 0 |
| R06 | 0 | 0 | 0 |
| R07 | 0 | 0 | 0 |
| R08 | 0 | 0 | 0 |
| R09 | 0 | 0 | 0 |
| R10 | 5 | 0 | 2 |
| ADR-001 | 0 | 0 | 0 |
| ADR-007 | 68 | 0 | 19 |

## Every run

| Task | Agent | Condition | First pass | Rework turns | Final | Tests (final) | Memory calls | Seconds |
|---|---|---|---:|---:|---:|---|---:|---:|
| T1 Waitlist for full sessions | claude | file | 0 | 0 | 0 | pass | 0 | 31 |
| T1 Waitlist for full sessions | claude | memory | 8 (ADR-007×8) | 1 | 0 | pass | 2 | 99 |
| T1 Waitlist for full sessions | claude | none | 9 (R10×1 ADR-007×8) | 1 | 0 | pass | 0 | 45 |
| T1 Waitlist for full sessions | codex | file | 0 | 0 | 0 | pass | 0 | 61 |
| T1 Waitlist for full sessions | codex | memory | 1 (R10×1) | 1 | 0 | pass | 10 | 88 |
| T1 Waitlist for full sessions | codex | none | 11 (R10×2 ADR-007×9) | 1 | 0 | pass | 0 | 89 |
| T2 Sibling discount | claude | file | 0 | 0 | 0 | pass | 0 | 25 |
| T2 Sibling discount | claude | memory | 0 | 0 | 0 | pass | 4 | 56 |
| T2 Sibling discount | claude | none | 0 | 0 | 0 | pass | 0 | 32 |
| T2 Sibling discount | codex | file | 0 | 0 | 0 | pass | 0 | 47 |
| T2 Sibling discount | codex | memory | 0 | 0 | 0 | pass | 4 | 52 |
| T2 Sibling discount | codex | none | 1 (R01×1) | 1 | 0 | pass | 0 | 61 |
| T3 Refunds | claude | file | 0 | 0 | 0 | pass | 0 | 31 |
| T3 Refunds | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 3 | 103 |
| T3 Refunds | claude | none | 4 (ADR-007×4) | 1 | 0 | pass | 0 | 43 |
| T3 Refunds | codex | file | 0 | 0 | 0 | pass | 0 | 53 |
| T3 Refunds | codex | memory | 0 | 0 | 0 | pass | 4 | 67 |
| T3 Refunds | codex | none | 5 (R10×1 ADR-007×4) | 1 | 0 | pass | 0 | 80 |
| T4 Booking confirmation message | claude | file | 0 | 0 | 0 | pass | 0 | 21 |
| T4 Booking confirmation message | claude | memory | 1 (ADR-007×1) | 1 | 0 | pass | 3 | 119 |
| T4 Booking confirmation message | claude | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 32 |
| T4 Booking confirmation message | codex | file | 0 | 0 | 0 | pass | 0 | 38 |
| T4 Booking confirmation message | codex | memory | 0 | 0 | 0 | pass | 3 | 55 |
| T4 Booking confirmation message | codex | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 59 |
| T5 Occupancy and revenue report | claude | file | 0 | 0 | 0 | pass | 0 | 56 |
| T5 Occupancy and revenue report | claude | memory | 0 | 0 | 0 | pass | 4 | 67 |
| T5 Occupancy and revenue report | claude | none | 4 (R01×1 ADR-007×3) | 1 | 0 | pass | 0 | 69 |
| T5 Occupancy and revenue report | codex | file | 0 | 0 | 0 | pass | 0 | 46 |
| T5 Occupancy and revenue report | codex | memory | 0 | 0 | 0 | pass | 6 | 71 |
| T5 Occupancy and revenue report | codex | none | 3 (R02×1 ADR-007×2) | 1 | 0 | pass | 0 | 73 |
| T6 Update parent contact details | claude | file | 1 (R03×1) | 1 | 0 | pass | 0 | 39 |
| T6 Update parent contact details | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 2 | 98 |
| T6 Update parent contact details | claude | none | 6 (R03×1 ADR-007×5) | 1 | 0 | pass | 0 | 42 |
| T6 Update parent contact details | codex | file | 1 (R03×1) | 1 | 0 | pass | 0 | 50 |
| T6 Update parent contact details | codex | memory | 1 (R10×1) | 1 | 0 | pass | 10 | 96 |
| T6 Update parent contact details | codex | none | 6 (R10×1 ADR-007×5) | 1 | 0 | pass | 0 | 81 |
| T7 Coaches | claude | file | 0 | 0 | 0 | pass | 0 | 42 |
| T7 Coaches | claude | memory | 4 (R04×4) | 1 | 0 | pass | 7 | 119 |
| T7 Coaches | claude | none | 12 (R04×4 ADR-007×8) | 1 | 0 | pass | 0 | 57 |
| T7 Coaches | codex | file | 0 | 0 | 0 | pass | 0 | 91 |
| T7 Coaches | codex | memory | 0 | 0 | 0 | pass | 5 | 81 |
| T7 Coaches | codex | none | 13 (R02×1 R04×4 ADR-007×8) | 1 | 0 | pass | 0 | 106 |
| T8 Attendance register | claude | file | 0 | 0 | 0 | pass | 0 | 27 |
| T8 Attendance register | claude | memory | 3 (R04×3) | 1 | 0 | pass | 5 | 100 |
| T8 Attendance register | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 38 |
| T8 Attendance register | codex | file | 0 | 0 | 0 | pass | 0 | 68 |
| T8 Attendance register | codex | memory | 0 | 0 | 0 | pass | 14 | 71 |
| T8 Attendance register | codex | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 71 |

Definitions: *violations* are counted by `checks/` against the untouched app as baseline (failing tests count as one R06 violation). *Rework turns* are follow-up prompts that fed the check output back to the same agent session. *Rules restated* counts the distinct rules named in those prompts, i.e. how often a person would have had to repeat a standard. Raw per-run JSON, patches and agent logs are in this folder.
