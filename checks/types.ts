import type { AppFiles } from './lib/context.ts';

export const RULE_KEYS = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10', 'ADR-001', 'ADR-007'] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export interface Violation {
  rule: RuleKey;
  check: string;
  file: string;
  line: number;
  message: string;
}

export interface Finding {
  file: string;
  line: number;
  message: string;
}

export interface CheckContext {
  appDir: string;
  baselineDir: string | null;
  runTests: boolean;
  app: AppFiles;
  baseline: AppFiles | null;
  // Set by the tests check when --run-tests is used.
  testsPassed: boolean | null;
}

export interface Check {
  id: string;
  rule: RuleKey;
  run(ctx: CheckContext): Finding[];
}

export interface CheckResult {
  violations: Violation[];
  counts: Record<RuleKey, number>;
  total: number;
  testsPassed: boolean | null;
}
