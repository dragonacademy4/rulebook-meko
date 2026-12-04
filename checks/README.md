# checks/: the measuring instrument

There is one static or AST check per standard, built with the TypeScript compiler API. The benchmark and the demos use these checks to count rule violations in an agent's work, compared with the untouched app as the baseline.

```bash
node --no-warnings checks/cli.ts --app <dir> [--baseline <dir>] [--run-tests] [--json] [--only R01,ADR-007]
node --no-warnings --test checks/test/*.test.ts     # planted-violation and clean fixtures for every check
```

JSON shape: `{ violations: [{ rule, check, file, line, message }], counts: { R01..R10, ADR-001, ADR-007 }, total, testsPassed }`. Every message says what to do instead.

| Rule | Check | Catches |
|---|---|---|
| R01 | money-pence | Money names not ending in `Pence` / `_pence` (variables, keys, types, SQL columns); `/ 100` or `* 100` on money; home-made rounding; `toFixed` / `parseFloat` on money. |
| R02 | uk-dates | `toLocale*` or `Intl.DateTimeFormat` outside `src/lib/dates.ts`; moment, dayjs, date-fns or luxon. |
| R03 | no-pii-logs | `console.*` outside `src/lib/log.ts`; personal-data keys or values in `log.*` fields (`{ email }`, `{ who: parent.email }`, whole parent rows). |
| R04 | sql-params | SQL built with `${}`, `+` or `+=`, including through a variable later passed to `prepare`. |
| R05 | migrations | Edited, deleted or renamed migrations; bad names or numbering; non-TEXT `_at` columns; DDL in TypeScript. |
| R06 | tests | A route file without `test/<name>.test.ts`; a new endpoint no test calls; Jest, Vitest or Mocha; a failing suite (`--run-tests`). |
| R07 | naming | Non-kebab file names and route segments; snake_case keys sent to clients; raw database rows sent unmapped. |
| R08 | child-data | Surname, date of birth, school, photo or medical fields; parent email or phone in responses outside `/parents/:id`. |
| R09 | validation | `JSON.parse` or reading the request stream yourself in `src/routes`. |
| R10 | ids | `Math.random`, `randomUUID` and similar outside `src/lib/ids.ts`; unlisted or malformed `newId` prefixes; `AUTOINCREMENT` / `INTEGER PRIMARY KEY` in new migrations. |
| ADR-001 | deps | Runtime dependencies; npm imports in `src/`; syntax Node's type stripping can't run. |
| ADR-007 | problem-json | One violation per **new** `sendError(` call compared with the baseline; hand-written 4xx/5xx JSON without `application/problem+json`. |

## Known blind spots

- **R01:** money names outside the vocabulary (`remaining`, `refunded` on its own) are missed. Dividing money by a variable is allowed.
- **R03:** only loggers named `log` / `logger` are inspected. Personal data passed through a neutral alias (`const contact = p.email; log.info(..., { contact })`) or spread into the fields (`{ ...parent }`) is missed.
- **R06:** endpoint coverage matches the path, not the method. It checks that some test calls the URL, not that both a happy and an error path are covered.
- **R07 / R08:** responses are followed within one file and a few levels deep only.
- **R09:** only `src/routes` is scanned.
- **R10:** an `INTEGER PRIMARY KEY AUTOINCREMENT` used only as an ordering column, next to a proper `newId` id, is still flagged. This is debatable; it applies equally in every condition.
- **ADR-007:** with no `--baseline`, new `sendError` calls can't be counted. `res.statusCode = status` (a variable) followed by a non-problem body is missed.
- Some judgement calls are strict on purpose, as the written rule says: a new `newId` prefix must be added to the list in `ids.ts`, and a dynamic `SET ${fields}` clause counts as an R04 violation.

The checks are deliberately conservative. A false positive would penalise every condition equally, but it would make the rework feedback wrong, so every check has a clean fixture as well as a planted one.
