# Performance

Measure the cost of replay, a database commit and a full correctness check separately. Each has a different unit of work. The original measurements used Blood 0.0.28 (`43475fb3`) on an Apple M4 Pro with 48 GiB of RAM and macOS 26.7.5 on ARM64. Later runs identify their compiler separately. The host ran other workloads during sampling. Treat the results as a reproducible snapshot. Production latency depends on the deployment.

[Reproduction commands](testing.md#performance) · [Native samples](results/macos-arm64.json) · [Storage configuration](storage.md)

## Decisions and replay

```sh
blood bench benchmarks --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

Each row measures **one entire workload** in nanoseconds. The native harness calibrates batches and collects 21 samples. The percentiles describe the time per iteration across batches. They do not predict the tail latency of an individual request.

| Workload | Median (ns) | p95 (ns) |
| :--- | ---: | ---: |
| Replay 10 timer results | 94.65 | 107.95 |
| Replay 1,000 timer results | 8,712.79 | 10,135.40 |
| Borrow one 4 KiB result | 18.98 | 55.88 |
| Resolve 12 evidence and policy combinations | 4.18 | 11.71 |
| Check 16 combinations of fence fields | 11.92 | 15.59 |
| Check 32 delays near the deadline limit | 14.10 | 17.33 |

[Replay](../benchmarks/replay.blood) starts with a prepared in-memory history. Each iteration creates a cursor, compares requests, consumes the results and checks for unread history. The 4 KiB case reads the saved value's length through a borrow. It excludes payload decoding, copying, storage, transport and application code. [Decision workloads](../benchmarks/decisions.blood) consume distinct outputs and use optimization barriers inside the loops.

**Allocation limit.** All six workloads recorded zero heap allocations and zero buffer copies per iteration. A previous implementation cloned the saved reply and allocated 4,104 bytes for the 4 KiB case. The [regression test](../benchmarks/replay_tests.blood) enforces `@budget(max_heap_allocs: 0, max_buffer_copies: 0)` around replay of 1,000 prepared timer entries and the borrowed result. Building the history is outside this budget.

### Replaying a growing history

A history tracks how many leading steps have valid descriptors. On an exact match, replay can reuse that check. It still compares the full request and checks recorded failures. Rewinding shortens the count.

[These measurements](results/prefix.json) compare nine pairs of Blood 0.0.30 processes. The order alternates. Each time is the median of nine runs of 21 batches on one shared host. All twelve workload checksums matched in every pair.

```sh
blood bench benchmarks packages/scenarios --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Workload | Before (ns) | After (ns) |
| :--- | ---: | ---: |
| Append 64 timers | 3,255 | 3,774 |
| Replay after each append (2,080 entries) | 45,125 | 26,832 |
| Replay 1,000 timer results | 16,850 | 10,792 |
| Borrow one 4 KiB result | 35.57 | 21.66 |
| Replay a scoped report | 83.64 | 22.18 |
| Replay a 64-step rehearsal | 109,546 | 115,035 |

Appending now includes validation. Each history stores one extra 64-bit count. Replaying a saved report now avoids one 64-byte allocation. Both append alone and the full rehearsal were slower in this sample.

The [64-report benchmark](results/address.json) recorded 10 allocations per history, down from 74. Checking [address length](../packages/definition/address.blood) without rendering the path saved 4,096 bytes per history.

All nine pairs favored the new check. Median time fell from 8.33 to 6.05 µs. The timer-only control was faster in four pairs.

### Step and scope counters

The [SDK](../packages/sdk/occurrences.blood) keeps the first name and count in the current scope. A second name uses a map. Both the step and child counters reset on every exit.

The [second comparison](results/occurrences.json) isolates this change. Each row measures a full 64-step rehearsal on Blood 0.0.30 across nine alternating pairs. All five workload checksums matched.

| Timer names | Before (ns) | After (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| One repeated name | 118,108 | 104,325 | 16 → 11 |
| Two alternating names | 125,964 | 111,222 | 16 → 16 |
| 64 distinct names | 130,892 | 132,081 | 26 → 26 |

Using one name saved 688 bytes per rehearsal. With 64 distinct names, four pairs were faster and five were slower. Timing varies on a busy machine.

### Claims in a parked batch

The [engine](../packages/engine/transition.blood) keeps an unchanged step on the run. Preparing a claim now allocates zero bytes, down from 8,200. A full 64-task rehearsal at width eight allocated 474,686 bytes instead of 1,524,286.

```sh
blood bench packages/scenarios -k batch_64 --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Workload | Before (ns) | After (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| Prepare one claim | 332.53 | 235.86 | 1 → 0 |
| Rehearse 64 tasks | 223,246 | 207,812 | 847 → 719 |

In [nine alternating pairs](results/claims.json), claim preparation was faster in all nine and rehearsal in seven. Rehearsal p95 rose from 0.97 to 1.16 ms on the shared host.

A separate check ran 2,048 rehearsals per process. CPU time fell in all 30 pairs. The median fell from 465 to 435 ms per process. Elapsed time improved in 21 pairs.

### Confirming an operation

The [engine](../packages/engine/completion.blood) can prepare a reply without copying the input. With a 64 KiB argument, heap use fell from 65,544 bytes to zero. A one-byte argument needed no allocation in either version.

```sh
blood bench packages/engine -k confirm_ --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| 64 KiB | 1,191.30 → 251.66 | 12,277.18 → 1,976.84 | 1 → 0 |
| 1 byte | 241.89 → 237.66 | 3,038.76 → 1,514.04 | 0 → 0 |

The [nine pairs](results/confirmation.json) on Blood 0.0.30 measure preparation only. They exclude journal writes and provider calls. Arrows compare the median of each statistic before and after the change. Scheduling varied on the shared machine.

The larger input was faster in eight pairs and the smaller input in five.

We also measured CPU time in 30 process pairs per input. For 65,536 large confirmations, the median fell from 85.7 to 21.0 ms. CPU time fell in all 30 pairs. For 262,144 small confirmations, the median fell from 71.7 to 66.0 ms, with 26 pairs improving.

### Checking retry permission

An observation can lead to another provider call. The [preflight](../packages/engine/call.blood) checks the active attempt and the recorded evidence. It leaves the argument on the run. With a 64 KiB argument, this saved 65,544 heap bytes per check.

```sh
blood bench packages/durable -k retry_preflight_ --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| 64 KiB | 895.80 → 10.86 | 7,090.28 → 22.44 | 1 → 0 |

The [measurements](results/retry.json) cover one eligible replacement before a commit. In a separate CPU test, each process checked the same request 262,144 times. Median CPU time fell from 232.6 to 4.0 ms. Both CPU and elapsed time fell in all 30 process pairs.

### Confirming a parallel task

The [engine](../packages/engine/groups.blood) checks the claim and reads the task’s cancellation state before accepting evidence. It can do both without copying the original argument. With a 64 KiB argument, heap use fell from 65,912 to 368 bytes per confirmation. The engine still validates the JSON reply.

```sh
blood bench packages/engine -k task_confirmation_ --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| 64 KiB | 1,249.98 → 312.46 | 6,302.83 → 1,487.76 | 3 → 2 |

The [measurements](results/task-reply.json) cover preparation of a Boolean result before the journal write. In a separate CPU test, each process prepared 65,536 results. Median CPU time fell from 90.4 to 25.9 ms. Both CPU and elapsed time fell in all 30 process pairs.

### Recording a provider failure

The [engine](../packages/engine/operations.blood) moves a 64 KiB partial result into the prepared failure. The measurement includes a fresh provider payload, JSON validation and the scoped step address. It ends before the journal write.

```sh
blood bench packages/engine -k failure_64k --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| 64 KiB | 9,179.69 → 8,496.70 | 20,708.33 → 34,603.17 | 5 → 4 |

In all nine [pairs](results/failure.json), heap use fell from 502,920 to 437,376 bytes and the median fell. The p95 rose in five pairs on the shared host. A separate test prepared 16,384 failures per process. Median CPU time fell from 154.4 to 141.3 ms, with lower CPU time in all 30 pairs and lower elapsed time in 27.

### Checking opaque JSON

The [validator](../packages/codec/json.blood) scans common strings and keywords in place. The first four rows measure validation on prepared inputs. The last two include the engine work needed to prepare a journal entry.

```sh
blood bench packages/codec packages/engine --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap bytes |
| :--- | ---: | ---: | ---: |
| ASCII, 64 KiB | 6,217.86 → 2,029.92 | 29,721.19 → 3,345.60 | 371,832 → 0 |
| UTF-8, 64 KiB | 6,206.46 → 2,033.57 | 35,393.03 → 2,275.78 | 371,832 → 0 |
| Final newline, 64 KiB | 10,187.34 → 2,030.43 | 58,536.58 → 3,850.68 | 699,457 → 0 |
| Three keywords | 234.75 → 6.47 | 1,087.61 → 10.59 | 1,104 → 0 |
| Failure with partial result, 64 KiB | 10,827.78 → 4,113.99 | 23,116.82 → 7,031.03 | 437,376 → 65,544 |
| Parallel confirmation, 64 KiB | 335.93 → 252.99 | 1,016.49 → 374.19 | 368 → 0 |

The [nine pairs](results/scalar.json) alternate which revision runs first. One keyword iteration checks `true`, `false` and `null`. Both serial confirmation controls stayed near 184 ns. The failure path still allocates the fresh provider payload.

A separate run prepared 16,384 failures per process. Median CPU time fell from 140.1 to 73.9 ms. CPU and elapsed time fell in all 30 pairs on this shared host.

### Preparing an inbox reply

The [engine](../packages/engine/inbox.blood) encodes the reply directly from the pending inbox update. These measurements include building the journal entry and stop before storage. A full page used 66 heap allocations, down from 131.

```sh
blood bench packages/engine -k bench_inbox_reply_ --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap bytes |
| :--- | ---: | ---: | ---: |
| Boolean signal | 366.65 → 370.66 | 380.30 → 485.10 | 104 |
| Signal, 64 KiB | 10,804.12 → 9,671.37 | 13,160.48 → 19,390.42 | 196,721 → 131,177 |
| 64 messages, 4 KiB each | 61,230.47 → 51,769.04 | 63,297.36 → 58,738.61 | 806,298 → 537,490 |

Across [nine pairs](results/inbox-reply.json), both large inputs had lower median latency in seven pairs. The p95 rose in seven pairs for the large signal and eight for the Boolean signal. The small input showed no consistent improvement.

Separate CPU tests include process startup. For 2,048 pages per process the median fell from 133.4 to 112.2 ms. For 8,192 large signals it fell from 92.6 to 82.1 ms. Both workloads used less CPU time in all 30 pairs on this shared host.

## Acknowledged journal writes

Each [storage run](../integration/conformance/measure.blood) first passes the [live contract](storage.md#run-the-contracts). It uses an open connection, a fresh run ID, ten warm-up commits and 100 measured commits in sequence. Timing begins immediately before `commit` and ends when the transaction returns. Each call must acknowledge a fresh event. The client sorts elapsed times and reports nearest-rank percentiles. Connection setup, schema creation and fixture checks are outside the timed interval.

| Run | SQLite p50 (ms) | SQLite p95 (ms) | PostgreSQL p50 (ms) | PostgreSQL p95 (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.748 | 2.030 | 5.610 | 19.323 |
| 2 | 0.789 | 1.672 | 6.024 | 24.497 |
| 3 | 0.822 | 4.415 | 4.742 | 16.693 |

SQLite uses a local temporary file, WAL and `synchronous = FULL`. PostgreSQL 16.14 runs in Docker over loopback. The latter timings include the driver, virtualization and network path. The workloads cover one writer and one event per transaction. They establish neither peak throughput nor a relative ranking of the two databases.

## Recovery as a history grows

The [history workload](../integration/historybench) records workflow time, parks timers and calls a typed operation. It compares every journal record and final result with memory. Each size includes seven full reopens and multiple three-record refreshes of an existing session. [Raw measurements](results/history.json) include allocations and file or relation sizes.

| Backend | Workflow steps | Journal records | Encoded event bytes | Median full reopen | Median refresh |
| :--- | ---: | ---: | ---: | ---: | ---: |
| SQLite | 32 | 50 | 13,663 | 0.335 ms | 177 µs |
| SQLite | 256 | 386 | 107,567 | 2.345 ms | 176 µs |
| SQLite | 1,024 | 1,538 | 433,478 | 5.217 ms | 190 µs |
| SQLite | 4,096 | 6,146 | 1,740,398 | 19.500 ms | 191 µs |
| PostgreSQL | 32 | 50 | 13,663 | 2.496 ms | 636 µs |
| PostgreSQL | 256 | 386 | 107,567 | 9.703 ms | 499 µs |
| PostgreSQL | 1,024 | 1,538 | 433,478 | 15.029 ms | 269 µs |

A full open reads every revision captured at the start. The SQL reader uses the contiguous revision range of each requested page to bound the join and length checks. A short or missing suffix cannot satisfy recovery before the captured head. A refresh starts from a known revision. The in-memory query of these completed runs made no measured heap allocations.

The PostgreSQL run used a disposable local database. SQLite used a temporary file. Host contention varied between samples. These measurements describe the recorded workload, including scheduler noise. Use the same command, machine and database settings to evaluate a change. See also [worker session caching](dispatch-cache.md) and [concurrent writer methodology](../integration/contention).

### Cost of checking ownership

The [paired measurements](results/owner-checks.json) compare release builds on a shared Apple M4 Pro with Blood 0.0.30. Nine pairs alternate which build runs first. The [history workload](../integration/historybench) checks each timer, result and dispatch. The [coordination workload](../integration/remotecoordination) checks repeated waits and child turns. Both record elapsed time and allocation volume.

An independent workflow now checks the coordinator head before granting work. A fresh send checks both heads again. The 1,024-step run makes 1,537 coordinator reads and 512 run-head reads across its measured slices. An owned child also requires a live parent at each attached level. The serial timings exclude that additional work.

The [ancestor workload](../integration/remotecoordination/owner_bench.blood) measures repeated authorization after one warm-up. In [21 alternating pairs](results/ancestor-status.json), all nine cases needed zero pages and zero heap allocations with unchanged heads. A check at depth 32 with 129 records per ancestor previously read 160 pages and allocated 11,719,168 bytes.

The same check still reads 32 ancestor heads and the coordinator head. Cancelling the root reads its 130 records across five pages and blocks the child. These figures cover the in-memory ownership check alone.

## Worker dispatch

```sh
blood run dispatchcachecheck.main --release --frozen
```

The [dispatch workload](dispatch-cache.md#check-the-behavior-and-measure-it) used 10 alternating pairs of release processes on a shared Apple M4 Pro with Blood 0.0.28. Each executable compared read, page and append calls with and without a cached prefix, at four and 256 saved steps. All 80,640 timed calls checked response bytes and final state. The [measurements](results/dispatch-change.json) report per-process medians and p95 values, allocation counts and volumes.

| 256 saved steps | Median µs, `d891d63` → format 2 | Allocations per call | Bytes saved per call |
| --- | ---: | ---: | ---: |
| Read, replay | 371.36 → 368.89 | 1,314 → 1,055 | 68,120 |
| Page, replay | 372.27 → 369.42 | 1,315 → 1,056 | 68,184 |
| Append, replay | 387.24 → 382.81 | 1,358 → 1,092 | 70,292 |
| Read, cached | 2.04 → 2.02 | 3 → 2 | 72 |
| Page, cached | 2.65 → 2.50 | 4 → 3 | 136 |
| Append, cached | 3.77 → 3.73 | 8 → 7 | 264 |

The table shows medians of batch medians. A [typed frame comparison](../packages/codec/json.blood) uses the canonical encoder in a 512-byte stack buffer for small inputs. Only the [first parent binding](storage.md#parent-binding) changes the journal envelope. Every pair used fewer allocations in all twelve cases. Timing ranges overlap. The journal was in memory with no registered parent, and the measurements exclude network and SQL latency.

### Preparing a grant check

The [worker](../packages/agent/authority.blood) keeps the original request until it checks the reply. Borrowing the submitted operation saves one allocation and 65,544 bytes for a 64 KiB argument.

```sh
blood bench packages/agent -k prepare_grant_64k --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

| Input | Median (ns) | p95 (ns) | Heap allocations |
| :--- | ---: | ---: | ---: |
| 64 KiB | 893.41 → 1.78 | 3,456.76 → 9.40 | 1 → 0 |

The [nine paired runs](results/grant.json) time preparation alone. Encoding, transport, comparing the returned bytes and running the provider remain separate costs.

## Finite workflow checks

```sh
blood bench packages/certify --frozen --samples 9 --warmup-ms 100 --min-ms 100 --json
blood bench packages/catalog -k read_declaration --frozen --warmup-ms 120 --min-ms 150 --samples 11 --json
blood bench integration/authorproof --frozen --warmup-ms 100 --min-ms 100 --samples 9 --json
```

The [checker workloads](../packages/certify/bench_tests.blood) visit the same continuation with distinct Boolean reply histories. Five requests produce 63 prefixes. Eleven produce 4,095, just below the limit of 4,096. A [comparison](../packages/certify/bench_compatibility_tests.blood) checks both releases before matching decisions. The following measurements count cumulative heap bytes and buffer copies per invocation. Peak live memory is a different quantity. The [raw batch results](results/workflow-checks.json) include source revisions, iteration counts, timings, allocations and checksums for eight workloads. Divide each batch duration by its iteration count to compare time per invocation.

| Workload | Cloned histories (B) | Reusable path (B) | Reusable path and worker (B) | Buffer copies before → after |
| :--- | ---: | ---: | ---: | ---: |
| 63 prefixes | 205,560 | 52,264 | 9,608 | 60 → 0 |
| 4,095 prefixes | 13,938,096 | 2,834,784 | 18,112 | 4,092 → 0 |
| 160 preconditions over 63 prefixes | 214,992 | 54,312 | 11,656 | 90 → 0 |
| Diagnose a violation and replay it | 226,750 | 63,502 | 17,406 | 90 → 0 |
| Compare equivalent releases | 413,488 | 106,896 | 21,584 | 120 → 0 |
| Compare and replay a difference | 431,936 | 120,208 | 28,016 | 120 → 0 |

The [traversal](../packages/certify/traversal.blood) keeps one synthetic history and saves an instruction and depth at each fork. It still runs the worker for every prefix. The [refinement check](../packages/certify/traversal_refinement_tests.blood) rebuilds the expected histories independently. The [path budget](../packages/history/path_tests.blood) requires zero new allocations and copies when switching a prepared reply.

The [worker](../packages/worker/activator.blood) reuses the storage for empty occurrence counters while building a fresh replay cursor for each activation. The largest workload went from 25,963 heap allocations to 33. A [regression test](../packages/worker/activator_tests.blood) replays 1,000 occurrences of one timer name. The first activation and every reuse must complete without heap allocations or buffer copies. All six output checksums matched across implementations. Shared-host timing varied too much to attribute a latency change to this optimization.

The [declaration benchmark](../packages/catalog/bench_tests.blood) reads a formatted document containing one workflow, an operation and a numeric argument. The earlier CLI reader used 336 allocations and 60,060 bytes. The [shared reader](checks.md#load-a-declaration-from-blood) used 56 allocations and 22,972 bytes with the same compiler, build mode and fixture. Both returned the same checksum. Parsing excludes file access, release publication and admission. The [small record budget](../packages/codec/source_tests.blood) checks that duplicate detection on prepared records of up to four fields needs no heap allocation. Larger records use a set.

The [64-case replay workload](../packages/certify/bench_replay_tests.blood) performs the initial check and replays every edge of a chain of deadlines. It validates 2,080 trace steps and 64 endpoints. Preparing a fresh plan for each trace used 7,325 allocations and 5,903,385 bytes. [Reusing the inspection](checks.md#reuse-a-check-from-blood) and clearing the scratch history between cases used 217 allocations and 222,281 bytes. Both implementations returned the same checksum. This workload excludes CLI parsing, file access and fixture serialization.

The [author proof workload](../integration/authorproof/bench.blood) rebuilds the [three-branch domain](proofs/index.md#shortest-counterexamples) for each iteration. It includes the independent search, worker replay, 201,204 property results and three negative controls. Compilation and process startup are outside the timed region.

### Replaying multiple findings

One [inspection](../packages/certify/diagnostics.blood) replays a counterexample for each failing rule and one reachable wait per dependency. The worker reserves a single history for the longest trace. Every replay starts at the entry instruction. The inspector [transfers each waiting prefix](../packages/certify/waits.blood) into the report’s progress evidence without copying the trace.

The [allocation test](../packages/certify/diagnostics_tests.blood) rejects a malformed second hop and checks the next two witnesses with no new heap allocations on the prepared Boolean fixture.

The [workload](../packages/certify/bench_diagnostics_tests.blood) applies 64 independent rules across eight checkpoints. Each rule fires 16 times. Together the 64 counterexamples contain 480 steps. The [raw results](results/diagnostic-replay.json) record the source revisions and matching checksums. The byte counts below measure cumulative allocation per invocation.

| Workload | Allocations before | Allocations after | Bytes before | Bytes after |
| :--- | ---: | ---: | ---: | ---: |
| 64 failing rules | 598 | 147 | 308,348 | 61,500 |
| One failing rule | 69 | 59 | 17,406 | 16,030 |
| 64 coverage paths | 217 | 212 | 222,281 | 221,593 |
| Three-branch proof | 1,551,277 | 1,043,137 | 343,384,994 | 246,502,034 |

For a separate CPU measurement, build `authorproof.main` with `--release --frozen` at each recorded revision. Warm each binary once, then run 12 pairs of fresh processes, alternating which binary starts first. On the shared Apple M4 Pro, median user plus system CPU time fell from 186.8 ms to 177.6 ms. The new binary used less CPU time in all 12 pairs. Median elapsed time increased from 296.0 ms to 314.5 ms, with overlapping ranges under load. These figures describe the verification workload and do not predict production workflow latency.

After a complete inspection, [prepared replay](../packages/certify/replay.blood) checks each trace in one worker activation. The 64 coverage paths now need 64 replay activations instead of 2,144. The 64 failing rules need 64 instead of 544. [Both measurements](results/replay-prepared.json) preserve the checksums and allocation counts. Initial inspection still checks every prefix. Standalone replay checks each hop.

## Development checks

```sh
BLOOD_JOBS=2 BLOOD_THREADS=3 BLOOD_NO_VERDICT_CACHE=1 BLOOD_TEST_TIMEOUT_MS=900000 blood run measure.main --frozen
```

The [measurement program](../tools/measure/main.blood) warms each command once, then records five successful executions. Elapsed time includes process startup and all child processes.

At `90c2acb`, Blood 0.0.30 ran 766 tests per engine, including 56 in the verification directory. The shared Apple M4 Pro reused build artifacts with the test verdict cache disabled.

The [CI matrix](../.github/workflows/ci.yml) reports the current count and slowest tests on each engine.

| Workload | Median (ms) | Range (ms) |
| :--- | ---: | ---: |
| Type and ownership check | 149 | 131–155 |
| Lint | 2853 | 2102–3135 |
| Package boundaries | 11515 | 10625–13153 |
| VM verification | 48668 | 43614–76107 |
| Release verification | 1418 | 1272–1750 |
| VM tests | 798793 | 679561–1063406 |
| Native tests | 15427 | 12683–16437 |
| Release tests | 20673 | 14061–26596 |

The [package checker comparison](results/boundaries.json) used Blood 0.0.30 and the same 100 packages. Checking four manifests at a time reduced the median from 14.04 s to 9.42 s. Seven of nine pairs were faster. The later check for explicit capability lists is outside this measurement.

## Authenticated network calls

```sh
BLOOD_THREADS=2 blood run networkbench.main --release --frozen
```

The [workload](../integration/networkbench) times a fresh IPv4 loopback connection, authentication, one worker request, an equal-size reply and cleanup. TLS includes a new handshake and certificate check. Each process runs the two profiles in order. Ten warmups precede 100 calls per size. The client checks every byte outside the timer. The listener must report 330 authenticated replies with no interruptions or rejections per profile. No journal or external provider is involved.

The [paired results](results/network.json) use Blood 0.0.28 in release mode on a shared Apple M4 Pro with two pool threads. Each time below is the median of nine per-process nearest-rank percentiles. Memory counts cumulative heap allocation on the client thread only. The ranges in the results file reflect substantial host contention.

| Profile | Payload each way | p50, µs | p95, µs | Allocations | Allocated bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Loopback | 32 B | 130 | 321 | 14 | 1,192 |
| Loopback | 4 KiB | 164 | 331 | 14 | 17,333 |
| Loopback | 256 KiB | 998 | 1,844 | 15 | 1,180,605 |
| TLS | 32 B | 468 | 876 | 23 | 22,109 |
| TLS | 4 KiB | 455 | 1,294 | 24 | 38,414 |
| TLS | 256 KiB | 1,839 | 3,652 | 29 | 1,449,036 |

Twelve alternating pairs compared the original loopback implementation with the shared network layer across 7,920 calls. Client allocation counts and volumes stayed identical. A separate nine-pair comparison toggled only the [receive reservation](../adapters/network/packet.blood) across 11,880 calls. A validated frame can reserve its remaining bytes after 64 KiB have arrived. At 256 KiB the change saved one allocation and 262,152 bytes per call in every pair, reducing allocation volume by 18.17% on loopback and 15.32% over TLS. Smaller messages stayed unchanged. Timing ranges overlap, so the evidence supports an allocation improvement only.

The [two-client benchmark](concurrent-ingress.md#recorded-results) compares serial service and a two-lane listener on each adapter. It validates every reply, requires overlapping client intervals and measures from the first start through the last finish.

The [single-owner measurements](queued-results.md) hold listener width at two and change only how calls reach the handler. All 26,400 replies matched. The median paired ratio of queued to direct throughput was 0.929 on loopback and 0.992 over TLS. The measured workload echoes 4 KiB without storage I/O. Wide ranges on a busy machine limit the comparison.

## Workloads across packages

```sh
blood bench benchmarks packages integration/transport --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
```

The [Blood 0.0.30 results](results/blood-0.0.30.json) cover three runs of 66 workloads with 21 batches each. All runs agreed on checksums, allocations and buffer copies. The raw times include delays on the shared host.

This command runs the decision workloads and the benchmarks defined alongside their owners. [Admission](admission.md), [release comparison](compatibility.md), [inbox](inbox.md), [operations](operations.md), [parallel claims](parallel.md), [coordination](coordination.md), [projections](authoring.md), [audit](audit.md) and [transport](transport.md) document their fixtures. Check the return values and allocation budgets before drawing conclusions from timing.

## Reviewing a performance change

Use the same compiler, build mode, machine, power settings and fixture sizes on both revisions. Alternate measurements on an idle host and retain the batches with `--json`. Inspect the distribution and the output checksums before attributing a change to the code. CI runs a short benchmark and enforces the deterministic allocation budget. Wall-clock times on shared runners are observations only.

The next workloads cover concurrent writers, long histories with checkpoints, crash recovery and end-to-end execution. See the [delivery gates](roadmap.md).
