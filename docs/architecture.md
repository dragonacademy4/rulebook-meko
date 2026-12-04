# Architecture

```mermaid
flowchart LR
  subgraph Source["standards/ (in git)"]
    R["rules R01-R10"]
    A["ADRs"]
  end
  R & A -->|bin/datapack build / seed| DP[("Shared memory datapack<br/>Meko (or local SQLite stand-in)")]

  subgraph Agents["Two different coding agents"]
    CC["Claude Code<br/>(claude -p, MCP config)"]
    CX["Codex CLI<br/>(codex exec, mcp_servers.*)"]
  end
  CC <-->|MCP: search / get / remember| DP
  CX <-->|MCP: search / get / remember| DP

  CC -->|edits| W1["workspace copy of app/"]
  CX -->|edits| W2["workspace copy of app/"]
  W1 & W2 --> CH["checks/<br/>one AST check per rule"]
  CH --> B["bench/report.ts<br/>REPORT.md + chart.svg"]
```

## The pieces

| Part | What it does |
|---|---|
| `standards/` | The project's rules and decisions as markdown with front matter (`id`, `title`, `tags`, `check`). The single source of truth. |
| `memory/datapack.ts` | Turns `standards/` into datapack entries (one per rule or decision). |
| `memory/mcp-server.ts` | Zero-dependency MCP stdio server with `search_memory`, `get_memory`, `list_memory`, `remember`. Backed by `memory/local-store.ts` (SQLite + FTS5) or `memory/meko-store.ts`. Logs every tool call so we can prove which agent read or wrote what. |
| `agents/lib.ts` | Runs Claude Code or Codex CLI headless in a directory, with or without the memory connected. |
| `checks/` | The measuring instrument: one static or AST check per rule, compared against the untouched app as the baseline. |
| `demo/learn-once.ts` | Claude Code records a new decision; Codex follows it in a fresh session, plus a control run. |
| `demo/lifecycle.ts` | Design (Claude) -> implement (Codex) -> tests and checks -> review (Claude) -> fix (Codex) -> merge. |
| `bench/` | The same feature tasks with and without shared memory, for both agents. Counts violations, rework turns and restated rules. |

## Why agents must ask the memory

The standards are deliberately **not** in the agents' workspace. The workspace holds only the app code and a short `CLAUDE.md` / `AGENTS.md`. In the memory condition that file adds one paragraph: standards live in the shared memory, search it before you code, record new decisions with `remember`. That is the same pattern a team gets from connecting every agent to one Meko datapack, and it means a decision made on Monday in Claude Code reaches Codex on Tuesday without anyone editing two instruction files.
