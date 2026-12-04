# Architecture

```mermaid
flowchart LR
  subgraph Source["standards/ (in git)"]
    R["rules R01-R10"]
    A["ADRs"]
  end
  R & A -->|memory/meko-datapack.ts| DP[("Meko datapack<br/>knowledge base, memories,<br/>conversations, artifacts")]

  subgraph Agents["Two different coding agents"]
    CC["Claude Code<br/>(claude -p, MCP config)"]
    CX["Codex CLI<br/>(codex exec, mcp_servers.*)"]
  end
  CC <-->|MCP via meko-proxy: context_search, memory_add| DP
  CX <-->|MCP via meko-proxy: context_search, memory_add| DP

  CC -->|edits| W1["workspace copy of app/"]
  CX -->|edits| W2["workspace copy of app/"]
  W1 & W2 --> CH["checks/<br/>one AST check per rule"]
  CH --> B["bench/report.ts<br/>REPORT.md + chart.svg"]
```

## The pieces

| Part | What it does |
|---|---|
| `standards/` | The project's rules and decisions as markdown with front matter (`id`, `title`, `tags`, `check`). The single source of truth. |
| `memory/datapack.ts` | Parses `standards/` into entries (one per rule or decision). |
| `memory/meko-datapack.ts` | Creates a Meko datapack and uploads one knowledge-base document per entry, plus an overview, then waits for indexing. |
| `memory/meko-proxy.ts` | A local pass-through between an agent and Meko's MCP endpoint. It adds the token, pins the datapack, blocks cross-datapack tools, and logs every tool call (agent, tool, arguments, documents and memories returned, Meko's token savings). |
| `memory/meko-trace.ts` | Records a workflow as one Meko conversation (messages with reasoning and plan), stores artifacts, and reads `datapack_metrics`. |
| `memory/meko-client.ts`, `memory/meko-store.ts` | A minimal streamable-HTTP MCP client for Meko, and a store that uses it. |
| `memory/mcp-server.ts` | Offline stand-in: a zero-dependency MCP stdio server on SQLite + FTS5, for working without Meko. |
| `agents/lib.ts` | Runs Claude Code or Codex CLI headless inside a bubblewrap sandbox (only its own workspace is visible), with or without memory connected. |
| `checks/` | The measuring instrument: one static or AST check per rule, compared against the untouched app as the baseline. |
| `demo/learn-once.ts` | Claude Code records a new decision; Codex follows it in a fresh session, plus a control run. |
| `demo/lifecycle.ts` | Design (Claude) -> implement (Codex) -> tests and checks -> review (Claude) -> fix (Codex) -> merge. |
| `bench/` | The same feature tasks under three conditions (no standards, standards file, shared Meko memory), for both agents. Counts violations, rework turns and restated rules. |

## Why agents must ask the memory

The standards are deliberately **not** in the agents' workspace. The workspace holds only the app code and a short `CLAUDE.md` / `AGENTS.md`. In the memory condition that file adds one paragraph: standards live in the shared memory, call `context_search` before you code, save new decisions with `memory_add`. A third bench condition pastes every standard into the file instead. That is the same pattern `meko agent connect` sets up for a team, and it means a decision made on Monday in Claude Code reaches Codex on Tuesday without anyone editing two instruction files.
