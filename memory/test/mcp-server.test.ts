import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { buildDatapack } from '../datapack.ts';
import { LocalStore } from '../local-store.ts';
import { repoRoot, standardsDir } from '../paths.ts';

test('MCP server speaks JSON-RPC over stdio end to end', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rulebook-mcp-'));
  const db = join(dir, 'memory.db');
  const logFile = join(dir, 'calls.jsonl');
  const seed = new LocalStore(db);
  for (const e of buildDatapack(standardsDir)) await seed.write(e);
  seed.close();

  const child = spawn(process.execPath, ['--no-warnings', 'memory/mcp-server.ts'], {
    cwd: repoRoot,
    env: { ...process.env, RULEBOOK_MEMORY_DB: db, RULEBOOK_MEMORY_LOG: logFile, RULEBOOK_AGENT: 'test-agent', RULEBOOK_MEMORY_BACKEND: 'local' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines: string[] = [];
  const waiters: ((line: string) => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    const w = waiters.shift();
    if (w) w(line);
    else lines.push(line);
  });
  const next = () =>
    new Promise<Record<string, any>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout waiting for server')), 5000);
      const take = (line: string) => { clearTimeout(timer); resolve(JSON.parse(line)); };
      const queued = lines.shift();
      if (queued !== undefined) take(queued);
      else waiters.push(take);
    });
  const sendRaw = (text: string) => child.stdin.write(text + '\n');
  const send = (msg: object) => sendRaw(JSON.stringify({ jsonrpc: '2.0', ...msg }));

  try {
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    const init = await next();
    assert.equal(init.id, 1);
    assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.deepEqual(init.result.capabilities, { tools: {} });
    assert.equal(init.result.serverInfo.name, 'rulebook-memory');

    send({ method: 'notifications/initialized' }); // no response expected
    send({ id: 'p', method: 'ping' });
    assert.deepEqual(await next(), { jsonrpc: '2.0', id: 'p', result: {} });

    send({ id: 2, method: 'tools/list' });
    const list = await next();
    assert.deepEqual(list.result.tools.map((t: { name: string }) => t.name), ['search_memory', 'get_memory', 'list_memory', 'remember']);
    for (const t of list.result.tools) assert.equal(t.inputSchema.type, 'object');

    send({ id: 3, method: 'tools/call', params: { name: 'search_memory', arguments: { query: 'money' } } });
    const search = await next();
    assert.equal(search.result.content[0].type, 'text');
    const text: string = search.result.content[0].text;
    assert.match(text, /results? for "money"/);
    assert.match(text.slice(text.indexOf('## ')), /^## R01: Money is integer pence/, 'R01 is the first result');

    send({ id: 4, method: 'tools/call', params: { name: 'remember', arguments: { title: 'Cancellations refund in full', body: 'Up to 48h before.', tags: ['bookings'] } } });
    const remembered = await next();
    assert.match(remembered.result.content[0].text, /DEC-001/);

    send({ id: 5, method: 'tools/call', params: { name: 'get_memory', arguments: { id: 'DEC-001' } } });
    assert.match((await next()).result.content[0].text, /## DEC-001: Cancellations refund in full/);

    send({ id: 6, method: 'tools/call', params: { name: 'get_memory', arguments: { id: 'NOPE' } } });
    assert.equal((await next()).result.isError, true);

    send({ id: 7, method: 'tools/call', params: { name: 'list_memory', arguments: {} } });
    assert.match((await next()).result.content[0].text, /^15 entries/);

    send({ id: 8, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } });
    assert.equal((await next()).error.code, -32602);

    send({ id: 9, method: 'resources/list' });
    assert.equal((await next()).error.code, -32601);

    sendRaw('{not json');
    assert.equal((await next()).error.code, -32700);

    send({ id: 10, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
    assert.equal((await next()).result.protocolVersion, '2025-06-18');

    const log = readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(log.map((l) => l.tool), ['search_memory', 'remember', 'get_memory', 'get_memory', 'list_memory']);
    assert.equal(log[0].agent, 'test-agent');
    assert.equal(log[0].resultIds[0], 'R01');
    assert.deepEqual(log[1].resultIds, ['DEC-001']);
    assert.ok(log[0].ts && log[0].args.query === 'money');
    assert.equal(lines.length, 0, 'no unexpected stdout lines');
  } finally {
    child.stdin.end();
    await new Promise((r) => child.once('exit', r));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('meko backend without a datapack id reports a clear tool error', async () => {
  const child = spawn(process.execPath, ['--no-warnings', 'memory/mcp-server.ts'], {
    cwd: repoRoot,
    env: { ...process.env, RULEBOOK_MEMORY_BACKEND: 'meko', RULEBOOK_MEMORY_LOG: '', MEKO_DATAPACK_ID: '' },
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_memory', arguments: {} } }) + '\n');
  await new Promise((r) => child.once('exit', r));
  const res = JSON.parse(out.trim());
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /MEKO_DATAPACK_ID/);
});
