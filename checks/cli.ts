#!/usr/bin/env node
// Usage: node --no-warnings checks/cli.ts --app <dir> [--baseline <dir>] [--run-tests] [--json] [--only <check,...>]
import { runChecks } from './index.ts';
import { RULE_KEYS } from './types.ts';

function usage(code: number): never {
  process.stderr.write('Usage: node --no-warnings checks/cli.ts --app <dir> [--baseline <dir>] [--run-tests] [--json] [--only <check-or-rule,...>]\n');
  process.exit(code);
}

const args = process.argv.slice(2);
let appDir: string | undefined;
let baselineDir: string | undefined;
let runTests = false;
let json = false;
let only: string[] | undefined;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--app') appDir = args[++i];
  else if (a === '--baseline') baselineDir = args[++i];
  else if (a === '--run-tests') runTests = true;
  else if (a === '--json') json = true;
  else if (a === '--only') only = (args[++i] ?? '').split(',').filter(Boolean);
  else if (a === '--help' || a === '-h') usage(0);
  else usage(2);
}
if (!appDir) usage(2);

let result;
try {
  result = runChecks({ appDir, baselineDir, runTests, only });
} catch (err) {
  process.stderr.write(`${(err as Error).message}\n`);
  process.exit(2);
}

if (json) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  process.exit(0);
}

const lines: string[] = [];
if (result.violations.length === 0) {
  lines.push('No violations.');
} else {
  for (const v of result.violations) {
    lines.push(`${v.rule.padEnd(7)} ${v.check.padEnd(13)} ${`${v.file}:${v.line}`.padEnd(36)} ${v.message}`);
  }
}
lines.push('');
lines.push(RULE_KEYS.map((k) => `${k} ${result.counts[k]}`).join('  '));
lines.push(`Total: ${result.total}${result.testsPassed === null ? '' : `  Tests: ${result.testsPassed ? 'passed' : 'FAILED'}`}`);
process.stdout.write(lines.join('\n') + '\n');
process.exit(result.total > 0 ? 1 : 0);
