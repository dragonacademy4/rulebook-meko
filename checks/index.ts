import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openApp } from './lib/context.ts';
import { checks } from './rules/index.ts';
import { RULE_KEYS } from './types.ts';
import type { Check, CheckContext, CheckResult, RuleKey, Violation } from './types.ts';

export { checks } from './rules/index.ts';
export type { Check, CheckContext, CheckResult, RuleKey, Violation } from './types.ts';
export { RULE_KEYS } from './types.ts';

export interface RunOptions {
  appDir: string;
  baselineDir?: string | null;
  runTests?: boolean;
  only?: string[];
}

// Run every check against an app directory. Deterministic: violations sorted by file, line, rule.
export function runChecks(opts: RunOptions): CheckResult {
  const appDir = resolve(opts.appDir);
  if (!existsSync(appDir)) throw new Error(`App directory not found: ${appDir}`);
  const baselineDir = opts.baselineDir ? resolve(opts.baselineDir) : null;
  if (baselineDir && !existsSync(baselineDir)) throw new Error(`Baseline directory not found: ${baselineDir}`);
  const ctx: CheckContext = {
    appDir,
    baselineDir,
    runTests: !!opts.runTests,
    app: openApp(appDir),
    baseline: baselineDir ? openApp(baselineDir) : null,
    testsPassed: null,
  };
  const selected: Check[] = opts.only?.length ? checks.filter((c) => opts.only!.includes(c.id) || opts.only!.includes(c.rule)) : checks;
  const violations: Violation[] = [];
  const seen = new Set<string>();
  for (const check of selected) {
    let findings;
    try {
      findings = check.run(ctx);
    } catch (err) {
      findings = [{ file: '', line: 0, message: `Check crashed: ${(err as Error).stack ?? String(err)}` }];
    }
    for (const f of findings) {
      const key = `${check.id}|${f.file}|${f.line}|${f.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      violations.push({ rule: check.rule, check: check.id, file: f.file, line: f.line, message: f.message });
    }
  }
  const order = (r: RuleKey): number => RULE_KEYS.indexOf(r);
  violations.sort((a, b) => order(a.rule) - order(b.rule) || a.file.localeCompare(b.file) || a.line - b.line || a.message.localeCompare(b.message));
  const counts = Object.fromEntries(RULE_KEYS.map((k) => [k, 0])) as Record<RuleKey, number>;
  for (const v of violations) counts[v.rule]++;
  return { violations, counts, total: violations.length, testsPassed: ctx.testsPassed };
}
