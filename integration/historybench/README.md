# Durable history measurements

Run the native executable from the workspace root with Blood 0.0.30. The default CI profile executes 32 workflow steps in memory and again on a temporary SQLite database. Every SQL case must produce exactly the same ordered records and final view as the memory reference. One JSON object per backend and size goes to standard output. Check the process exit status before accepting any results.

```sh
blood run historybench.main --release --frozen
blood run historybench.main --release --frozen -- sqlite full
blood run historybench.main --release --frozen -- postgres full
blood run historybench.main --release --frozen -- memory large
```

| Argument | Options |
| --- | --- |
| First | `memory` runs the reference alone. `sqlite` and `postgres` also run the selected database. |
| Second | `ci` uses 32 steps and three reopens. `full` uses 32, 256 and 1,024 steps with seven reopens each. The opt-in `large` release profile uses 4,096 steps and seven reopens. |

Use a fresh disposable local PostgreSQL database for each invocation. Supply the connection URL through `PLASMAFLOW_TEST_POSTGRES` with TLS disabled. The driver checks for preexisting journal relations before initializing the schema. It leaves the generated rows for independent verification. SQLite owns a temporary directory for the duration of one invocation. Both database modes use the same schema for successive sizes in a profile.

## Workload and checks

The [workflow](workflow.blood) records one reading, consults workflow time, waits for an absolute settlement deadline and invokes a typed credit operation. The local handler checks the dispatch fence, identity and request before returning a deterministic credit. The production runner uses the same fixed input and logical timestamps for every backend.

Each reading adds four history entries and six journal frames. The admission and final result add two more frames per workflow. For 1,024 steps the expected totals are 256 dispatches, 1,538 appends and 512 three-frame refreshes. The benchmark checks each runner stop, every dispatch, timer and command key, both fences of every record, all history entries, cumulative history bytes, workflow byte counters, terminal result and empty due queue. A physical SQL scan independently checks frame count and summed event octets.

Each activation and each new dispatch reads the coordinator head. Each dispatch also checks its own run head before the send and refreshes it afterward. The 1,024-step run therefore expects 1,537 coordinator reads and 512 run-head reads across its measured slices. An independent run requires no page reads or receipt lookups during those slices.

## Reading the results

- `frame_bytes` counts UTF-8 bytes of checksummed journal events, including admission and return. `history_bytes` counts canonical encoded history entries consumed by the SDK.
- `storage_bytes.before` and `after` measure the entire initialized database or set of relations around a case. SQLite reports page count times page size after a successful truncation checkpoint. PostgreSQL sums the total relation sizes of the run, event, queue and migration tables, including indexes and auxiliary storage. The values include earlier cases and allocated free space. WAL and process memory are excluded. Memory runs have no physical size field value.
- `append` times each underlying journal append through its acknowledgement. `appends_per_second` divides frame count by the sum of those spans.
- `drive` includes the runner, SDK replay, journal writes, local handler, encoding and measurement bookkeeping. It covers the alternating three-activation and two-activation slices and a final one-activation return. `runner_steps_per_second` uses total workflow steps and the sum of those slice durations. Follower reads and validation happen outside these spans.
- `refresh_three` measures a separate follower applying three frames at a time. Every timed call must read exactly one head, one page and three rows. The single-frame terminal refresh and the no-op refresh have their own checks outside the series.
- `full_open` reconstructs a new session from the complete journal. Each SQL sample uses a new connection or pool after closing the previous one. Connection setup and a readiness query happen before timing. The observer checks one head and precisely the pages needed for the full prefix. Database and operating-system caches may remain warm.
- `local_query_check` measures a local terminal query and full view comparison in 16 batches of 512 after one warm-up batch. It must cause zero journal calls.

Timing summaries use Blood's benchmark statistics on monotonic elapsed nanoseconds and per-thread allocations. Iteration counts include every measured operation. Heap bytes count cumulative allocation volume. The suite does not measure resident memory. Timing is descriptive. Correctness gates depend on exact content and work counts.

The production SDK replays the preceding workflow history on each activation. The larger profile deliberately retains that cost. Use `--release` for measurements and allow more time for `large`.
