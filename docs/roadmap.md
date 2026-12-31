# Delivery plan

The first target is a durable executor that can stop after **any** committed transition and resume under a different worker without changing the observable outcome. Each milestone pairs implementation with a proof or conformance gate. A milestone closes when its evidence is reproducible.

[Architecture](architecture.md) · [SDK contract](sdk.md) · [Verification ledger](proofs/index.md)

## Available foundation

- A [Blood workflow](../examples/onboarding) runs in a local rehearsal with named steps, recorded results, virtual time and a data-dependent branch.
- The serial owner handles pending operations, timer and registered-signal waits, interruption evidence, cancellation, stale commands and replay refusal.
- A [transactional journal](storage.md) stores conditional changes and durable command receipts on SQLite and PostgreSQL. The live checks exercise both drivers. The serial engine restores a pinned workflow and its complete decision prefix on both backends. Shared resources, child runs and worker sessions need additional recovery evidence.
- The first protocol models, implementation refinement, [package checks](packages.md#enforcement) and [benchmarks](performance.md) run independently.

## 1 · Persist and resume one run

**Build.** Pin the immutable definition and input. Introduce a versioned event vocabulary, canonical payloads, bounded decoding, a validated state fold and startup recovery. Connect the engine to an explicit commit port. Save pending requests, obligations and wake-ups together. Queue a new activation only after commit. Provide client start, result, query and cancellation handles.

**Evidence.** Verify append/fold equivalence and command deduplication including refusal, lost replies and replay of complete and partial histories. Kill the host before and after each write. Reopen SQLite and PostgreSQL and compare decisions, receipts and outbound permissions with uninterrupted execution. Exercise conflicting writers and corrupted records. A successful replay must never repeat an already committed operation.

## 2 · Admit verified programs

**Build.** Add project manifests, typed inputs and operation schemas, placement and conditional capability resolution, stable scoped addresses, resource accounting and program pinning. Distinguish general development workflows from a profile with checked admission evidence.

**Evidence.** Reject a missing or invalid proof, unknown callback, unverified host effect, inconsistent codec, exhausted bound or incompatible version. Establish replay determinism, resource bounds and progress assumptions for each admitted profile. Require checked equivalence before migrating histories. A proof for one workflow cannot authorize a different program.

### Workflow verification for authors

An author should be able to ask **“Can this workflow ever ship an order before approval?”** and get a result for the exact release, input and limits they intend to deploy. Track each guarantee independently in the [verification ledger](proofs/index.md#workflow-verification-for-authors).

| Deliverable | Acceptance criteria |
| :--- | :--- |
| Named safety rules | Declare that `ship` requires an earlier positive `approval`. Evaluate the rule immediately before dispatch on every reachable prefix, including paths that merge. Report the result of each rule separately. |
| Coverage and diagnostics | Identify unreachable steps, branches and rule triggers. Show which edges the search visited and where it stopped. A rule whose trigger never fires must be flagged explicitly. |
| Counterexamples | Return a shortest violating trace with stable tie breaking. Show step names and branch outcomes without inputs, secrets or provider payloads. |
| Replay and regression tests | Run the trace through the pinned SDK worker without issuing external operations. Detect changed code or invalid replies. Save representative paths as repeatable tests, including the failing example. |
| Search limits | Report the declared domain, explored counts, limits and whether exploration finished. An unfinished search can demonstrate a violation. It cannot certify a passing rule. |
| Progress | Report whether each reachable state has a path to completion. Track eventual completion of **every fair execution** separately, naming required worker, timer and external delivery assumptions. Show a stalled state or repeating cycle when the stronger check fails. |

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
