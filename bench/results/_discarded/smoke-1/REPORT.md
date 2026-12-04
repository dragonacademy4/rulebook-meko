# Benchmark run smoke-1

Backend for shared memory: **meko**. Agents: 2.1.285 (Claude Code) with model claude-sonnet-5-5; codex-cli 0.160.1 with model codex default. Up to 1 rework turns per run. Started 2026-12-04T02:32:15.218Z, finished 2026-12-04T02:33:44.940Z.

2 runs found (expected 2).

## Headline

| Agent | Condition | Runs | Violations, first pass | Clean first time | Rework turns | Rules restated | Violations left at end | Tests pass (first / final) | Memory tool calls | Agent time (min) |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|---:|
| Claude Code | Shared memory | 1 | 1 | 0/1 | 1 | 1 | 0 | 1/1 / 1/1 | 3 | 1.4 |
| Codex CLI | Shared memory | 1 | 0 | 1/1 | 0 | 0 | 0 | 1/1 / 1/1 | 7 | 0.8 |
| **All** | Shared memory | 2 | 1 | 1/2 | 1 | 1 | 0 | 2/2 / 2/2 | 10 | 2.2 |

## Tokens

| Agent | Condition | Input tokens (incl. cached) | Output tokens | Claude cost (USD, as reported) | Meko-reported tokens saved by context_search |
|---|---|---:|---:|---:|---:|
| Claude Code | Shared memory | 264,221 | 3,822 | 0.35 | 26,000 |
| Codex CLI | Shared memory | 267,939 | 1,758 | n/a | 83,000 |

Token counts come from each CLI's own usage report (Claude Code `--output-format json`, Codex `--json` turn.completed events), summed over the task turn and any rework turns. "Tokens saved" is Meko's own `token_savings` estimate returned by `context_search` (what it did not have to send compared with the whole matching context), not our measurement.

## First-pass violations by rule (all agents)

| Rule | Shared memory |
|---|---:|
| R01 | 0 |
| R02 | 0 |
| R03 | 0 |
| R04 | 0 |
| R05 | 0 |
| R06 | 0 |
| R07 | 0 |
| R08 | 0 |
| R09 | 0 |
| R10 | 0 |
| ADR-001 | 0 |
| ADR-007 | 1 |

## Every run

| Task | Agent | Condition | First pass | Rework turns | Final | Tests (final) | Memory calls | Seconds |
|---|---|---|---:|---:|---:|---|---:|---:|
| T4 Booking confirmation message | claude | memory | 1 (ADR-007×1) | 1 | 0 | pass | 3 | 85 |
| T4 Booking confirmation message | codex | memory | 0 | 0 | 0 | pass | 7 | 49 |

Definitions: *violations* are counted by `checks/` against the untouched app as baseline (failing tests count as one R06 violation). *Rework turns* are follow-up prompts that fed the check output back to the same agent session. *Rules restated* counts the distinct rules named in those prompts, i.e. how often a person would have had to repeat a standard. Raw per-run JSON, patches and agent logs are in this folder.
