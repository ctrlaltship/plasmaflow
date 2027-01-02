# Testing and review

Run commands from the workspace root with [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30). The [CI workflow](../.github/workflows/ci.yml) verifies the pinned archive, fetches locked packages and rejects lockfile drift.

## Fast development checks

```sh
blood pkg fetch
blood check --frozen
blood lint --frozen
blood run boundaries.main --frozen
blood run onboarding.main --frozen
blood run supervisiondemo.main --frozen
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json
```

The dependency check runs the same `blood` executable found on `PATH`. It rejects unlisted packages, unexpected edges, missing edges, cycles and additional ambient capability grants. See the [policy and limits](packages.md#enforcement).

## Full test matrix

```sh
export BLOOD_NO_VERDICT_CACHE=1
blood test --engine vm --frozen
blood test --engine native --frozen
blood test --engine native --release --frozen
```

Run these commands sequentially in a workspace. An overlapping compiler operation can supersede an active test selection. Refusals, missing tests, broken builds, runtime traps and unproved obligations are failures.

| Scope | Checks |
| :--- | :--- |
| [Example](../examples/onboarding/workflow_tests.blood) | Both branches, exact mailbox contents, single account creation and activation budget |
| [Protocol](../tests/protocol_tests.blood) | Timer replacement, overflow, replay divergence, malformed remote frames, duplicate and cancelled proposals, stale writes and late receipts |
| [Proofs](proofs/index.md) | Exhaustion, fairness, counterexamples, output refinement and implementation boundaries |
| [Package rules](../tools/boundaries/rules_tests.blood) | Strict topological order, self-cycles, longer cycles, test edges and exact dependency sets |
| [Performance checks](../benchmarks/replay_tests.blood) | Complete consumption and a zero-allocation budget around replay of prepared histories |

Run the proof package on its own when changing a transition.

```sh
blood test verification --engine vm --frozen
blood test verification --engine native --release --frozen
```

## Workflow verification and native hosts

```sh
blood test packages/certify packages/catalog tools/plasmaflow --engine vm --frozen
blood run plasmaflow.cli.main --frozen -- replay examples/checks/broken.json --property approval-first
blood run plasmaflow.cli.main --frozen -- compare examples/checks/review.json examples/checks/review-reordered.json
blood run authorproof.main --release --frozen
blood run relationsproof.main --release --frozen
blood run handoffproof.main --release --frozen
blood run fanoutproof.main --release --frozen
blood run executorcheck.main --release --frozen
blood run transportcheck.main --release --frozen
blood run tlscheck.main --release --frozen
BLOOD_THREADS=4 blood run ingresscheck.main --release --frozen
blood run distribution.main --release --frozen -- check
blood run agentcheck.main --release --frozen
blood run checkedagentcheck.main --release --frozen
blood run remoteparallel.main --release --frozen
blood run remotecoordinationcheck.main --release --frozen
blood run remoteturncheck.main --release --frozen
blood run dispatchcachecheck.main --release --frozen
```

The [author checks](checks.md) run offline. The replay example reproduces a violation without calling a provider. The [comparison](compatibility.md) checks two versions on a single submission. CI also checks the failure, inconclusive and invalid exit codes, exports fixtures and replays them.

The [author proof](proofs/index.md#shortest-counterexamples) checks 3,726 small workflows against a separate breadth-first search. The regular tests cover a merge where the shortest violation is discovered second. Run the full proof with the command above. It needs no database, network or filesystem access.

The [child proof](../integration/relationsproof) and [handoff proof](remote-recovery.md) reopen native memory journals. The latter checks a change of worker on either side of the final authorization read. The [executor exercise](executor.md) verifies overlapping callbacks, admission, cancellation and ownership changes with real tasks. The [transport](transport.md) and [agent](agent.md) exercises bind loopback sockets. The [TLS exercise](tls.md) checks identity, cancellation and framing. The [concurrent listener checks](concurrent-ingress.md) exercise stalled peers and shutdown with admitted work. The [process example](distributed-example.md) restarts a SQLite host and transfers the run to a replacement worker. The worker checks include [finite admission](remote-admission.md), [parallel callbacks](remote-parallel.md), [coordinator ownership](remote-coordination.md) and [lease scheduling](remote-scheduling.md). The [cache contract](dispatch-cache.md) compares the replies of both host implementations before measuring their cost.

## Live databases

```sh
blood run memorycheck.main --release --frozen
blood run powercut.main --release --frozen
blood run sqlitecheck.main --release --frozen
blood run replicas.main --release --frozen
blood run contention.main --release --frozen
blood run pgcheck.main --release --frozen
blood run replicas.main --release --frozen -- postgres
blood run contention.main --release --frozen -- postgres
```

The PostgreSQL commands require `PLASMAFLOW_TEST_POSTGRES` pointing to a dedicated local test database. [Create a disposable instance](storage.md#run-the-contracts). Both SQL drivers close and reopen their connections, run the [shared contracts](../integration/profiles) and measure acknowledged writes. The [process interruption suite](../integration/crash) exercises [26 cuts per backend](storage.md#process-interruptions). [Two active hosts](storage.md#two-active-hosts) exercise the worker handoff against the same database. [Contention](../integration/contention) uses competing processes. [Power-loss simulation](powercut.md) covers a separate SQLite failure model. Unit and proof tests require no running database.

## Performance

```sh
blood bench benchmarks packages integration/transport --frozen --samples 21 --warmup-ms 100 --min-ms 200 --sums benchmarks/checksums.tsv --save .blood/benchmarks.json
blood run costs.main --release --frozen -- .blood/benchmarks.json
BLOOD_THREADS=2 blood run networkbench.main --release --frozen
BLOOD_THREADS=4 blood run networkbench.main --release --frozen -- concurrent
BLOOD_THREADS=4 blood run networkbench.main --release --frozen -- queued
BLOOD_NO_VERDICT_CACHE=1 blood run measure.main --frozen
```

CI checks the [expected result](../benchmarks/checksums.tsv) of each benchmark and fails if a workload disappears. When changing a workload, verify its new result independently before updating the checksum.

The [memory check](../tools/costs) compares allocations, heap bytes and buffer copies per iteration with [reviewed limits](../benchmarks/memory.json). Every expected workload must occur once. Lower values pass. A fractional allocation exceeds a zero limit.

Review the timing distribution separately in the native job summary. If a counter increases, explain the change and include before and after results before raising its limit.

[Workload definitions and measured results](performance.md) describe what is timed. Recheck regressions on an idle host before drawing conclusions from elapsed time.

## Reviewing changes

1. Trace the new behavior from request through validation, ownership transfer, committed facts, replay and cleanup. Write the refusal and duplicate paths alongside the successful one.
2. Keep the affected package's dependencies minimal. Update the policy only when the ownership change justifies a new edge. Never add a reverse dependency for a test.
3. For a state transition, extend the model and prove its connection to the observable implementation. Add a negative control that fails for the intended reason.
4. For a storage change, exercise both drivers including rollback and reopen. Preserve version compatibility or add a fail-closed migration.
5. Update the [delivery plan](roadmap.md), [proof ledger](proofs/index.md) and benchmark workloads when the claimed scope changes. CI compares the README function with [the executable example](../examples/onboarding/workflow.blood).
