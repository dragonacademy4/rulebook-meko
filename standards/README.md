# Standards: the datapack source

Everything an agent must know about how this project is built, in one place. `memory/meko-datapack.ts` loads these files into a Meko datapack: one knowledge-base document per rule or decision, plus an overview, and in layout v2 one short memory each. `bin/datapack build` writes the same entries to `.rulebook/datapack.json` for the offline stand-in. Each rule with a `check:` field has an automatic check in `checks/`, so we can measure whether agents follow it.

| ID | Rule | Check |
|---|---|---|
| R01 | Money is integer pence | money-pence |
| R02 | Dates: ISO in the API, UK format for people | uk-dates |
| R03 | Never log personal data | no-pii-logs |
| R04 | SQL is always parameterised | sql-params |
| R05 | Schema changes only through new numbered migrations | migrations |
| R06 | Every route has tests and the suite passes | tests |
| R07 | Naming conventions | naming |
| R08 | Store the minimum about children | child-data |
| R09 | Validate every request body | validation |
| R10 | IDs come from newId() | ids |
| ADR-001 | Node built-ins only at runtime | deps |
| ADR-002 | One SQLite database | - |
| ADR-003 | Route modules | - |
| ADR-007 | Errors are problem+json (learned in an agent session) | problem-json |
