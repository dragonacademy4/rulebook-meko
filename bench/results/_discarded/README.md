# Discarded runs

No number from these runs is used in the README or the report. The raw files are kept here unchanged, for transparency.

## smoke-1 (02:32 UK, 4 Dec 2026)
Pipeline smoke test: one task, memory condition only. It wasn't a comparison.

## meko-2026-12-04 (stopped at about 03:05 UK, 4 Dec 2026, part way through)
Discarded because it was contaminated. An independent review found that in several **no-memory** rework turns (T1, T3, T4, T5, T6), Codex searched `/tmp` and read `src/lib/problem.ts` from *sibling* workspaces that belonged to memory-condition runs. All runs shared one parent folder, `/tmp/rulebook-bench/<run>/`. The sample app's README also pointed to `../standards/`, and some code comments cited rule ids.

Fixed before the next run:
- each run gets an unguessable workspace inside a folder its owner can't list;
- `app/` no longer points to or cites `standards/`;
- rework feedback carries the rule text for every condition;
- the Meko proxy pins the datapack and blocks cross-datapack tools;
- checks run in a child process, and timeouts kill the whole process group;
- every run's agent logs are scanned for paths outside its own workspace, and any hit is flagged in the results.

## meko-2026-12-04b (stopped after 4 runs)
A code bug in the rework-feedback step (a constant used before it was initialised) crashed the jobs that needed rework. It was restarted from a fixed commit as `meko-2026-12-04c`, so that every run in the published result comes from one code version.
