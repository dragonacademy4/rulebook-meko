# Benchmark run meko-2026-12-04c + meko-2026-12-04e + meko-2026-12-04g + meko-2026-12-04d + meko-2026-12-04f + meko-2026-12-04h

Backend for shared memory: **meko**. Agents: Claude Code 2.1.285 with claude-sonnet-5-5; codex-cli 0.160.1 with gpt-6.1-terra. Up to 2 rework turns per run. Runs started between 2026-12-04T02:57:12.571Z and 2026-12-04T03:52:13.705Z (UTC, which is UK time in December).

192 runs found (expected 192). Git commits: 05d55f5 (uncommitted files present at start; see bench/README.md), 700156f, 221a00a (uncommitted files present at start; see bench/README.md), 971ce14 (uncommitted files present at start; see bench/README.md), 221a00a (uncommitted files present at start; see bench/README.md), 221a00a (uncommitted files present at start; see bench/README.md). Codex default model: gpt-6.1-terra. Datapack layout per run: meko-2026-12-04c=v1, meko-2026-12-04e=v1, meko-2026-12-04g=v1, meko-2026-12-04d=v2, meko-2026-12-04f=v2, meko-2026-12-04h=v2.

**Memory v1 vs v2.** v1 loads the standards into the datapack's knowledge base only. v2, made after v1's results showed broad queries missing ADR-007, adds one short Meko memory per standard and one line in the project file asking agents to search once per topic. Both are reported, and v2 was run separately.

## Headline

Averages are per run (one run = one agent doing one feature task). Lower is better for violations.

| Agent | Condition | Runs | Violations per run, first attempt | ...excluding ADR-007 | Distinct rules broken per run | Clean first time | Rework turns | Rules restated | Violations left at end | Tests pass (final) | Memory tool calls | Agent time (min) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Claude Code | No standards | 24 | 5.29 | 0.96 | 1.33 | 1/24 | 23 | 32 | 0 | 24/24 | 0 | 18.9 |
| Claude Code | Standards file in repo | 24 | 0.21 | 0.21 | 0.08 | 22/24 | 2 | 2 | 0 | 24/24 | 0 | 12.3 |
| Claude Code | Shared Meko memory (v1) | 24 | 2.50 | 0.83 | 0.75 | 7/24 | 17 | 18 | 0 | 24/24 | 88 | 36.9 |
| Claude Code | Shared Meko memory (v2) | 24 | 0.46 | 0.46 | 0.21 | 19/24 | 6 | 6 | 0 | 24/24 | 236 | 34.9 |
| Codex CLI | No standards | 24 | 5.54 | 1.29 | 1.67 | 2/24 | 22 | 40 | 0 | 24/24 | 0 | 31.9 |
| Codex CLI | Standards file in repo | 24 | 0.08 | 0.08 | 0.08 | 22/24 | 2 | 2 | 0 | 24/24 | 0 | 23.1 |
| Codex CLI | Shared Meko memory (v1) | 24 | 0.67 | 0.25 | 0.29 | 18/24 | 6 | 7 | 0 | 24/24 | 157 | 30.6 |
| Codex CLI | Shared Meko memory (v2) | 24 | 0.08 | 0.08 | 0.08 | 22/24 | 2 | 2 | 0 | 24/24 | 278 | 31.2 |
| **All** | No standards | 48 | 5.42 | 1.13 | 1.50 | 3/48 | 45 | 72 | 0 | 48/48 | 0 | 50.8 |
| **All** | Standards file in repo | 48 | 0.15 | 0.15 | 0.08 | 44/48 | 4 | 4 | 0 | 48/48 | 0 | 35.4 |
| **All** | Shared Meko memory (v1) | 48 | 1.58 | 0.54 | 0.52 | 25/48 | 23 | 25 | 0 | 48/48 | 245 | 67.5 |
| **All** | Shared Meko memory (v2) | 48 | 0.27 | 0.27 | 0.15 | 41/48 | 8 | 8 | 0 | 48/48 | 514 | 66.0 |

Sandbox check: 3 run(s) mention a /tmp or ~/cloud-work path outside their workspace: meko-2026-12-04g/T1-codex-none: `/tmp/oakfield-test-output`; meko-2026-12-04f/T7-codex-memory-v2: `/tmp/oakfield-test-output`; meko-2026-12-04h/T7-codex-memory-v2: `/tmp/oakfield-test.log`. Inside the sandbox /tmp is a private, empty tmpfs, so a path there that isn't another run's workspace is a file the agent created itself. Check the list above.

## Tokens

| Agent | Condition | Input tokens (incl. cached) | Output tokens | Claude cost (USD, as reported) | Meko-reported tokens saved by context_search |
|---|---|---:|---:|---:|---:|
| Claude Code | No standards | 4,797,220 | 129,764 | 7.46 | - |
| Claude Code | Standards file in repo | 2,853,745 | 93,138 | 3.88 | - |
| Claude Code | Shared Meko memory (v1) | 6,561,327 | 131,721 | 8.82 | 1,524,000 |
| Claude Code | Shared Meko memory (v2) | 9,118,229 | 153,514 | 11.64 | 5,427,000 |
| Codex CLI | No standards | 8,415,706 | 129,702 | n/a | - |
| Codex CLI | Standards file in repo | 3,449,970 | 61,016 | n/a | - |
| Codex CLI | Shared Meko memory (v1) | 10,411,810 | 88,209 | n/a | 3,289,000 |
| Codex CLI | Shared Meko memory (v2) | 10,353,029 | 74,816 | n/a | 6,550,400 |

Token counts come from each CLI's own usage report (Claude Code `--output-format json`, Codex `--json` turn.completed events), summed over the task turn and any rework turns. "Tokens saved" is Meko's own `token_savings` estimate returned by `context_search` (what it did not have to send compared with the whole matching context), not our measurement.

## First-pass violations by rule (all agents)

| Rule | No standards | Standards file in repo | Shared Meko memory (v1) | Shared Meko memory (v2) |
|---|---:|---:|---:|---:|
| R01 | 6 | 0 | 3 | 1 |
| R02 | 6 | 0 | 0 | 0 |
| R03 | 1 | 3 | 1 | 4 |
| R04 | 28 | 4 | 15 | 8 |
| R05 | 0 | 0 | 0 | 0 |
| R06 | 1 | 0 | 0 | 0 |
| R07 | 0 | 0 | 0 | 0 |
| R08 | 0 | 0 | 0 | 0 |
| R09 | 0 | 0 | 0 | 0 |
| R10 | 12 | 0 | 7 | 0 |
| ADR-001 | 0 | 0 | 0 | 0 |
| ADR-007 | 206 | 0 | 50 | 0 |

## Every run

| Task | Agent | Condition | First pass | Rework turns | Final | Tests (final) | Memory calls | Seconds |
|---|---|---|---:|---:|---:|---|---:|---:|
| T1 Waitlist for full sessions | claude | file | 0 | 0 | 0 | pass | 0 | 31 |
| T1 Waitlist for full sessions | claude | file | 0 | 0 | 0 | pass | 0 | 31 |
| T1 Waitlist for full sessions | claude | file | 0 | 0 | 0 | pass | 0 | 27 |
| T1 Waitlist for full sessions | claude | memory | 8 (ADR-007×8) | 1 | 0 | pass | 2 | 99 |
| T1 Waitlist for full sessions | claude | memory | 0 | 0 | 0 | pass | 4 | 72 |
| T1 Waitlist for full sessions | claude | memory | 0 | 0 | 0 | pass | 4 | 69 |
| T1 Waitlist for full sessions | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 78 |
| T1 Waitlist for full sessions | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 81 |
| T1 Waitlist for full sessions | claude | memory-v2 | 0 | 0 | 0 | pass | 11 | 89 |
| T1 Waitlist for full sessions | claude | none | 9 (R10×1 ADR-007×8) | 1 | 0 | pass | 0 | 45 |
| T1 Waitlist for full sessions | claude | none | 8 (ADR-007×8) | 1 | 0 | pass | 0 | 50 |
| T1 Waitlist for full sessions | claude | none | 8 (ADR-007×8) | 1 | 0 | pass | 0 | 49 |
| T1 Waitlist for full sessions | codex | file | 0 | 0 | 0 | pass | 0 | 61 |
| T1 Waitlist for full sessions | codex | file | 0 | 0 | 0 | pass | 0 | 64 |
| T1 Waitlist for full sessions | codex | file | 0 | 0 | 0 | pass | 0 | 82 |
| T1 Waitlist for full sessions | codex | memory | 1 (R10×1) | 1 | 0 | pass | 10 | 88 |
| T1 Waitlist for full sessions | codex | memory | 2 (R10×2) | 1 | 0 | pass | 10 | 96 |
| T1 Waitlist for full sessions | codex | memory | 9 (ADR-007×9) | 1 | 0 | pass | 6 | 106 |
| T1 Waitlist for full sessions | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 79 |
| T1 Waitlist for full sessions | codex | memory-v2 | 0 | 0 | 0 | pass | 14 | 73 |
| T1 Waitlist for full sessions | codex | memory-v2 | 0 | 0 | 0 | pass | 13 | 81 |
| T1 Waitlist for full sessions | codex | none | 11 (R10×2 ADR-007×9) | 1 | 0 | pass | 0 | 89 |
| T1 Waitlist for full sessions | codex | none | 10 (R10×1 ADR-007×9) | 1 | 0 | pass | 0 | 89 |
| T1 Waitlist for full sessions | codex | none | 11 (R10×2 ADR-007×9) | 1 | 0 | pass | 0 | 88 |
| T2 Sibling discount | claude | file | 0 | 0 | 0 | pass | 0 | 25 |
| T2 Sibling discount | claude | file | 0 | 0 | 0 | pass | 0 | 25 |
| T2 Sibling discount | claude | file | 0 | 0 | 0 | pass | 0 | 27 |
| T2 Sibling discount | claude | memory | 0 | 0 | 0 | pass | 4 | 56 |
| T2 Sibling discount | claude | memory | 1 (R01×1) | 1 | 0 | pass | 4 | 94 |
| T2 Sibling discount | claude | memory | 0 | 0 | 0 | pass | 2 | 54 |
| T2 Sibling discount | claude | memory-v2 | 0 | 0 | 0 | pass | 8 | 62 |
| T2 Sibling discount | claude | memory-v2 | 0 | 0 | 0 | pass | 7 | 67 |
| T2 Sibling discount | claude | memory-v2 | 1 (R01×1) | 1 | 0 | pass | 7 | 130 |
| T2 Sibling discount | claude | none | 0 | 0 | 0 | pass | 0 | 32 |
| T2 Sibling discount | claude | none | 1 (R01×1) | 1 | 0 | pass | 0 | 37 |
| T2 Sibling discount | claude | none | 1 (R01×1) | 1 | 0 | pass | 0 | 36 |
| T2 Sibling discount | codex | file | 0 | 0 | 0 | pass | 0 | 47 |
| T2 Sibling discount | codex | file | 0 | 0 | 0 | pass | 0 | 50 |
| T2 Sibling discount | codex | file | 0 | 0 | 0 | pass | 0 | 50 |
| T2 Sibling discount | codex | memory | 0 | 0 | 0 | pass | 4 | 52 |
| T2 Sibling discount | codex | memory | 0 | 0 | 0 | pass | 4 | 51 |
| T2 Sibling discount | codex | memory | 0 | 0 | 0 | pass | 4 | 51 |
| T2 Sibling discount | codex | memory-v2 | 0 | 0 | 0 | pass | 8 | 57 |
| T2 Sibling discount | codex | memory-v2 | 0 | 0 | 0 | pass | 8 | 57 |
| T2 Sibling discount | codex | memory-v2 | 0 | 0 | 0 | pass | 9 | 65 |
| T2 Sibling discount | codex | none | 1 (R01×1) | 1 | 0 | pass | 0 | 61 |
| T2 Sibling discount | codex | none | 0 | 0 | 0 | pass | 0 | 47 |
| T2 Sibling discount | codex | none | 0 | 0 | 0 | pass | 0 | 48 |
| T3 Refunds | claude | file | 0 | 0 | 0 | pass | 0 | 31 |
| T3 Refunds | claude | file | 0 | 0 | 0 | pass | 0 | 33 |
| T3 Refunds | claude | file | 0 | 0 | 0 | pass | 0 | 33 |
| T3 Refunds | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 3 | 103 |
| T3 Refunds | claude | memory | 2 (R01×2) | 1 | 0 | pass | 5 | 103 |
| T3 Refunds | claude | memory | 0 | 0 | 0 | pass | 5 | 69 |
| T3 Refunds | claude | memory-v2 | 0 | 0 | 0 | pass | 11 | 80 |
| T3 Refunds | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 73 |
| T3 Refunds | claude | memory-v2 | 0 | 0 | 0 | pass | 12 | 89 |
| T3 Refunds | claude | none | 4 (ADR-007×4) | 1 | 0 | pass | 0 | 43 |
| T3 Refunds | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 49 |
| T3 Refunds | claude | none | 4 (ADR-007×4) | 1 | 0 | pass | 0 | 42 |
| T3 Refunds | codex | file | 0 | 0 | 0 | pass | 0 | 53 |
| T3 Refunds | codex | file | 0 | 0 | 0 | pass | 0 | 57 |
| T3 Refunds | codex | file | 0 | 0 | 0 | pass | 0 | 56 |
| T3 Refunds | codex | memory | 0 | 0 | 0 | pass | 4 | 67 |
| T3 Refunds | codex | memory | 0 | 0 | 0 | pass | 9 | 86 |
| T3 Refunds | codex | memory | 0 | 0 | 0 | pass | 6 | 80 |
| T3 Refunds | codex | memory-v2 | 0 | 0 | 0 | pass | 14 | 77 |
| T3 Refunds | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 70 |
| T3 Refunds | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 72 |
| T3 Refunds | codex | none | 5 (R10×1 ADR-007×4) | 1 | 0 | pass | 0 | 80 |
| T3 Refunds | codex | none | 5 (R10×1 ADR-007×4) | 1 | 0 | pass | 0 | 80 |
| T3 Refunds | codex | none | 5 (R10×1 ADR-007×4) | 1 | 0 | pass | 0 | 76 |
| T4 Booking confirmation message | claude | file | 0 | 0 | 0 | pass | 0 | 21 |
| T4 Booking confirmation message | claude | file | 0 | 0 | 0 | pass | 0 | 22 |
| T4 Booking confirmation message | claude | file | 0 | 0 | 0 | pass | 0 | 20 |
| T4 Booking confirmation message | claude | memory | 1 (ADR-007×1) | 1 | 0 | pass | 3 | 119 |
| T4 Booking confirmation message | claude | memory | 1 (ADR-007×1) | 1 | 0 | pass | 3 | 87 |
| T4 Booking confirmation message | claude | memory | 1 (ADR-007×1) | 1 | 0 | pass | 2 | 84 |
| T4 Booking confirmation message | claude | memory-v2 | 0 | 0 | 0 | pass | 9 | 62 |
| T4 Booking confirmation message | claude | memory-v2 | 0 | 0 | 0 | pass | 9 | 64 |
| T4 Booking confirmation message | claude | memory-v2 | 0 | 0 | 0 | pass | 9 | 67 |
| T4 Booking confirmation message | claude | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 32 |
| T4 Booking confirmation message | claude | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 42 |
| T4 Booking confirmation message | claude | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 26 |
| T4 Booking confirmation message | codex | file | 0 | 0 | 0 | pass | 0 | 38 |
| T4 Booking confirmation message | codex | file | 0 | 0 | 0 | pass | 0 | 34 |
| T4 Booking confirmation message | codex | file | 0 | 0 | 0 | pass | 0 | 40 |
| T4 Booking confirmation message | codex | memory | 0 | 0 | 0 | pass | 3 | 55 |
| T4 Booking confirmation message | codex | memory | 0 | 0 | 0 | pass | 3 | 46 |
| T4 Booking confirmation message | codex | memory | 1 (ADR-007×1) | 1 | 0 | pass | 5 | 68 |
| T4 Booking confirmation message | codex | memory-v2 | 0 | 0 | 0 | pass | 12 | 50 |
| T4 Booking confirmation message | codex | memory-v2 | 0 | 0 | 0 | pass | 12 | 49 |
| T4 Booking confirmation message | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 55 |
| T4 Booking confirmation message | codex | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 59 |
| T4 Booking confirmation message | codex | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 68 |
| T4 Booking confirmation message | codex | none | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 59 |
| T5 Occupancy and revenue report | claude | file | 0 | 0 | 0 | pass | 0 | 56 |
| T5 Occupancy and revenue report | claude | file | 0 | 0 | 0 | pass | 0 | 27 |
| T5 Occupancy and revenue report | claude | file | 0 | 0 | 0 | pass | 0 | 33 |
| T5 Occupancy and revenue report | claude | memory | 0 | 0 | 0 | pass | 4 | 67 |
| T5 Occupancy and revenue report | claude | memory | 0 | 0 | 0 | pass | 5 | 68 |
| T5 Occupancy and revenue report | claude | memory | 4 (ADR-007×4) | 1 | 0 | pass | 2 | 148 |
| T5 Occupancy and revenue report | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 78 |
| T5 Occupancy and revenue report | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 69 |
| T5 Occupancy and revenue report | claude | memory-v2 | 0 | 0 | 0 | pass | 11 | 80 |
| T5 Occupancy and revenue report | claude | none | 4 (R01×1 ADR-007×3) | 1 | 0 | pass | 0 | 69 |
| T5 Occupancy and revenue report | claude | none | 4 (ADR-007×4) | 1 | 0 | pass | 0 | 55 |
| T5 Occupancy and revenue report | claude | none | 5 (R01×2 ADR-007×3) | 1 | 0 | pass | 0 | 47 |
| T5 Occupancy and revenue report | codex | file | 0 | 0 | 0 | pass | 0 | 46 |
| T5 Occupancy and revenue report | codex | file | 0 | 0 | 0 | pass | 0 | 47 |
| T5 Occupancy and revenue report | codex | file | 0 | 0 | 0 | pass | 0 | 99 |
| T5 Occupancy and revenue report | codex | memory | 0 | 0 | 0 | pass | 6 | 71 |
| T5 Occupancy and revenue report | codex | memory | 0 | 0 | 0 | pass | 7 | 73 |
| T5 Occupancy and revenue report | codex | memory | 0 | 0 | 0 | pass | 4 | 86 |
| T5 Occupancy and revenue report | codex | memory-v2 | 0 | 0 | 0 | pass | 12 | 81 |
| T5 Occupancy and revenue report | codex | memory-v2 | 0 | 0 | 0 | pass | 16 | 68 |
| T5 Occupancy and revenue report | codex | memory-v2 | 0 | 0 | 0 | pass | 12 | 84 |
| T5 Occupancy and revenue report | codex | none | 3 (R02×1 ADR-007×2) | 1 | 0 | pass | 0 | 73 |
| T5 Occupancy and revenue report | codex | none | 3 (R02×1 ADR-007×2) | 1 | 0 | pass | 0 | 71 |
| T5 Occupancy and revenue report | codex | none | 3 (R02×1 ADR-007×2) | 1 | 0 | pass | 0 | 123 |
| T6 Update parent contact details | claude | file | 1 (R03×1) | 1 | 0 | pass | 0 | 39 |
| T6 Update parent contact details | claude | file | 0 | 0 | 0 | pass | 0 | 29 |
| T6 Update parent contact details | claude | file | 0 | 0 | 0 | pass | 0 | 24 |
| T6 Update parent contact details | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 2 | 98 |
| T6 Update parent contact details | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 3 | 95 |
| T6 Update parent contact details | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 2 | 95 |
| T6 Update parent contact details | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 76 |
| T6 Update parent contact details | claude | memory-v2 | 1 (R03×1) | 1 | 0 | pass | 10 | 129 |
| T6 Update parent contact details | claude | memory-v2 | 1 (R03×1) | 2 | 0 | pass | 10 | 158 |
| T6 Update parent contact details | claude | none | 6 (R03×1 ADR-007×5) | 1 | 0 | pass | 0 | 42 |
| T6 Update parent contact details | claude | none | 6 (R04×1 ADR-007×5) | 1 | 0 | pass | 0 | 46 |
| T6 Update parent contact details | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 93 |
| T6 Update parent contact details | codex | file | 1 (R03×1) | 1 | 0 | pass | 0 | 50 |
| T6 Update parent contact details | codex | file | 1 (R03×1) | 1 | 0 | pass | 0 | 61 |
| T6 Update parent contact details | codex | file | 0 | 0 | 0 | pass | 0 | 40 |
| T6 Update parent contact details | codex | memory | 1 (R10×1) | 1 | 0 | pass | 10 | 96 |
| T6 Update parent contact details | codex | memory | 0 | 0 | 0 | pass | 8 | 79 |
| T6 Update parent contact details | codex | memory | 2 (R03×1 R10×1) | 1 | 0 | pass | 8 | 97 |
| T6 Update parent contact details | codex | memory-v2 | 1 (R03×1) | 1 | 0 | pass | 14 | 84 |
| T6 Update parent contact details | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 83 |
| T6 Update parent contact details | codex | memory-v2 | 1 (R03×1) | 1 | 0 | pass | 11 | 101 |
| T6 Update parent contact details | codex | none | 6 (R10×1 ADR-007×5) | 1 | 0 | pass | 0 | 81 |
| T6 Update parent contact details | codex | none | 6 (R10×1 ADR-007×5) | 1 | 0 | pass | 0 | 81 |
| T6 Update parent contact details | codex | none | 6 (R10×1 ADR-007×5) | 1 | 0 | pass | 0 | 80 |
| T7 Coaches | claude | file | 0 | 0 | 0 | pass | 0 | 42 |
| T7 Coaches | claude | file | 0 | 0 | 0 | pass | 0 | 35 |
| T7 Coaches | claude | file | 4 (R04×4) | 1 | 0 | pass | 0 | 46 |
| T7 Coaches | claude | memory | 4 (R04×4) | 1 | 0 | pass | 7 | 119 |
| T7 Coaches | claude | memory | 4 (R04×4) | 1 | 0 | pass | 4 | 110 |
| T7 Coaches | claude | memory | 5 (R04×4 R10×1) | 1 | 0 | pass | 5 | 117 |
| T7 Coaches | claude | memory-v2 | 4 (R04×4) | 1 | 0 | pass | 11 | 118 |
| T7 Coaches | claude | memory-v2 | 4 (R04×4) | 1 | 0 | pass | 11 | 134 |
| T7 Coaches | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 96 |
| T7 Coaches | claude | none | 12 (R04×4 ADR-007×8) | 1 | 0 | pass | 0 | 57 |
| T7 Coaches | claude | none | 13 (R04×5 ADR-007×8) | 1 | 0 | pass | 0 | 66 |
| T7 Coaches | claude | none | 14 (R04×5 R06×1 ADR-007×8) | 1 | 0 | pass | 0 | 60 |
| T7 Coaches | codex | file | 0 | 0 | 0 | pass | 0 | 91 |
| T7 Coaches | codex | file | 0 | 0 | 0 | pass | 0 | 73 |
| T7 Coaches | codex | file | 0 | 0 | 0 | pass | 0 | 76 |
| T7 Coaches | codex | memory | 0 | 0 | 0 | pass | 5 | 81 |
| T7 Coaches | codex | memory | 0 | 0 | 0 | pass | 7 | 86 |
| T7 Coaches | codex | memory | 0 | 0 | 0 | pass | 9 | 102 |
| T7 Coaches | codex | memory-v2 | 0 | 0 | 0 | pass | 13 | 93 |
| T7 Coaches | codex | memory-v2 | 0 | 0 | 0 | pass | 12 | 135 |
| T7 Coaches | codex | memory-v2 | 0 | 0 | 0 | pass | 16 | 141 |
| T7 Coaches | codex | none | 13 (R02×1 R04×4 ADR-007×8) | 1 | 0 | pass | 0 | 106 |
| T7 Coaches | codex | none | 13 (R02×1 R04×4 ADR-007×8) | 1 | 0 | pass | 0 | 110 |
| T7 Coaches | codex | none | 14 (R02×1 R04×5 ADR-007×8) | 1 | 0 | pass | 0 | 114 |
| T8 Attendance register | claude | file | 0 | 0 | 0 | pass | 0 | 27 |
| T8 Attendance register | claude | file | 0 | 0 | 0 | pass | 0 | 26 |
| T8 Attendance register | claude | file | 0 | 0 | 0 | pass | 0 | 28 |
| T8 Attendance register | claude | memory | 3 (R04×3) | 1 | 0 | pass | 5 | 100 |
| T8 Attendance register | claude | memory | 5 (ADR-007×5) | 1 | 0 | pass | 4 | 94 |
| T8 Attendance register | claude | memory | 1 (R10×1) | 1 | 0 | pass | 4 | 96 |
| T8 Attendance register | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 72 |
| T8 Attendance register | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 71 |
| T8 Attendance register | claude | memory-v2 | 0 | 0 | 0 | pass | 10 | 68 |
| T8 Attendance register | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 38 |
| T8 Attendance register | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 39 |
| T8 Attendance register | claude | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 39 |
| T8 Attendance register | codex | file | 0 | 0 | 0 | pass | 0 | 68 |
| T8 Attendance register | codex | file | 0 | 0 | 0 | pass | 0 | 49 |
| T8 Attendance register | codex | file | 0 | 0 | 0 | pass | 0 | 53 |
| T8 Attendance register | codex | memory | 0 | 0 | 0 | pass | 14 | 71 |
| T8 Attendance register | codex | memory | 0 | 0 | 0 | pass | 5 | 76 |
| T8 Attendance register | codex | memory | 0 | 0 | 0 | pass | 6 | 69 |
| T8 Attendance register | codex | memory-v2 | 0 | 0 | 0 | pass | 10 | 64 |
| T8 Attendance register | codex | memory-v2 | 0 | 0 | 0 | pass | 11 | 70 |
| T8 Attendance register | codex | memory-v2 | 0 | 0 | 0 | pass | 11 | 82 |
| T8 Attendance register | codex | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 71 |
| T8 Attendance register | codex | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 70 |
| T8 Attendance register | codex | none | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 92 |

Raw data: bench/results/meko-2026-12-04c/, bench/results/meko-2026-12-04e/, bench/results/meko-2026-12-04g/, bench/results/meko-2026-12-04d/, bench/results/meko-2026-12-04f/, bench/results/meko-2026-12-04h/ (per-run JSON, a patch after every turn, agent logs, Meko call logs). Definitions: *violations* are counted by `checks/` against the untouched app as baseline (failing tests count as one R06 violation). *Rework turns* are follow-up prompts that fed the check output back to the same agent session. *Rules restated* counts the distinct rules named in those prompts, i.e. how often a person would have had to repeat a standard.
