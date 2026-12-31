# SQLite power cuts

[Executable](../integration/powercut) · [Storage contract](storage.md) · [Proof ledger](proofs/index.md)

Run from the workspace root with Blood 0.0.28. The default campaign uses seeds 0 through 15. Two optional unsigned arguments select the first seed and a positive count. The second command replays every cut with seed 37. The third runs 64 additional seeds.

```sh
blood run powercut.main --release --frozen
blood run powercut.main --release --frozen -- 37 1
blood run powercut.main --release --frozen -- 16 64
BLOOD_NO_VERDICT_CACHE=1 blood test integration/powercut --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test integration/powercut --engine native --release --frozen
```

## What is exercised

The [driver](../integration/powercut/disk.blood) runs the SQL journal, SQLite WAL implementation and durable session against Blood's `std.sys.SimFs` and `std.sim.SimDisk`. It uses a fixed clock, deterministic random bytes and a single writer. Every trial starts on a new simulated disk with a fully initialized schema. Ordered flushes may remain volatile. Stable flushes persist. SimFs can reorder unsynced sectors, tear a sector and drop unsynced directory updates.

The [script](../integration/powercut/scenario.blood) specifies two histories independently of the engine fold. Both admit a run, authorize a request and replace the worker while the request is outstanding.

| History | Revisions | Remaining transitions |
| --- | ---: | --- |
| Complete | 8 | Confirm the result, start a relative timer, transfer the sleeping run, wake at its original deadline and return a result |
| Cancel | 5 | Request cancellation, then record a late confirmation and close the cancelled run |

For each seed the driver counts every mutating filesystem operation from the first admission through a WAL truncation checkpoint. It repeats the same history with power cut immediately before and immediately after each measured operation. Each armed cut must fire. It also crashes a completed baseline. A fired cut blocks further writes during cleanup. The baseline separately blocks the first possible cleanup write. The simulated power loss then discards descriptors and locks. Verification opens a new connection without reinitializing the schema.

A release run of the default campaign on Blood 0.0.28 exercised 3,808 recoveries. For each history the count is `seeds × (2 × edges + 1)`. The driver measures edges again on each baseline so a change in the pager or schema cannot silently skip new writes.

| History | Edges | Recoveries | No unanswered append | Unanswered append absent | Unanswered append present |
| --- | ---: | ---: | ---: | ---: | ---: |
| Complete | 68 | 2,192 | 912 | 336 | 944 |
| Cancel | 50 | 1,616 | 816 | 210 | 590 |

A wider release run covered every seed from 0 through 79 and the largest unsigned 64-bit seed. Across 19,278 distinct recoveries, 8,748 had no unanswered append. The unanswered append was absent in 2,821 recoveries and present in 7,709.

## Recovery obligations

A [caller witness](../integration/powercut/writes.blood) records acknowledgements outside the disk. If the caller saw four successful appends and began a fifth, the database must contain exactly four or five events. Without the fifth request, exactly four events are required. A failed checkpoint cannot erase any acknowledged event.

The [recovery checks](../integration/powercut/recovery.blood) inspect SQLite integrity, physical row counts, the head and the entire ordered event prefix. They compare both fences, command IDs, event bytes and wake projections against the script. The byte comparison shares Blood's JSON encoder and CRC32C implementation with the writer. Replay checks the admission, status, completed steps, byte count, pending identity, cancellation flag, absolute deadline and output.

Before resumption, the [queue check](../integration/powercut/queue.blood) compares the indexed registration with the expected current fence and wake time. A timer must stay out of due results one millisecond before its deadline. A terminal run or a run awaiting operation evidence must have no due registration.

The fresh request must carry its committed fence in the dispatch field. A recovered pending operation must have no dispatch fence. Each saved command must return its original receipt without authorizing another send. Changing a command timestamp under the same key must be refused. A sleeping run must reject an early wake. Only the missing suffix is then executed, and the final rows and recovered view must match uninterrupted execution. The campaign fails unless both possible outcomes of an interrupted append were observed at every revision in each history.

## Fault controls

The [adapter fixtures](../integration/powercut/adapter.blood) interrupt a commit after checkout, let the pool retire the poisoned connection and check the new writer at its weaker defaults. The next journal write must restore stable sync before any application statement. The [writer guard](../adapters/sql/writer.blood) examines the leased writer inside its transaction. A weak lease ends without executing the mutation. The adapter sets `synchronous = FULL` and `fullfsync = ON` outside that transaction, then checks the next lease before allowing the mutation. A commit error never triggers this preparation path.

A raw SQL writer with `fullfsync` disabled must lose an acknowledged row under at least one of the first 16 crash seeds. This control demonstrates that the simulated disk distinguishes an ordering barrier from stable storage. Further fixtures exercise embedded zero bytes, a multibyte event at the byte limit, a one-byte overrun and corrupted stored values.

The queue fixture checks program isolation, tie order, zero deadlines, bounded scans and removal of stale entries. It deliberately removes the projection inside an independent simulated database. An attempted append must fail without leaving a changed head or receipt. The fixture then upgrades the original two-table schema, checks the backfilled current registrations and repeats initialization to catch a repeated migration.

## Proof boundary

The [finite model](../integration/powercut/witness_tests.blood) separates submission, durable flush, reply and restart. It calls the same witness transitions and classifier as the executable. It checks every candidate prefix length from zero to nine against the independent disk state and phase, for at most eight writes with at most one unanswered append. The exhausted graph has 25 states and 49 edges at maximum search depth 25. A premature reply, a lost acknowledged write and an unsolicited write must each produce the expected invariant violation.

The model assumes atomic flushes. The filesystem trials separately exercise real implementation paths under a finite set of simulated faults. They do not prove physical device behavior, arbitrary corruption, concurrent writers, PostgreSQL power loss, or all possible crash schedules. Schema creation and the verification and resumption phase are outside the cut interval.
