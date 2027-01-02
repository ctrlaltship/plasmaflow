# Delivery plan

The first target is a durable executor that can stop after **any** committed transition and resume under a different worker without changing the observable outcome. Each milestone pairs implementation with a proof or conformance gate. A milestone closes when its evidence is reproducible.

[Architecture](architecture.md) · [SDK contract](sdk.md) · [Verification ledger](proofs/index.md)

## What remains before 1.0

The executor runs in both deployment modes. The checks below show how far each guarantee extends today and what would close the gap for a supported profile.

| Area | Evidence today | Still open |
| :--- | :--- | :--- |
| Replay | [Recorded decisions](proofs/index.md#replay-validation) and [audit checkpoints](audit.md) | Prove that extending or compacting any accepted history preserves every decision and permission. |
| Admission | [Finite programs](admission.md) and [counterexamples](checks.md) | Check resource use, progress, codec compatibility and version changes across every admitted path. |
| Storage | [Two SQL backends](storage.md#process-interruptions) | Cover every durable boundary with competing writers, lost replies and cold restarts. |
| Workers | [Lease transfers](remote-recovery.md) and [worker messages](agent.md) | Exercise cancellation, shutdown and mixed versions at each transfer of authority. |
| Concurrency | [Scheduling](remote-scheduling.md) and [parallel tasks](parallel.md) | Show that nested children, locks, retries and signals preserve ownership and progress under contention. |
| Performance | [Measured workloads](performance.md) | Set repeatable latency, throughput and memory targets for recovery and sustained end-to-end traffic. |

The [verification ledger](proofs/index.md#closing-the-remaining-gaps) separates finite proofs from live tests and lists the assumptions each deployment must satisfy.

## Available foundation

- A [Blood workflow](../examples/onboarding) runs in a local rehearsal with named steps, recorded results, virtual time and a data-dependent branch.
- The engine recovers [operations](operations.md), [signals and approvals](inbox.md), [parallel claims](parallel.md) and [child runs and locks](coordination.md) through the same [journal](storage.md). The [reopen contracts](../integration/profiles) run on memory, SQLite and PostgreSQL.
- The [finite profile](admission.md) checks normalized inputs and typed decisions. Its [author tools](checks.md) can explain a failed property and replay the path with the worker.
- The [local supervisor](supervision.md) selects due work, expires leases, resumes child and lock intents and can drive both checked and callback workflows. A [typed operation failure](operations.md#failure-handling) can be propagated, handled or retried with recorded backoff.
- The [concurrent executor](executor.md) runs bounded native callbacks. Operators can [resolve an interrupted effect](resolution.md) or [retry an eligible failed step](lineage.md) under separate authority.
- [Scenarios and extension ports](authoring.md) support rehearsal and injected services. [Read-only audit checkpoints](audit.md) verify a frozen journal and subsequent suffixes.
- [Remote agents](agent.md) can [schedule leased turns](remote-scheduling.md), reconcile pending work and run [checked workflows](remote-admission.md) over the [authenticated transport](transport.md). General workflows can [race concurrent tasks](remote-parallel.md) and [coordinate locks and children](remote-coordination.md).
- A [worker group](remote-scheduling.md) rotates intake and renewal across up to 64 slots. [Bounded listeners](concurrent-ingress.md) can hand authenticated calls to one task that owns the journal.
- [Store histories](store-refinement.md) check stale commands, missing replies and queue fences across reopen. [Two live hosts](storage.md#two-active-hosts) recover the parent and child across four supervisor exits on each SQL backend.
- The [host driver](remote-coordination.md#drive-the-host) can launch owned children and collect results under a trusted registration list. The [process example](distributed-example.md) resumes a committed timer on a replacement worker after restarting an encrypted SQLite host.
- The [handoff proof](remote-recovery.md) checks one or two worker transfers and a delayed provider request against journal replay, including the original worker returning at a new epoch. The [SQL recovery checks](storage.md#process-interruptions) interrupt both embedded and leased execution on SQLite and PostgreSQL.
- [Protocol models](proofs/index.md), [package checks](packages.md#enforcement), [power-loss simulation](powercut.md) and [performance measurements](performance.md) cover distinct parts of the implementation.

## 1 · Persist and resume one run

**Build.** Pin the immutable definition and input. Introduce a versioned event vocabulary, canonical payloads, bounded decoding, a validated state fold and startup recovery. Connect the engine to an explicit commit port. Save pending requests, obligations and wake-ups together. Queue a new activation only after commit. Provide client start, result, query and cancellation handles.

**Evidence.** Verify append/fold equivalence and command deduplication including refusal, lost replies and replay of complete and partial histories. Kill the host before and after each write. Reopen SQLite and PostgreSQL and compare decisions, receipts and outbound permissions with uninterrupted execution. Exercise conflicting writers and corrupted records. A successful replay must never repeat an already committed operation.

## 2 · Admit verified programs

**Build.** Add project manifests, typed inputs and operation schemas, placement and conditional capability resolution, stable scoped addresses, resource accounting and program pinning. Distinguish general development workflows from a profile with checked admission evidence.

**Evidence.** Reject a missing or invalid proof, unknown callback, unverified host effect, inconsistent codec, exhausted bound or incompatible version. Establish replay determinism, resource bounds and progress assumptions for each admitted profile. Require checked equivalence before migrating histories. A proof for one workflow cannot authorize a different program.

### Workflow verification for authors

**Can this workflow ship before approval?** The [author checks](checks.md) answer questions like this for one finite release, submission and set of limits. The [verification ledger](proofs/index.md#workflow-verification-for-authors) records the evidence and the remaining scope for each guarantee.

| Deliverable | Acceptance criteria | Current evidence |
| :--- | :--- | :--- |
| Embedded checks | Use the same declaration and diagnostics in a Blood application and the command line. Preserve field ownership and keep admission separate. | [Library example](checks.md#load-a-declaration-from-blood) and [input ownership](../packages/catalog/declaration_refinement_tests.blood) |
| Named safety rules | Declare that `ship` requires an earlier positive `approval`. Evaluate the rule immediately before dispatch on every reachable prefix, including paths that merge. Report the result of each rule separately. | [Individual findings](checks.md#declare-a-check) and [approval example](../examples/checks/review.json) |
| Recovery after approval | Check when a real dispatch permission can escape. Exercise worker replacement, an uncertain commit, duplicate delivery, retry and cancellation. | [Approval and dispatch](proofs/index.md#approval-and-dispatch) for one checked release, both votes and two attempts, plus a [reopen contract](../integration/catalog/review_recovery.blood) on all three journals |
| Coverage and diagnostics | Identify unreachable steps, branches and rule triggers. Show which edges the search visited and where it stopped. A rule whose trigger never fires must be flagged explicitly. | [Named missing edges](checks.md#read-the-result), [16 layouts](../packages/certify/coverage_refinement_tests.blood) and [unreached trigger](../examples/checks/unreached.json) |
| Counterexamples | Return a shortest violating trace with stable tie breaking. Show step names and branch outcomes without inputs, secrets or provider payloads. | [One-step witness](../examples/checks/broken.json) and [201,204 property results](proofs/index.md#shortest-counterexamples) checked against a breadth-first search |
| Replay and regression tests | Run the trace through the pinned SDK worker without issuing external operations. Detect changed code or invalid replies. Save representative paths as repeatable tests, including the failing example. | [Worker replay](checks.md#replay-a-witness), [saved cases](../tools/plasmaflow/cases_tests.blood) and [512 replay sequences](../packages/certify/replay_refinement_tests.blood) |
| Search limits | Report the declared domain, explored counts, limits and whether exploration finished. A truncated display must preserve the verdict. An unfinished search must return an explicit inconclusive result. | [Resource checks](../packages/catalog/invariant_tests.blood) and [output limits](../tools/plasmaflow/report_tests.blood) |
| Release comparison | [Compare two checked releases](compatibility.md) on the same submission. Exhaust the paired decisions or return a shortest difference. A proof applies only to unchanged finite histories. Any migration requires separate authorization. | [Equivalent layout](../examples/checks/review-reordered.json) and [changed operation](../examples/checks/review-updated-operation.json) |
| Progress | Report whether each reachable state has a path to completion. Track eventual completion of **every fair execution** separately, naming required worker, timer and external delivery assumptions. Show a stalled state or repeating cycle when the stronger check fails. | [Two separate verdicts](checks.md#check-progress-independently) and [fairness checks](../packages/certify/progress_tests.blood) |

**Scope.** [CI](../.github/workflows/ci.yml) exercises representative cases for forward-only finite programs and concrete submissions. Its native host job runs the full [three-branch proof](proofs/index.md#shortest-counterexamples). The recovery proof covers one pinned review workflow. General fault tolerance, provider obligations and loops in arbitrary Blood callbacks remain separate work. The CLI can make progress a release requirement with `--require-progress`. The catalog enforces safety at checked admission.

**Release gate.** Exercise a valid workflow, a bypass around approval, an unreachable trigger and an exhausted search budget. Include a workflow that can finish but can also wait forever. Run these cases in CI and refuse checked admission when required evidence is missing, violated or inconclusive. Keep arbitrary callbacks outside the finite claim.

## 3 · Recover operations and waits

**Build.** Complete operation contexts, durable attempts and deferrals, retry budgets and backoff, manual resolution, cancellation cleanup, pause/resume, causal retry lineages and provider receipts. Add durable signal mailboxes, approval choices, polling and news checkpoints.

**Evidence.** Connect the interruption and authority models to the real runner and adapter outputs. Inject a lost acknowledgment, late sender, zero-result lookup, conflicting receipt, interrupted poll, cancelled wait and replacement worker at every applicable cut. Require pending operations to remain visible while evidence is inconclusive.

## 4 · Coordinate concurrent work

**Build.** Add independent starts, keyed races, bounded fan-out, joins, stop and settle, FIFO locks, child runs, subject admission and capacity pools. Store completion order separately from issue order. Implement schedules and event delivery with deduplication and overlap policy.

**Evidence.** Prove reservation conservation, alias cleanup, stable winner selection, slot accounting and terminal ownership across concurrent histories. Check confluence of independent actions or record their order. Establish the wait-for graph policy and state the fairness assumptions for starvation freedom. Test high-contention schedules and cross-run transactions on both backends.

## 5 · Run across processes

**Build.** Add authenticated client and worker transports, compatibility negotiation, bounded queues, lease renewal, task supervision and graceful shutdown. Support multiple runners using exact program versions. Keep local and remote deployments on the same core.

**Evidence.** Show decoded messages refine the local API, including malformed requests and duplicated responses. Test partitions, restarts, stale sessions, mixed versions and shutdown with unresolved effects. Explicitly document database isolation, provider obligations, transport trust and supported deployment profiles.

## 6 · Complete authoring and operations

**Build.** Deliver scenario rehearsal, participant and service ports, reusable operation libraries, scoped reports, artifact retention, projections, diagnostics and inspection tools. Define retention-safe checkpoints, history export and migrations.

**Evidence.** Prove that projections cannot alter authoritative decisions, that checkpoint replay matches full replay and that abandoned lineages retain audit evidence. Verify capability isolation and admission of every shipped extension. Publish reproducible performance results for contention, long histories, recovery, storage growth and memory use.

## Release gate

- All executable paths have a named owner, explicit failure behavior and a tested cancellation or teardown path.
- Every advertised formal property identifies its exact scope, trusted assumptions, implementation connection, positive result and negative control in the [ledger](proofs/index.md).
- Every supported storage and deployment profile passes the same behavioral contract, fault matrix and workload suite.
- A remaining gap narrows the claim or blocks that profile. Passing examples alone cannot establish durable recovery or end-to-end verification.
