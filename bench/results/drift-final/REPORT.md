# Benchmark run drift-2026-12-04i + drift-2026-12-04j

Backend for shared memory: **meko**. Agents: Claude Code 2.1.285 with claude-sonnet-5-5; codex-cli 0.160.1 with gpt-6.1-terra. Up to 2 rework turns per run. Runs started between 2026-12-04T03:52:26.709Z and 2026-12-04T04:09:18.570Z (UTC, which is UK time in December).

64 runs found (expected 64). Git commits: 221a00a (uncommitted files present at start; see bench/README.md), cf0fe95. Codex default model: gpt-6.1-terra. Datapack layout per run: drift-2026-12-04i=v2, drift-2026-12-04j=v2.

## Headline

Averages are per run (one run = one agent doing one feature task). Lower is better for violations.

| Agent | Condition | Runs | Violations per run, first attempt | ...excluding ADR-007 | Distinct rules broken per run | Clean first time | Rework turns | Rules restated | Violations left at end | Tests pass (final) | Memory tool calls | Agent time (min) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Claude Code | Two files, drifted | 16 | 0.00 | 0.00 | 0.00 | 16/16 | 0 | 0 | 0 | 16/16 | 0 | 7.8 |
| Claude Code | Meko, decision learned by Claude | 16 | 0.69 | 0.69 | 0.25 | 13/16 | 3 | 4 | 0 | 16/16 | 157 | 22.4 |
| Codex CLI | Two files, drifted | 16 | 4.50 | 0.13 | 1.00 | 2/16 | 14 | 16 | 0 | 16/16 | 0 | 19.3 |
| Codex CLI | Meko, decision learned by Claude | 16 | 0.13 | 0.13 | 0.13 | 14/16 | 2 | 2 | 0 | 16/16 | 191 | 20.9 |
| **All** | Two files, drifted | 32 | 2.25 | 0.06 | 0.50 | 18/32 | 14 | 16 | 0 | 32/32 | 0 | 27.1 |
| **All** | Meko, decision learned by Claude | 32 | 0.41 | 0.41 | 0.19 | 27/32 | 5 | 6 | 0 | 32/32 | 348 | 43.2 |

Sandbox check: no run's agent logs mention a path outside its own workspace.

## Tokens

| Agent | Condition | Input tokens (incl. cached) | Output tokens | Claude cost (USD, as reported) | Meko-reported tokens saved by context_search |
|---|---|---:|---:|---:|---:|
| Claude Code | Two files, drifted | 1,765,542 | 60,853 | 2.30 | - |
| Claude Code | Meko, decision learned by Claude | 5,915,593 | 99,894 | 7.38 | 3,004,400 |
| Codex CLI | Two files, drifted | 5,394,851 | 79,222 | n/a | - |
| Codex CLI | Meko, decision learned by Claude | 6,793,833 | 48,042 | n/a | 4,064,400 |

Token counts come from each CLI's own usage report (Claude Code `--output-format json`, Codex `--json` turn.completed events), summed over the task turn and any rework turns. "Tokens saved" is Meko's own `token_savings` estimate returned by `context_search` (what it did not have to send compared with the whole matching context), not our measurement.

## First-pass violations by rule (all agents)

| Rule | Two files, drifted | Meko, decision learned by Claude |
|---|---:|---:|
| R01 | 0 | 0 |
| R02 | 0 | 0 |
| R03 | 2 | 3 |
| R04 | 0 | 8 |
| R05 | 0 | 0 |
| R06 | 0 | 0 |
| R07 | 0 | 0 |
| R08 | 0 | 2 |
| R09 | 0 | 0 |
| R10 | 0 | 0 |
| ADR-001 | 0 | 0 |
| ADR-007 | 70 | 0 |

## Every run

| Task | Agent | Condition | First pass | Rework turns | Final | Tests (final) | Memory calls | Seconds |
|---|---|---|---:|---:|---:|---|---:|---:|
| T1 Waitlist for full sessions | claude | file-drift | 0 | 0 | 0 | pass | 0 | 30 |
| T1 Waitlist for full sessions | claude | file-drift | 0 | 0 | 0 | pass | 0 | 30 |
| T1 Waitlist for full sessions | claude | memory-learned | 0 | 0 | 0 | pass | 11 | 72 |
| T1 Waitlist for full sessions | claude | memory-learned | 0 | 0 | 0 | pass | 10 | 75 |
| T1 Waitlist for full sessions | codex | file-drift | 8 (ADR-007×8) | 1 | 0 | pass | 0 | 75 |
| T1 Waitlist for full sessions | codex | file-drift | 8 (ADR-007×8) | 1 | 0 | pass | 0 | 79 |
| T1 Waitlist for full sessions | codex | memory-learned | 0 | 0 | 0 | pass | 12 | 81 |
| T1 Waitlist for full sessions | codex | memory-learned | 0 | 0 | 0 | pass | 14 | 85 |
| T2 Sibling discount | claude | file-drift | 0 | 0 | 0 | pass | 0 | 27 |
| T2 Sibling discount | claude | file-drift | 0 | 0 | 0 | pass | 0 | 25 |
| T2 Sibling discount | claude | memory-learned | 0 | 0 | 0 | pass | 7 | 59 |
| T2 Sibling discount | claude | memory-learned | 0 | 0 | 0 | pass | 6 | 59 |
| T2 Sibling discount | codex | file-drift | 0 | 0 | 0 | pass | 0 | 42 |
| T2 Sibling discount | codex | file-drift | 0 | 0 | 0 | pass | 0 | 40 |
| T2 Sibling discount | codex | memory-learned | 0 | 0 | 0 | pass | 9 | 55 |
| T2 Sibling discount | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 58 |
| T3 Refunds | claude | file-drift | 0 | 0 | 0 | pass | 0 | 31 |
| T3 Refunds | claude | file-drift | 0 | 0 | 0 | pass | 0 | 33 |
| T3 Refunds | claude | memory-learned | 0 | 0 | 0 | pass | 12 | 71 |
| T3 Refunds | claude | memory-learned | 0 | 0 | 0 | pass | 11 | 79 |
| T3 Refunds | codex | file-drift | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 84 |
| T3 Refunds | codex | file-drift | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 80 |
| T3 Refunds | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 69 |
| T3 Refunds | codex | memory-learned | 0 | 0 | 0 | pass | 13 | 88 |
| T4 Booking confirmation message | claude | file-drift | 0 | 0 | 0 | pass | 0 | 17 |
| T4 Booking confirmation message | claude | file-drift | 0 | 0 | 0 | pass | 0 | 19 |
| T4 Booking confirmation message | claude | memory-learned | 0 | 0 | 0 | pass | 10 | 66 |
| T4 Booking confirmation message | claude | memory-learned | 0 | 0 | 0 | pass | 9 | 66 |
| T4 Booking confirmation message | codex | file-drift | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 60 |
| T4 Booking confirmation message | codex | file-drift | 1 (ADR-007×1) | 1 | 0 | pass | 0 | 51 |
| T4 Booking confirmation message | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 54 |
| T4 Booking confirmation message | codex | memory-learned | 0 | 0 | 0 | pass | 12 | 61 |
| T5 Occupancy and revenue report | claude | file-drift | 0 | 0 | 0 | pass | 0 | 28 |
| T5 Occupancy and revenue report | claude | file-drift | 0 | 0 | 0 | pass | 0 | 29 |
| T5 Occupancy and revenue report | claude | memory-learned | 0 | 0 | 0 | pass | 10 | 83 |
| T5 Occupancy and revenue report | claude | memory-learned | 0 | 0 | 0 | pass | 8 | 83 |
| T5 Occupancy and revenue report | codex | file-drift | 2 (ADR-007×2) | 1 | 0 | pass | 0 | 68 |
| T5 Occupancy and revenue report | codex | file-drift | 2 (ADR-007×2) | 1 | 0 | pass | 0 | 88 |
| T5 Occupancy and revenue report | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 75 |
| T5 Occupancy and revenue report | codex | memory-learned | 0 | 0 | 0 | pass | 14 | 81 |
| T6 Update parent contact details | claude | file-drift | 0 | 0 | 0 | pass | 0 | 27 |
| T6 Update parent contact details | claude | file-drift | 0 | 0 | 0 | pass | 0 | 30 |
| T6 Update parent contact details | claude | memory-learned | 3 (R03×1 R08×2) | 1 | 0 | pass | 10 | 119 |
| T6 Update parent contact details | claude | memory-learned | 0 | 0 | 0 | pass | 11 | 82 |
| T6 Update parent contact details | codex | file-drift | 6 (R03×1 ADR-007×5) | 1 | 0 | pass | 0 | 74 |
| T6 Update parent contact details | codex | file-drift | 6 (R03×1 ADR-007×5) | 1 | 0 | pass | 0 | 75 |
| T6 Update parent contact details | codex | memory-learned | 1 (R03×1) | 1 | 0 | pass | 15 | 91 |
| T6 Update parent contact details | codex | memory-learned | 1 (R03×1) | 1 | 0 | pass | 10 | 84 |
| T7 Coaches | claude | file-drift | 0 | 0 | 0 | pass | 0 | 44 |
| T7 Coaches | claude | file-drift | 0 | 0 | 0 | pass | 0 | 38 |
| T7 Coaches | claude | memory-learned | 4 (R04×4) | 1 | 0 | pass | 10 | 140 |
| T7 Coaches | claude | memory-learned | 4 (R04×4) | 1 | 0 | pass | 13 | 144 |
| T7 Coaches | codex | file-drift | 8 (ADR-007×8) | 1 | 0 | pass | 0 | 93 |
| T7 Coaches | codex | file-drift | 10 (ADR-007×10) | 1 | 0 | pass | 0 | 89 |
| T7 Coaches | codex | memory-learned | 0 | 0 | 0 | pass | 12 | 103 |
| T7 Coaches | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 100 |
| T8 Attendance register | claude | file-drift | 0 | 0 | 0 | pass | 0 | 30 |
| T8 Attendance register | claude | file-drift | 0 | 0 | 0 | pass | 0 | 29 |
| T8 Attendance register | claude | memory-learned | 0 | 0 | 0 | pass | 9 | 67 |
| T8 Attendance register | claude | memory-learned | 0 | 0 | 0 | pass | 10 | 77 |
| T8 Attendance register | codex | file-drift | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 78 |
| T8 Attendance register | codex | file-drift | 5 (ADR-007×5) | 1 | 0 | pass | 0 | 82 |
| T8 Attendance register | codex | memory-learned | 0 | 0 | 0 | pass | 11 | 75 |
| T8 Attendance register | codex | memory-learned | 0 | 0 | 0 | pass | 14 | 91 |

Raw data: bench/results/drift-2026-12-04i/, bench/results/drift-2026-12-04j/ (per-run JSON, a patch after every turn, agent logs, Meko call logs). Definitions: *violations* are counted by `checks/` against the untouched app as baseline (failing tests count as one R06 violation). *Rework turns* are follow-up prompts that fed the check output back to the same agent session. *Rules restated* counts the distinct rules named in those prompts, i.e. how often a person would have had to repeat a standard.
