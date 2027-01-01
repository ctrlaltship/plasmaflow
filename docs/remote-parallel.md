# Remote parallel operations

[Worker guide](agent.md) · [Parallel SDK](parallel.md) · [Runnable contract](../integration/remoteparallel)

A worker can run typed `ctx.start`, `ctx.join`, `ctx.stop`, `ctx.each` and `ctx.race` instructions over its existing leased connection. The server allocates durable task IDs, admits work up to the pinned run width, selects winners and records observations. A worker owns one session and reconciles each unresolved execution explicitly.

## Register the program

```blood
let registration = plasmaflow.dispatch.Program {
    worker: 10, program: 8, workflow: "sum", version: "2",
    parallel: true,
    operations: [.{ name: "value", recovery: .Reconcile }],
}
```

`parallel` defaults to false. The registered policy requires a general workflow with one or more valid operation grants for the tasks it schedules. The policy checks every batch member before admitting an instruction. It rechecks active claims at each request and checks the next offer both before a task claim and whenever the server prepares a reply. A task has one attempt. Recovery and the operation name must match the registration. Explicit serial retry and settlement policies are ineligible on tasks. The agent can still execute serial steps, including delayed retries, in the same workflow.

The remote policy accepts races among started tasks. It refuses external wait entries because a worker has no authority to reserve or offer their observations. The pinned run width is limited to 256 on this path. The instruction byte, item and step limits also apply. A custom `dispatch.Access` implementation must implement `parallel` and must validate the full proposal. Reject it unconditionally for profiles without parallel support.

## Handle narrower grants

The host checks a queue's next operation before transferring a lease. An owner authorized for all pending obligations can take them over even if a later task requires another worker. Each response exposes at most one permitted offer. If a claim, observation or coordination response uncovers a restricted task, `state.group.denied` carries only its ID and `offer` is empty. The host rejects a claim by that ID and denies an entire replay page if any recorded parallel instruction on it includes a restricted operation.

A worker can still confirm a permitted execution, look up evidence, record an observation and release its lease. `.NeedsEvidence` takes priority while a committed call needs an observation. `.NeedsHandoff` asks the caller to release the lease and route the run to a worker with the required grants. The [handoff refinement](../packages/agent/group_handoff_tests.blood) checks 24 combinations of workflow state, outstanding claim and turn budget. Its negative control removes the restriction marker.

A serial lookup can return a fenced absence or retryable failure that would immediately start another attempt. While the queue is restricted, `agent.reconcile` returns zero sends and leaves the original execution pending. The next drive reports `.NeedsHandoff` once other claims have evidence. An eligible owner must look up that same execution before it can commit a replacement. The host checks this rule even for direct observations. If permission changes between that commit and the final provider check, the replacement remains pending for lookup.

Confirmations, exhausted attempts, cancellation and scheduled retries can still commit their observations. A delayed retry waits for its deadline and an eligible owner. The [reporting refinement](../packages/agent/budget_refinement_tests.blood) checks 70 restricted cases across five attempt configurations, seven evidence classes and both budget states. A negative control ignores the grant restriction. The [native recovery cases](../integration/remoteparallel/retry_handoff.blood) exercise lease transfer and provider recovery on a live journal.

## Follow one claim

1. A recorded start returns a task handle. The optional `state.group` contains an active count, the next offer, claimed IDs with their executions and cancellation flags, and a flag for an answer ready to commit. Queued work has no execution. Unchanged serial messages omit this field.
2. `ClaimTask` can claim only the offered ID at the current leased fence. The commit reserves one execution. Its revision identifies the execution in the task namespace. The acknowledgment carries a single fresh permit.
3. Before executing, the worker matches the offer, grant, prior obligations, pinned start and complete current state. A separate leased `Task` lookup checks one committed execution and its exact operation body at the same revision. Neither read carries a permit.
4. Only a conclusive observation can retire a claim. A ready join, batch or race requires one `DriveGroup` commit. Results follow the SDK's input order. Race selection follows the order of the durable observations.

The snapshot scales with the run width and contains at most one offered task body. Revalidation never scans an entire queue. An existing lease, a task ID or a replayed start alone cannot authorize a provider call.

## Overlap provider calls

The optional `agent.drive_concurrent` entry accepts a typed workflow implementation, one turn budget and a callback width. Bind `std.tasks.PoolTasks` at the executable entry and supply a shareable `plasmaflow.callbacks.Provider` with `execute` and `reconcile`. The provider owns any external connection pool, deadlines and cancellation handling. Its callbacks must terminate within a host-defined bound.

```blood
fn run(mut session: plasmaflow.agent.Session) -> plasmaflow.agent.Progress
    needs { std.tasks.Tasks, plasmaflow.transport.Workers, plasmaflow.api.Clock,
        plasmaflow.callbacks.Provider, plasmaflow.agent.Halt } fails { plasmaflow.api.Error } {
    plasmaflow.agent.drive_concurrent<u64, u64, Calculate>(mut session, 64, 4)?
}
```

`Calculate` implements `plasmaflow.agent.Workflow<u64, u64>`. Its `activate` method takes a mutable `plasmaflow.Context` and a `u64` input, returning `Result<u64, plasmaflow.Exit>`. The [native contract](../integration/remoteparallel/concurrent.blood) shows a typed enum input and a race that stops the slower callback's task.

One owner performs the worker RPCs, updates the session and commits reports in arrival order. Only the provider receives work on concurrent native tasks. The pool joins each finished callback and refills its slot independently. The concurrency limit is the smallest of the configured width, the run's parallelism and the remaining budget. The maximum width is 64. Each outstanding callback reserves a provider call against the turn budget, including when a serial operation needs a retry.

The enclosing scope joins every fork on error or shutdown. An expired lease or interrupted turn may leave one or more outstanding claims. For explicit lookup with the same provider, bind `plasmaflow.callbacks.Local` around `agent.reconcile_task`. Use an authenticated connection with a timeout that fits the lease and renew before starting another turn. An in-progress provider call can outlive a lease. Its operation key must still protect against duplicate external effects.

## Recover and release

Run `agent.drive` with the normal typed workflow and an activation and dispatch budget. It executes callbacks sequentially. `.Yielded` can mean more available work. `.NeedsEvidence` can indicate a serial operation, one or more unresolved group executions, or both. Inspect `session.state().group` and call `plasmaflow.agent.reconcile_task(mut session, id)` for a claimed ID. An inconclusive lookup preserves the obligation. A fenced absence settles a stopped task as stopped and an ordinary task as failed.

After a lost mutation reply, close the invalidated session. Recover by leased read or claim a due run after release or expiry. Replay cannot recreate a lost callback permit. A cancellation withdraws queued work and waits for evidence about committed executions. Lease transfer preserves the execution identity. The next owner must be authorized for the exact operations.

## Verify

```sh
blood test packages/agent packages/dispatch --engine vm --frozen
blood test packages/agent packages/dispatch --engine native --release --frozen
blood run remoteparallel.main --release --frozen
blood bench packages/agent packages/dispatch -k task --samples 9 --warmup-ms 100 --min-ms 100 --frozen --json
```

The [claim refinement](../packages/agent/group_refinement_tests.blood) exhausts 132 one-step cases across six intents and 22 reply variants. It compares permission to execute against the actual worker and demands counterexamples for three broken implementations. This checks the modeled acceptance rule at the provider boundary. The [callback budget model](../packages/agent/callback_budget_tests.blood) explores 22 reachable states and 132 transitions with a turn budget of three and two available callbacks. It checks the remaining allowance after serial retries, admissions, reports and abandonment. A negative control forgets the pending calls.

The native contract separately checks journal recovery, handoff, cancellation, lost acknowledgments, policy rejection and bounded progress. Two callback barriers require a refill while a sibling is blocked. Other cases check partial failure, expiry during a call and a clean shutdown. Provider behavior, task scheduling and the network remain outside the finite proof.

The [two-host exercise](storage.md#two-active-hosts) transfers live claims between listeners that share SQLite or PostgreSQL. It cuts a lookup before and after the provider read, reopens a race with one live sibling and drops replies for either or both committed observations. The replacement must recover the first completion and join the same pair in input order without another dispatch.

The first benchmark verifies an insertion among 256 live executions. Its companion allocation test applies a zero-allocation and zero-buffer-copy budget to the check. The second benchmark decodes and authorizes 64 task descriptors against eight registered operation grants.

These [shared-host measurements](results/remote-parallel.json) came from Blood 0.0.28 on an Apple M4 Pro running macOS arm64. The figures describe individual invocations across nine release samples. Scheduling noise varied considerably across batches.

| Workload | Median | p95 | Heap allocations | Buffer copies |
| --- | ---: | ---: | ---: | ---: |
| Check transition with 256 active claims | 4.49 µs | 9.11 µs | 0 | 0 |
| Decode and authorize a batch of 64 | 41.10 µs | 41.17 µs | 10 | 0 |

Neither measurement includes a journal commit, RPC round trip or provider call.

## When a turn runs out of budget

Both drivers return `.Yielded` when a turn ends with a coordination request or closure still to try. Either the activation limit or the provider limit can end the turn first. An immediate serial retry consumes another provider call within one activation. A smaller allowance reserved for concurrent work does not end the outer turn while it still has room for runnable work.

A coordinator reply that leaves the parent unchanged parks the turn. Wait for a notification or the next poll before trying again. An outstanding execution can still require explicit evidence. A timer, timed wait or deferred call whose deadline has already arrived can continue immediately.

The [turn checks](../packages/agent/group_drive_tests.blood) compare 12 work and wait conditions, four budget states and both shutdown states across 96 edges. They require a counterexample for each ignored limit and for polling a blocked coordinator. The [native scenarios](../integration/remoteparallel/turns.blood) cross a parallel batch with an owned child, an immediate retry and exhaustion. They require exactly one coordinator request while the child remains pending. They also verify that a queued task stays hidden until the coordinator resolves the child launch. A receipt that asks the worker to advance a group and resolve a coordinator wait simultaneously is invalid.
