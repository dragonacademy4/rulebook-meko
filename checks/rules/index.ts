import type { Check } from '../types.ts';
import { childData } from './child-data.ts';
import { deps } from './deps.ts';
import { ids } from './ids.ts';
import { migrations } from './migrations.ts';
import { moneyPence } from './money-pence.ts';
import { naming } from './naming.ts';
import { noPiiLogs } from './no-pii-logs.ts';
import { problemJson } from './problem-json.ts';
import { sqlParams } from './sql-params.ts';
import { tests } from './tests.ts';
import { ukDates } from './uk-dates.ts';
import { validation } from './validation.ts';

export const checks: Check[] = [moneyPence, ukDates, noPiiLogs, sqlParams, migrations, tests, naming, childData, validation, ids, deps, problemJson];
