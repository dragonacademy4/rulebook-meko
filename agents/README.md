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

## Logging in

- **Claude Code:** a normal `claude login` is enough. To give headless runs a dedicated token, set `RULEBOOK_CLAUDE_ENV` to a file containing `CLAUDE_CODE_OAUTH_TOKEN=...`. It is read at run time and never logged.
- **Codex CLI:** `codex login`. Runs use `--ignore-user-config`, so your own Codex MCP servers and plugins are not loaded. Auth still comes from `~/.codex/auth.json`.

## Sandbox

Every agent run in the demos and the benchmark goes through `bwrap`, on Linux only. Inside, `/tmp` is empty apart from the run's own workspace. This repo is hidden except for a read-only `memory/`, and `~/cloud-work` is hidden too if it exists. Claude and Codex get private session folders (`~/.claude/projects`, `~/.codex/sessions`), so one run can't read another's transcripts. Network is shared, so the agent still reaches its model and the local Meko proxy.

## Offline stand-in

See [docs/offline-memory.md](../docs/offline-memory.md) for the zero-dependency SQLite MCP server (`memory/mcp-server.ts`), used with `--backend local`.
