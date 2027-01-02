# Operation context

[Typed API](../packages/operations) · [Journal binding](../packages/operationhost) · [Runnable contract](../integration/operationcheck) · [Recovery protocol](protocol.md#interrupted-operations)

A workflow describes a call. A worker consumes its fresh permit and invokes the registered handler. The handler gets a `plasmaflow.operations.Context` and only the services it declares. The host owns the journal, trusted clock and worker lease.

## Write a handler

This handler records a choice, hands control back while waiting and preserves a typed receipt. Its first invocation returns `.Inconclusive` **after the committed deferral**. The runner sees the wait and stops. A later scheduling decision resumes the same operation, attempt and execution under a new dispatch revision.

```blood
priv fn reserve(ctx: plasmaflow.operations.Context, due_ms: u64)
    -> plasmaflow.activation.Outcome
    needs { plasmaflow.operations.ContextPort } fails { plasmaflow.operations.Error } {
    ctx.assert_active()?
    let quantity = ctx.choose("quantity", "quantity/v1", { => 42u64 })?
    if ctx.read_kept<bool>("started", "started/v1")?.is_none() {
        let _ = ctx.keep_value("started", "started/v1", true)?
        let mark = ctx.news("inventory")?
        let _ = ctx.r#defer(.{ until_ms: .Some(due_ms), news: .Some(move mark) })?
        return .Inconclusive
    }
    ctx.write_receipt("quantity/v1", quantity)?
    .Confirmed(std.json.encode(quantity))
}
```

Propagate every error to the host. A failed operation-context write supplies no provider authority. An inconclusive reply without a registered wait requires reconciliation. Never run the original handler from a recovered pending record.

The [runner contract](../integration/operationcheck/runner.blood) shows a workflow and worker layer using the same API. The [lookup handler](../integration/operationcheck/lookup.blood) exercises kept values, bounded pages, polling and binary retention across an owner restart. Blood uses the escaped spellings `r#defer` and `r#service` for keywords.

A resumed operation can keep its identity and worker epoch. The [runner](../packages/runner/execution.blood) also checks which dispatch produced the reply. A late reply from before the resume cannot settle the new dispatch or authorize a retry. Ordinary context writes leave the dispatch unchanged.

## Bind a host

An execution request originates in `Permit.into_request`. Its dispatch fence is absent from `Session.pending()`. The trusted host checks the worker's authenticated ID and constructs the grant in a scope providing `plasmaflow.store.Journal` and `plasmaflow.api.Clock`.

```blood
let grant = plasmaflow.operationhost.Grant.execution(request, at_ms, worker)?
provide { plasmaflow.operationhost.Journal(grant) } {
    let ctx = plasmaflow.operations.Context.new(request.identity)
    reserve(ctx, due_ms)?
}
```

Keep the journal and authority bindings in trusted host code. The host must authenticate the worker and prevent an untrusted callback from supplying its own authority or service implementation. The embedded worker ID defaults to zero. A grant carries the pinned program, run, step, attempt, execution, lease epoch, dispatch revision and time of issue. Opening the binding can raise `plasmaflow.durable.Error`. Every access refreshes the session suffix and checks the clock, worker, lease, epoch, current execution and dispatch revision. A backward clock sample refuses access. A paused run permits receipt storage and blocks new sends. A successful wait registration closes the local binding. A wake with the same execution ID invalidates all older grants. Scope exit closes the owned journal session, including on failure.

For an interrupted operation use `Grant.reconcile(session, identity, at_ms, worker)`. This role can read the original request and write a receipt, including during cancellation. It cannot transmit another request, publish news or resume a waiter. A cancelled operation with a potentially live sender stays unresolved until the host supplies conclusive evidence.

## What is retained

| API | Binding and behavior |
| --- | --- |
| `run_id`, `step_id`, `operation_key` | Stable run and step, including on retry. |
| `identity`, `attempt_id`, `attempt`, `execution_id` | The attempt ID includes the operation key. Execution replacement preserves the step and can preserve the attempt. |
| `choose` | A lazy candidate and versioned schema. A prior value bypasses the callback. A concurrent winner determines the retained value. Use a side-effect-free candidate. |
| `keep_value`, `read_kept` | Step-local typed state shared by all attempts. Each accepted update advances its local revision. |
| `keep_run_value`, `read_run_kept` | Shared run state. Supply expected revision zero to create or the observed revision to update. A stale write returns `.RevisionConflict`. |
| `retain_request`, `retained_request` | The exact provider and bytes. Repeating the same request succeeds. Changing a byte or provider returns `.RequestConflict`. |
| `write_receipt`, `read_receipt`, `read_receipt_for` | Immutable evidence under the operation key with the original execution. An equal duplicate preserves the owner and the committed revision. Different evidence returns `.ReceiptConflict`. |
| `results_page` | Return the zero-based ordinal, scoped address and reply. Omit request inputs. A page contains at most 64 entries and 1 MiB of canonical entry bytes. The cursor carries run, program, lineage, revision and offset. Start a fresh scan after a write. |
| `cancellation`, `assert_active` | Recheck the live host on every call. Late receipts can still settle cancellation. |
| `news`, `r#defer` | Register a deadline, a keyed high-water mark or both. News observed after the read makes the waiter immediately eligible. |
| `poll`, `poll_progress` | The first and last observations, timestamps, deadline, ordinal, interval, policy and news position survive suspension. |

`State.prepare` validates the request against the pending execution without changing the owner. It stages at most one indexed record and one wait. The engine installs that candidate with `State.apply` only after a successful base-fence comparison. Failed, stale or duplicate transactions convey no permission. Replay reconstructs the state from the same requests. Direct JSON snapshots in refinement tests represent trusted in-memory values. Durable recovery validates and folds the journal.

Keys and schema labels are bounded to 512 bytes. A value must be canonical JSON within the [codec bounds](../packages/codec/json.blood). The index allows 16,384 records, up to 64 MiB of retained keys and payloads, and 16,384 independently bounded waits. One record slot and a maximum receipt payload are reserved for the serial owner. A smaller run journal limit takes precedence. The host must also allocate journal space for cancellation and cleanup.

## External capabilities

The [connection API](../packages/operations/services.blood) records the provider, operation, service name, bound value names, request bytes and named uploads in one `.BeginSend` transition. Only an acknowledged fresh commit can issue a linear `Dispatch`. A second send in the same attempt, including under a replacement execution, is refused. An acknowledged receipt also prevents another send. An uncertain commit closes the binding until an owner checks the retained facts. Authority is resolved again immediately before dispatch.

The host supplies a `ServicePort` that maps declared names to live authority and resolves secrets internally. Keep credentials out of request bodies, uploads and receipts. The SDK retains the supplied bytes exactly. The total request body plus uploads is limited to 128 KiB and at most 32 value names and 32 uploads. Host limits may be lower. A service adapter must enforce response limits while reading and fence a process that stalls after its final check.

The [workspace API](../packages/operations/workspace_files.blood) issues a linear read for a permitted relative path at an exact workspace revision. Empty or traversal components and alternate path separators fail. The adapter owns physical path resolution, symlink containment, immutable snapshot identity and bounded reads. It must protect those constraints through the actual I/O. [Example ports](../integration/operationcheck/capabilities.blood) run without host privileges.

## Failure handling

[Resolve an interrupted send](resolution.md) · [Retry an unhandled failure](lineage.md)

A provider may report `.Failed(cause)` only after it has a definitive answer for that execution. A reason is a bounded, nonempty name. Optional partial output must be canonical JSON. Both are retained as application data. Keep credentials and raw diagnostic dumps out of these fields.

| Observation | Engine action |
| :--- | :--- |
| `.Inconclusive` | Keep the current execution pending. No new send is permitted. |
| `.Failed` with `.Final` or `.Refused` | Record the original cause, scoped address and history ordinal. |
| `.Failed` with `.Retryable` | Require definitive negative evidence. Consume another attempt only when permitted. On exhaustion, retain the original reason and partial output. |
| `.FencedAbsent` | Apply the same attempt and timing rules. At exhaustion a plain step fails immediately. A settled step receives the exhausted cause for a workflow branch. |
| A negative after a retained receipt | Reject the conflicting observation without changing the fence. |

[`ctx.step` and `ctx.settle`](../packages/sdk#handling-a-failed-step) pin the policy and the choice of whether to handle failure. Only the exact latest unhandled cause can justify a failure proposal. The engine rejects an invented cause or a success that skips an unhandled failure. `Session.failure()` and `View.failure` expose the cause once the run ends in failure. An explicit replay refusal can preserve an earlier causal failure.

## Retry and polling

The lower of the workflow and operation attempt limits applies. The initial call counts. For an explicit policy, a definitive retryable observation records the due time using the observation clock and capped exponential backoff. The scheduler grants a new execution only after committing a due wake. A missing policy retains immediate retries. Pausing postpones dispatch, and cancellation withdraws a parked retry. A late definitive result during cancellation can be retained without changing the cancelled outcome. A deadline outside the signed storage clock range is refused before a journal append.

`Session.active_attempt()` and `Run.active_attempt()` return a copy of the identity, cancellation state and retry limit for a serial call. A deferral keeps the attempt active. If no call is active, both return `.None`. The copy owns no input and needs no cleanup.

`immediate_retry(identity, outcome)` predicts whether this observation can start another attempt in the same commit. It returns `false` for stale, deferred or conflicting evidence. Only a fresh permit from the commit authorizes a send.

The checked finite profile and nested group descriptors exclude per-call settlement and retry policies. Group tasks use their own outcome and join rules.

`retry_at(now_ms, attempt, limit, backoff)` computes the next absolute deadline after an authorized retry. The first retry uses the initial interval. Growth saturates before multiplication can overflow. Exhaustion returns `.None` and invalid or overflowing deadlines fail. This helper supplies timing only. The engine owns evidence, budget admission and the next attempt.

A poll with `.Unavailable` never establishes absence. An observed `.NotMatched` can expire only at or after the recorded deadline and while its news position is still current. The next interval cannot grow beyond the policy maximum. If the deadline passes without a successful observation, the operation continues to wait. It can remain unresolved indefinitely. A policy change or backward timestamp refuses continuation.

## Check the implementation

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/operations --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/operations --engine native --release --frozen
blood bench packages/operations --frozen --samples 21 --warmup-ms 100 --min-ms 200 --json
blood run memorycheck.main --release --frozen
blood run sqlitecheck.main --release --frozen
```

The [PostgreSQL check](storage.md#run-the-contracts) uses the same restart contract. The real driver checks are separate from finite proofs.

| Refinement | Exhausted graph | Negative controls |
| --- | --- | --- |
| [One operation](../packages/operations/transfer_refinement_tests.blood), one attempt, two distinct requests and two receipts, cancellation, stale identity and restart | 30 states, 270 edges, depth 4 | Reissue a send, accept a conflicting receipt, ignore cancellation |
| [Two steps](../packages/operations/slot_refinement_tests.blood), one shared key, two revisions, one step-local Boolean choice and restart | 15 states, 105 edges, depth 4 | Overwrite the choice, acknowledge a stale writer |
| [One wait](../packages/operations/wait_refinement_tests.blood), news from the waiting execution or its sibling, unrelated news, early and due wakes, stale identity, cancellation and restart | 14 states, 52 edges, depth 5 per publisher | Forget a prior observation, deliver early, retain a cancelled waiter, lose the wait on a sibling publication |
| [Second poll](../packages/operations/poll_refinement_tests.blood), three observation classes before, at and after one deadline with and without fresh news | 1 state, 18 edges, depth 1 | Expire after an unavailable observation |

Each graph uses `verify.Sut` against production preparation and application and requires both `.Proved` and an exhausted graph. These domains cover finite observations. They leave arbitrary payloads, unbounded histories, authenticated identity, external I/O, storage isolation and provider guarantees as separate obligations.

## Operation workloads

Two optimized 21-sample runs on a shared Apple M4 Pro with Blood 0.0.28 measured entire [in-memory workloads](../packages/operations/bench_tests.blood). The first used the command above without JSON output. The second captured timing and allocation statistics. The spread between runs reflects a busy host. These batch timings exclude journal I/O, network calls and service latency.

| Workload | First median / p95 (ns) | Second median / p95 (ns) |
| --- | ---: | ---: |
| Register and resume one timed wait | 1,572.30 / 4,338.40 | 266.40 / 1,277.79 |
| Read one short typed value among 4,096 indexed entries | 66.33 / 932.90 | 67.78 / 121.70 |
| Plan 32 retries including the last exhausted attempt | 48.49 / 438.80 | 39.40 / 79.88 |

The JSON run recorded zero heap allocations and zero buffer copies per iteration for all three workloads. The [allocation tests](../packages/operations/benchmarks_tests.blood) enforce these budgets on short values, a warmed wait table and the retry schedule. Larger values and fresh tables can allocate.
