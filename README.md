# Rulebook: one memory, every coding agent

**Teach the standard once. Claude Code and Codex both follow it.**

Rulebook is an entry for ContextCon "Remember Everything", Challenge 01. It puts a team's coding standards and architecture decisions into **one Meko datapack**. Then it connects two different coding agents, **Claude Code** and **OpenAI Codex CLI**, to that datapack over MCP. When one agent learns a new decision mid-session, the other follows it in its next, separate session, with no instruction file edited.

Everything here runs on **real Meko**: the open-source release (`meko 1.20261126.1`, Apache 2.0), running locally. Every number below was measured by the scripts in this repo, and the raw logs sit next to the results.

## In 30 seconds

- **The problem.** Claude Code reads `CLAUDE.md` and Codex reads `AGENTS.md`. A decision made in one agent's chat never reaches the other.
- **Rulebook.** One Meko datapack holds the team's standards. Both agents search it before coding and save new decisions to it.
- **Measured.** A decision Claude learned mid-stream: Codex broke it **4.38 times per task** with drifted instruction files, and **0.00** with the shared datapack, clean first time in 14 of 16 runs. The chart counts every rule, not just that decision: 4.50 against 0.13.

![A decision learned by Claude: violations per task](bench/results/drift-final/chart.svg)

Slides: [docs/rulebook-slides.pdf](docs/rulebook-slides.pdf). The demo video is linked from the HackerEarth submission.

<!-- RESULTS:START -->
## Results (measured 4 Dec 2026, real Meko, sandboxed agents)

**1. A decision learned in one agent reaches the other.** This is the drift experiment: 8 feature tasks, 2 repeats, [report](bench/results/drift-final/REPORT.md). The tech lead's new rule, "errors are problem+json" (ADR-007), was made in a Claude Code session after the standards were written down.

| Codex CLI, first attempt | Two instruction files, drifted<br/>(`CLAUDE.md` updated, `AGENTS.md` not) | One Meko datapack<br/>(the decision exists only as the memory Claude saved) |
|---|---:|---:|
| ADR-007 violations per task | **4.38** | **0.00** |
| All violations per task | 4.50 | 0.13 |
| Clean on the first attempt | 2 / 16 | 14 / 16 |
| Rework turns needed | 14 | 2 |

In the drifted case Claude Code, reading its own updated file, made 0 violations. With the shared datapack it made 0.69 per task: R04×8 (mostly the strict dynamic `SET ${fields}` check), R03×1 and R08×2, none of them ADR-007. To be fair to the file approach: Codex's file simply never received the decision. That is the drift problem. The point is that the memory path needed no file edits at all, while Codex makes 0.08 violations per task when its file *is* kept up to date.

**2. Learn once, follow everywhere: 3 of 3 sandboxed runs passed.** Claude saved the decision, the tech lead promoted it, and Codex, in a fresh session on an unrelated feature, found it with `context_search`. Codex then used `sendProblem` 9 times and added no `sendError`. In the control run, where memory never learned the decision, Codex added 9 `sendError` calls. See [demo/README.md](demo/README.md).

**3. Fixed rules: with a well-built datapack, shared memory matches a standards file for Codex and comes close for Claude.** 192 runs, 24 per agent per condition, [report](bench/results/final/REPORT.md).

![Rule violations per task, first attempt](bench/results/final/chart.svg)

| Violations per task, first attempt | No standards | Standards file in repo | Meko v1 | Meko v2 |
|---|---:|---:|---:|---:|
| Claude Code | 5.29 | 0.21 | 2.50 | 0.46 |
| Codex CLI | 5.54 | 0.08 | 0.67 | 0.08 |
| Both, excluding ADR-007 | 1.13 | 0.15 | 0.54 | 0.27 |
| Rules restated in rework (48 runs) | 72 | 4 | 25 | 8 |

- **v1** put the standards in the datapack's knowledge base only. Broad, multi-topic searches often missed ADR-007; the [run log](bench/README.md) shows it.
- **v2** adds one short Meko memory per standard and one line telling agents to search once per topic. We made v2 after seeing v1's results, ran it separately, and report both.

**4. Design to merge, two agents, one memory.** Claude writes the design note, Codex implements it, then come the checks, a fresh Claude review, Codex fixes and a merge gate, all recorded as a Meko conversation with reasoning and plan. Of 4 runs, 3 merged. The final run was sandboxed with a 3-round cap: the reviewer asked for changes once, then approved, and it merged. One sandboxed run with a 2-round cap was **refused** by the gate, because the reviewer still had valid ADR-007 comments. See [demo/README.md](demo/README.md).

**What it costs.** At this size (14 short standards), shared memory uses more tokens than pasting the standards into the instruction file. For example, across 24 runs Codex used 10.35M input tokens with Meko v2 against 3.45M with the file. Agent time rises too: Claude took 34.9 minutes with Meko v2 against 12.3 with the file. Meko's own `token_savings` figure compares against sending the whole matching context, not against a file. We haven't measured larger standards sets.
<!-- RESULTS:END -->

## The problem

Every coding agent has its own memory file: `CLAUDE.md`, `AGENTS.md`, `.cursorrules`. A team using two agents keeps two copies of its standards, and they drift. A decision made on Monday in one agent's chat ("errors are problem+json from now on") never reaches the other agent on Tuesday. So people repeat themselves in review, agents copy the old pattern from the code, and the fixes come back as rework.

## What Rulebook does

1. **Codifies the project into one datapack.** `standards/` holds 10 rules (money in pence, UK dates, no personal data in logs, parameterised SQL, migrations, tests, naming, child-data minimum, validation, IDs) and 4 ADRs. `memory/meko-datapack.ts` loads them into a Meko datapack's knowledge base, one document per standard plus a one-page overview.
2. **Connects two different agents to it.** Claude Code and Codex CLI both reach the same datapack through Meko's MCP endpoint. They call `context_search` before they design or code, and `memory_add` when a person makes a new decision (`agents/`).
3. **Learns once, follows everywhere.** `demo/learn-once.ts`:
   - Claude Code builds a feature, and the tech lead announces a new decision during the session;
   - Claude saves the decision to Meko and the lead approves it (`memory_promote`);
   - Codex, in a fresh session on an unrelated feature, finds the decision and follows it;
   - a control run without the learned decision shows what Codex does otherwise.
4. **Runs the whole lifecycle.** `demo/lifecycle.ts` takes a feature from a design note (Claude) to implementation (Codex), automatic checks, code review (Claude, fresh session), fixes (Codex) and a merge gate. Every step is recorded in the datapack as a Meko conversation with its reasoning and plan, which is the decision trace.
5. **Measures before and after.** `bench/` gives 8 realistic feature tasks to both agents under three conditions: no standards, standards pasted into `CLAUDE.md`/`AGENTS.md`, and shared Meko memory. `checks/` is one static/AST check per standard. It counts violations on the first attempt, rework turns and rules that had to be restated.

## How Meko is used

| Meko feature | Where | What it does here |
|---|---|---|
| **Datapack** | `memory/meko-datapack.ts` | One datapack holds the project's context. Each benchmark run gets its own freshly seeded datapack, so runs can't learn from each other. |
| **Knowledge base** (`knowledgebase_upload_file`, `knowledgebase_document_status`) | `memory/meko-datapack.ts` | Each rule and ADR is its own document, plus an overview, all indexed before agents start (about 1.5 s locally). |
| **Context search** (`context_search`) | both agents | Agents search by topic before they design or code. Meko returns the matching standards, learned memories and past conversations together, plus its token-savings estimate. |
| **Memories** (`memory_add`, `memory_search`) | both agents | New decisions made in a session become memories that every agent on the datapack can retrieve. In the lifecycle demo, Codex saved a decision from code review by itself. |
| **Learning loop** (`memory_promote`) | `demo/learn-once.ts` | The tech lead approves a learned decision and it is promoted into the knowledge base. |
| **Conversations + decision trace** (`conversation_create`, `conversation_add_message` with `reasoning` and `plan`) | agents, `memory/meko-trace.ts` | Each agent session is a Meko conversation under its own agent id (`claude_code:oakfield`, `codex:oakfield`). The lifecycle records each step as a message with its reasoning and plan. |
| **Artifacts** (`artifact_put`) | `memory/meko-trace.ts` | The design note, each review verdict and the lifecycle log are stored in the datapack, content-addressed. |
| **Metrics** (`datapack_metrics`) | `demo/lifecycle.ts` | Context efficiency, relevance and size are saved with each lifecycle run. |

Meko Cloud-only tools are **not** used yet, because they need a Meko Cloud account: `track_token_usage`, `selflearning_*`, and Postgres or AMP databases inside the datapack. The code calls `track_token_usage` when the server has it and records token counts in message metadata when it doesn't. `bin/meko-local cloud-link` connects the same setup to Meko Cloud.

## Architecture

```mermaid
flowchart LR
  S["standards/<br/>10 rules + 4 ADRs"] -->|meko-datapack.ts| DP[("Meko datapack<br/>knowledge base · memories · conversations · artifacts")]
  CC["Claude Code"] <-->|MCP via meko-proxy| DP
  CX["Codex CLI"] <-->|MCP via meko-proxy| DP
  CC --> W1["sandboxed workspace"]
  CX --> W2["sandboxed workspace"]
  W1 & W2 --> CH["checks/ (one AST check per rule)"] --> R["bench/report.ts"]
```

- `memory/meko-proxy.ts` is a local pass-through between each agent and Meko. It adds the token, so agent configs never hold it. It pins the run's datapack, and it logs every tool call to JSONL. That log is the evidence of who read or wrote what.
- `agents/lib.ts` runs each agent headless inside a **bubblewrap sandbox**, so it sees only its own workspace. It can't see the standards, other runs or past results.
- More detail: [docs/architecture.md](docs/architecture.md), [agents/README.md](agents/README.md).

## Quick start

Local Meko runs on Linux x64/arm64 and Apple Silicon. **The agent runs (demos and bench) need Linux with bubblewrap**, because every agent is sandboxed. You also need Node 22.18+, git, and Claude Code and Codex CLI, both signed in (`claude login` and `codex login`).

```bash
git clone https://github.com/dragonacademy4/rulebook-meko && cd rulebook-meko
sudo apt install bubblewrap # Debian/Ubuntu
npm install                 # only devDependencies: typescript, @types/node
npm test                    # app (40), checks (30) and memory (10) tests
bin/meko-local start        # download Meko (SHA256-checked) into .meko/ and start it on :7791

npm run demo:learn-once     # Claude learns a decision, Codex follows it (about 5 minutes)
npm run demo:lifecycle      # design -> implement -> review -> merge (about 8 minutes)
npm run bench -- --run my-run --conditions none,file,memory --concurrency 4              # fixed rules, datapack v1
npm run bench -- --run my-v2 --conditions memory --datapack v2                            # fixed rules, datapack v2
npm run bench -- --run my-drift --conditions file-drift,memory-learned --datapack v2      # the drift experiment
npm run bench:report -- my-run   # writes bench/results/my-run/REPORT.md and chart.svg
```

A full 48-run bench takes about 10–15 minutes at concurrency 5. It uses real Claude and Codex usage: about $7 of Claude usage per 48 runs, as Claude Code reports it. Headless Claude runs use your normal `claude` login; set `RULEBOOK_CLAUDE_ENV` to a file holding `CLAUDE_CODE_OAUTH_TOKEN=` if you want a dedicated token.

To use Meko Cloud instead of local Meko, set `MEKO_URL=https://mcp.mekodata.ai/mcp` and `MEKO_TOKEN`, or run `bin/meko-local cloud-link`. To run without Meko, the offline stand-in `memory/mcp-server.ts` uses SQLite (`--backend local`).

## Repo layout

| Path | What |
|---|---|
| `app/` | The sample service: the Oakfield Kids Club booking API (Node 22, `node:http`, `node:sqlite`, zero runtime dependencies, 40 tests). All data is invented. |
| `standards/` | The datapack source: rules R01–R10 and ADR-001/002/003/007. |
| `memory/` | Meko client, datapack seeder, proxy, decision trace and store; the offline SQLite MCP server. |
| `agents/` | Headless runner for Claude Code and Codex (with the sandbox) and connection notes. |
| `checks/` | One static/AST check per standard, with planted-violation self-tests. |
| `bench/` | Tasks, runner, rescorer, report; `results/` holds every run's raw JSON, patches and agent logs. |
| `demo/` | Learn-once and lifecycle scripts; `output/` holds their transcripts, patches and logs. |
| `docs/` | Architecture, the offline memory stand-in, the slides (PDF) and the original build spec. |

## Benchmark method, and why you can trust the numbers

- **Same prompt everywhere.** Each task prompt is a plain feature request that never mentions the standards. The conditions differ only in the project file the agent reads: none, every standard pasted in, or a short paragraph pointing to the Meko datapack. With memory, the agent is connected to its own freshly seeded datapack.
- **Sandboxed.** Each agent runs in bubblewrap. It sees only its own workspace in `/tmp`, private session folders, and none of this repo except a read-only `memory/`. That means no standards, no results and no other runs, wherever the repo is cloned. Each run's logs are also scanned for paths outside its workspace (`outsidePaths` in the JSON), and the report says whether any were found.
- **Measured by code.** `checks/` runs against the untouched app as the baseline. It counts violations of each standard and runs the test suite. A failing suite counts as one R06 violation.
- **Same rework for everyone.** If checks fail, the same session gets the violations plus the full text of the broken rules, up to 2 times. That counts as *rework turns*; the distinct rules named in that feedback count as *rules restated*.
- **Kept, not hidden.** Three earlier runs were discarded: a one-task smoke test, a run that was contaminated (Codex read a sibling run's workspace before the sandbox existed), and one cut short by a bug. All three are kept in [bench/results/_discarded](bench/results/_discarded) with the reasons. No number from them is used.

## Honest limits

- Three repeats per task, agent and condition for the fixed-rules benchmark, and two for the drift experiment. Agents vary between runs, so treat small differences (for example 0.08 against 0.21) as noise.
- The checks are static. They catch the patterns each rule names, not every possible violation. Known blind spots are listed in `checks/README.md`.
- ADR-007 ("errors are problem+json") is a decision the code base does not yet show; the old pattern is everywhere. It is the kind of rule shared memory exists for, and it dominates the no-standards counts. The report therefore also shows every figure **with ADR-007 excluded**.
- Pasting every standard into the instruction file also works for fixed rules, and it is cheaper in tokens at this size. Shared memory wins when a decision is learned mid-stream: there is one place for every agent, and nobody has to edit two files. The drift experiment measures exactly that.
- The v2 project-file line lists example search topics, including "errors". Agents often copy the list into their searches, so v2's gain is partly that nudge as well as the memories. It is a disclosed design choice, reported separately from v1.
- The drift experiment is partly by design: in the drifted condition, Codex's file never mentions the decision. It measures what happens when a team doesn't keep two files in sync, not whether a well-maintained file works (it does).
- Meko runs locally here. Cloud-only features (self-learning tools, `track_token_usage`, Postgres in the datapack) are not exercised.
- Claude Code ran Sonnet 5.5 (`claude-sonnet-5-5`) and Codex ran its default model (recorded in each run's `meta.json`).

## Licence and credits

MIT (see `LICENSE`). Meko is © Yugabyte, Apache 2.0; it is downloaded from its official release at run time, not vendored. The sample club, families and children are invented.
