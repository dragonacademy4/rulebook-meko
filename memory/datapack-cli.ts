// CLI behind bin/datapack. Output goes to stdout; errors to stderr with exit 1.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { buildDatapack, makeDatapack, readDatapack, toMarkdown, writeDatapack } from './datapack.ts';
import { LocalStore } from './local-store.ts';
import { rulebookDir, standardsDir } from './paths.ts';

const USAGE = `Usage: datapack <command>
  build                      parse standards/ and write .rulebook/datapack.json
  seed [--exclude ID,...] [--from file.json]
                             reset the local store and load the datapack (e.g. --exclude ADR-007)
  list                       list what is in the local store
  export <file>              dump the store (incl. learned decisions) as <file>.md and <file>.json
  reset                      empty the local store

Env: RULEBOOK_MEMORY_DB (default .rulebook/memory.db)`;

const packFile = join(rulebookDir, 'datapack.json');

function flag(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && args[i + 1]) values.push(args[++i]);
    else if (args[i].startsWith(`${name}=`)) values.push(args[i].slice(name.length + 1));
  }
  return values.flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);
}

async function main(argv: string[]): Promise<void> {
  const [cmd, ...args] = argv;
  switch (cmd) {
    case 'build': {
      const pack = writeDatapack(buildDatapack(standardsDir), packFile);
      console.log(`Built ${pack.manifest.count} entries -> ${packFile}`);
      for (const e of pack.entries) console.log(`  ${e.id.padEnd(8)} ${e.kind.padEnd(8)} ${e.title}`);
      return;
    }
    case 'seed': {
      const exclude = new Set(flag(args, '--exclude').map((id) => id.toUpperCase()));
      const from = flag(args, '--from')[0];
      const entries = (from ? readDatapack(resolve(from)).entries : buildDatapack(standardsDir)).filter(
        (e) => !exclude.has(e.id.toUpperCase()),
      );
      const store = new LocalStore();
      store.clear();
      for (const e of entries) await store.write(e);
      console.log(`Seeded ${entries.length} entries into ${store.path}${exclude.size ? ` (excluded ${[...exclude].join(', ')})` : ''}`);
      store.close();
      return;
    }
    case 'list': {
      const store = new LocalStore();
      const entries = await store.list();
      console.log(`${entries.length} entries in ${store.path}`);
      for (const e of entries) console.log(`  ${e.id.padEnd(8)} ${e.kind.padEnd(8)} ${e.title}  [${e.tags.join(', ')}] (${e.author})`);
      store.close();
      return;
    }
    case 'export': {
      const target = args[0];
      if (!target) throw new Error('export needs a file path, e.g. datapack export out/memory');
      const ext = extname(target);
      const base = resolve(ext === '.json' || ext === '.md' ? target.slice(0, -ext.length) : target);
      const store = new LocalStore();
      const entries = await store.list();
      store.close();
      mkdirSync(dirname(base), { recursive: true });
      writeFileSync(`${base}.json`, JSON.stringify(makeDatapack(entries), null, 2) + '\n');
      writeFileSync(`${base}.md`, toMarkdown(entries));
      console.log(`Exported ${entries.length} entries -> ${base}.json, ${base}.md`);
      return;
    }
    case 'reset': {
      const store = new LocalStore();
      store.clear();
      console.log(`Emptied ${store.path}`);
      store.close();
      return;
    }
    case undefined:
    case '-h':
    case '--help':
    case 'help':
      console.log(USAGE);
      return;
    default:
      throw new Error(`Unknown command: ${cmd}\n\n${USAGE}`);
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
