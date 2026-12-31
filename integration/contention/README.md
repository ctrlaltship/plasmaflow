# SQL writer competition

Run the native executable from the workspace root with Blood 0.0.28. The default uses a new local SQLite database. PostgreSQL uses only the existing `PLASMAFLOW_TEST_POSTGRES` environment variable. Use a disposable local PostgreSQL database with TLS disabled. The PostgreSQL run installs the journal schema and leaves test rows for inspection.

```sh
blood run contention.main --release --frozen
blood run contention.main --release --frozen -- postgres
BLOOD_NO_VERDICT_CACHE=1 blood test integration/contention --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test integration/contention --engine native --release --frozen
```

## Race protocol

The parent closes the admitting connection before launching four writers and one reader. Each child has its own process, SQL pool and pipes. The database URL travels only through the inherited environment. In each round all writers reload the same prior fence, the observer checks the current queue registration and all five report readiness. The parent then releases every child, rotating release order across rounds. A child process stops on unexpected input or end of stream. The parent aborts and reaps outstanding children on failure.

The 144 timer transitions alternate scheduling a one-millisecond timer and waking it at the exact deadline. On half the transitions the writers compete on identical bytes under a shared key. On the other half every writer uses a different command ID against the same revision. The observer polls the due queue at a fixed horizon, sleeping one millisecond between unsuccessful scans. Every read must see the exact old or new registration. A final shared command requests an operation and removes the due registration. Only its fresh winner may receive a send permit. The test consumes that right without performing any external work.

Each round must have one fresh commit and exactly three duplicate receipts or three stale refusals. The parent reopens the database after all five children exit. It checks all 146 records in order, compares winning commands with the recorded receipts, checks that losing command keys are absent and replays the final authorization without a send right. It also checks the admission, recovered fence, completed steps, pending identity, operation, status, deadline and queue membership.

## Measurement boundaries

The first 16 timer transitions warm up the connections and the final authorization is a correctness check. The middle 128 rounds yield 512 timed attempts, 128 fresh commits, 192 duplicates, 192 stale refusals and 128 observer samples. Reported latencies are nearest-rank percentiles and maxima in nanoseconds.

- `apply` times each local session's mutation call, including encoding and SQL locking through commit. The three receipt classes have separate distributions.
- `first_scan` measures the observer's first due query. `visibility` runs from the observer's release to its first sight of the new registration, including polling delay. `scans` counts all timed observer queries.
- `simultaneous` counts rounds in which the four mutation intervals share a positive overlap on the machine's monotonic clock. Zero such rounds fails the workload.
- Wall throughput includes barriers, observer polling and reloading the next prefix from storage. This measures a synchronized same-run race with a growing history.
- After verification, the same parent database connection admits 1,024 independent runs. At populations of 64 and 1,024 the test reads 64 ordered rows per batch, checks every fence and measures 256 warm scans after 16 warmup queries. Scan throughput uses the sum of query durations. Admission throughput excludes scan time.
- A separate `cursor_scan` series traverses all 1,024 registrations without changing them. After one warm traversal it checks 16 full passes, including every tied run and each empty tail. Timing covers the 256 nonempty page reads.
- The drain repeatedly scans the first page, opens each run and commits completion. It must process every expected run in order exactly once and finish with an empty queue. Drain throughput includes scanning, verification, replay and commits.

The workload measures one host and one specific schedule family. It does not establish a general throughput ceiling or a latency service level.
