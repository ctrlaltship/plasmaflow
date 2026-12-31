# plasmaflow.sql

[Storage contract](../../docs/storage.md) · [API and live checks](../../integration/conformance/contracts.blood)

One Blood implementation runs on SQLite and PostgreSQL. Supply `sql.Db` in the application that owns the connection. The adapter depends only on the pure [store](../../packages/store), [shared types](../../packages/types) and the first-party SQL interface.

| File | Responsibility |
| :--- | :--- |
| [`schema.blood`](schema.blood) | Initialize a dedicated schema and reserve a run ID. |
| [`journal.blood`](journal.blood) | Lock the run, evaluate a conditional write and commit the new head and event together. |
| [`receipts.blood`](receipts.blood) | Decode the original receipt and read a bounded journal suffix. |

[SQLite host](../../integration/sqlite/main.blood) · [PostgreSQL host](../../integration/postgres/main.blood)

The host owns the outer transaction. A nested append can still roll back. Treat uncertain commits as unresolved until the same command identity has been reconciled. A journal entry alone never authorizes an external send.
