# Connecting coding agents to the shared memory

Rulebook connects **Claude Code** and **Codex CLI** to **one Meko datapack**. `agents/lib.ts` does it per run, with no global config changes, so the benchmark controls exactly what each agent can see.

## Meko (the real backend)

1. Start Meko locally (open source, Apache 2.0, downloaded from the official GitHub release with its SHA256 checked): `bin/meko-local start`. It runs on `http://127.0.0.1:7791/mcp`, keeps its data in `.meko/home/`, and writes `.rulebook/meko.json` so scripts can find it. For Meko Cloud, set `MEKO_URL=https://mcp.mekodata.ai/mcp` and `MEKO_TOKEN=<mko_tkn_ key>` instead.
2. Build the datapack from `standards/`: `memory/meko-datapack.ts` creates a datapack, uploads one knowledge-base document per rule or ADR plus a one-page overview, and waits until they are indexed (about 1.5 s locally).
3. Each agent run starts `memory/meko-proxy.ts`, a local pass-through that adds the Meko token (agent configs never contain it), fills in the run's `datapack_id` when the agent leaves it out, and logs every tool call to JSONL (agent, tool, arguments, documents and memories returned, Meko's token-savings figure).

| Agent | How it is connected |
|---|---|
| Claude Code | `claude -p ... --strict-mcp-config --mcp-config run.mcp.json` with `{"mcpServers":{"meko":{"type":"http","url":"http://127.0.0.1:<proxy>/mcp"}}}`. Tools appear as `mcp__meko__context_search` and so on. |
| Codex CLI | `codex exec ... --ignore-user-config -c 'mcp_servers.meko.url="http://127.0.0.1:<proxy>/mcp"'` (streamable HTTP). |

Both agents read the same short project file (`CLAUDE.md` / `AGENTS.md`), which says:
- the standards live in the shared Meko datapack;
- call `conversation_create` first (agent ids `claude_code:oakfield` / `codex:oakfield`);
- `context_search` before designing or coding;
- `memory_add` new decisions the user makes.

This mirrors what `meko agent connect` sets up. We don't run that command here because it edits the user-wide Claude Code and Codex configs.

Without a proxy, connect directly: `claude mcp add --transport http meko http://127.0.0.1:7791/mcp --header "Authorization: Bearer $(cat .meko/home/client.token)"`, or for Codex add `[mcp_servers.meko]` with `url` and `http_headers` to `~/.codex/config.toml`.

## Offline stand-in: the local `rulebook` MCP server

For working without Meko (tests, CI, a laptop with no Meko build), 
both agents can talk to the same MCP stdio server, `memory/mcp-server.ts` (zero dependencies, newline-delimited JSON-RPC 2.0). It exposes four tools: `search_memory`, `get_memory`, `list_memory` and `remember`. Point both agents at the same `RULEBOOK_MEMORY_DB` and they share one memory. Set `RULEBOOK_AGENT` per agent so `RULEBOOK_MEMORY_LOG` records who called what.

| Env var | Meaning |
|---|---|
| `RULEBOOK_MEMORY_BACKEND` | `local` (default, SQLite + FTS5) or `meko` |
| `RULEBOOK_MEMORY_DB` | SQLite file (default `<repo>/.rulebook/memory.db`) |
| `RULEBOOK_MEMORY_LOG` | if set, one JSON line per tool call: `{ts, agent, tool, args, resultIds}` |
| `RULEBOOK_AGENT` | name written to the log (e.g. `claude-code`, `codex`) |

Seed the memory first: `bin/datapack seed` (or `bin/datapack seed --exclude ADR-007` for the learn-once demo).

## Verified versions (2026-12-04)

- `claude --version`: `2.1.285 (Claude Code)`
- `codex --version`: `codex-cli 0.160.1`
- `node --version`: `v22.23.3`

## Claude Code

Fill in `claude.mcp.json.template` (replace `<ABS>` with the absolute repo path, and change the DB or log paths if needed):

```bash
sed "s#<ABS>#$PWD#g" agents/claude.mcp.json.template > /tmp/rulebook.mcp.json
```

The command that worked (in an empty temp dir, with the OAuth token loaded from the env file and never printed):

```bash
set -a; . ~/.config/dylan-projects/claude.env; set +a   # provides CLAUDE_CODE_OAUTH_TOKEN
claude -p --model claude-sonnet-5-5 \
  --strict-mcp-config --mcp-config /tmp/rulebook.mcp.json \
  --permission-mode bypassPermissions \
  "Use the rulebook search_memory tool to find our rule about money and quote its id and title." < /dev/null
```

- `--strict-mcp-config` means only the rulebook server is loaded, not the user's other MCP servers.
- `--permission-mode bypassPermissions` lets the MCP tools (including `remember`) run without a prompt. In Claude Code the tools are named `mcp__rulebook__search_memory` and so on.
- `< /dev/null` stops the "no stdin data received in 3s" wait.
- Result: Claude answered "R01: Money is integer pence". The log showed `{"agent":"claude-code","tool":"search_memory","args":{"query":"money"},"resultIds":["R01","R05"]}`.

## Codex CLI

Codex takes the server through `-c` overrides (values are TOML). Nothing extra was needed for tool approval: in `codex exec` the approval policy is `never`, and the MCP tools ran straight away, including the write tool `remember`. No `default_tools_approval_mode` or similar setting was required.

```bash
REPO=/abs/path/to/repo
codex exec --skip-git-repo-check --ephemeral --ignore-user-config --disable apps -s workspace-write \
  -c 'mcp_servers.rulebook.command="node"' \
  -c "mcp_servers.rulebook.args=[\"--no-warnings\",\"$REPO/memory/mcp-server.ts\"]" \
  -c "mcp_servers.rulebook.env={RULEBOOK_MEMORY_DB=\"$REPO/.rulebook/memory.db\",RULEBOOK_MEMORY_LOG=\"$REPO/.rulebook/memory-calls.jsonl\",RULEBOOK_AGENT=\"codex\"}" \
  "Use the rulebook search_memory tool to find our rule about money and quote its id and title." < /dev/null
```

- `--ignore-user-config` skips `~/.codex/config.toml` (so the user's own MCP servers are not loaded). Auth still comes from `~/.codex/auth.json`. The minimal form also works without it.
- `--disable apps` turns off the ChatGPT connectors (Notion, Canva). Without it, harmless `rmcp ... AuthRequired` errors appear on stderr.
- `< /dev/null` stops the "Reading additional input from stdin" wait.
- Codex prints `mcp: rulebook/search_memory started` / `(completed)`. Results: "R01: Money is integer pence"; `remember` returned `DEC-001`; "errors" returned `ADR-007`. Each call was logged with `"agent":"codex"`.
- If you prefer a file to flags, use `codex.mcp.toml.template` (a `[mcp_servers.rulebook]` block).

## Smoke test log (both agents, one shared temp DB)

```
{"ts":"2026-12-04T02:23:33.056Z","agent":"claude-code","tool":"search_memory","args":{"query":"money"},"resultIds":["R01","R05"]}
{"ts":"2026-12-04T02:23:47.139Z","agent":"codex","tool":"search_memory","args":{"query":"money"},"resultIds":["R01","R05"]}
{"ts":"2026-12-04T02:24:04.163Z","agent":"codex","tool":"remember","args":{"title":"Smoke test decision","body":"Codex can write to shared memory.","tags":["smoke"],"kind":"decision"},"resultIds":["DEC-001"]}
{"ts":"2026-12-04T02:24:19.492Z","agent":"codex","tool":"search_memory","args":{"query":"errors"},"resultIds":["ADR-007","R09","R03","R06"]}
```
