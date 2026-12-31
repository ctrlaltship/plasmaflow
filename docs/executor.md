# Concurrent operation execution

Use [plasmaflow.executor](../packages/executor/drive.blood) to run independent operation callbacks concurrently on a native host. A single owner advances the workflow and commits all journal writes. The [parallel SDK](parallel.md) supplies the same starts, stops, joins, races and bounded batches as the embedded runner.

## Run a pair

The example uses a memory journal and a provider that echoes its input. Its lookup returns inconclusive because the example keeps no external receipts. A real provider must preserve evidence for recovery.

Use an executable package named `reads` with entry `reads.main`, capability `.Scheduler` and dependencies `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.durable`, `plasmaflow.executor`, `plasmaflow.memory` and `plasmaflow.runner`.

```blood
namespace reads

priv layer Echo: plasmaflow.executor.Provider {
    fn execute(request: plasmaflow.activation.Pending) -> plasmaflow.activation.Outcome {
        .Confirmed(request.operation.input.clone())
    }

    fn reconcile(_request: plasmaflow.activation.Pending) -> plasmaflow.activation.Outcome {
        .Inconclusive
    }
}

priv fn check_pair(mut ctx: plasmaflow.Context, input: u64) -> bool fails { plasmaflow.Exit } {
    let replies = ctx.each("pair", 2, [
        plasmaflow.item("left", plasmaflow.operation<u64, u64>("echo", .Repeatable, input)),
        plasmaflow.item("right", plasmaflow.operation<u64, u64>("echo", .Repeatable, input)),
    ])?
    if replies.len() != 2 { return false }
    let .Value(left) = replies[0].outcome else { return false }
    let .Value(right) = replies[1].outcome else { return false }
    left == input && right == input
}

@derive(Copy)
priv struct Pair {}

impl plasmaflow.executor.Workflow<u64, bool> for Pair {
    fn activate(mut ctx: plasmaflow.Context, input: u64) -> Result<bool, plasmaflow.Exit> {
        try check_pair(mut ctx, input)
    }
}

pub fn main() fails { plasmaflow.durable.Error, plasmaflow.api.Error } {
    provide { std.tasks.PoolTasks, plasmaflow.memory.Journal, Echo } {
        let handle = plasmaflow.api.Handle { run: 8101, program: 81 }
        let start = plasmaflow.api.Start {
            handle, workflow: "reads", version: "v1", input: "9", limits: .{ parallelism: 2 },
        }
        let _ = plasmaflow.durable.start(start)?
        let session = plasmaflow.durable.open(handle)?
        defer session.close()
        let binding = plasmaflow.runner.Binding { program: 81, workflow: "reads", version: "v1" }
        let progress = plasmaflow.executor.drive<u64, bool, Pair>(mut session, binding, 100, 8, 2)?
        if progress.reason != .Terminal || session.query().output != .Some("true") {
            fail plasmaflow.api.Error.Corrupt
        }
    }
}
```

The type parameters select the input, output and workflow implementation. The workflow receives its pinned input and context without provider, scheduler or journal services. The host chooses the implementation for the stored binding. The compiler requires a shareable provider. A layer can own immutable data, atomic counters and synchronization primitives, as in the [native provider](../integration/executor/probe.blood).

## Scheduling and ownership

- The final three arguments to `drive` are the observed time in milliseconds, the activation budget and an optional worker limit from 1 through 64. The default is 64. The run's pinned parallelism also limits active claims. Each claim uses one activation. Reporting a callback completes that claim even when the slice has spent its last activation.
- `drive_with` takes a caller-owned coordinator immediately after the session. Both entry points use the [runner's admission and evidence checks](../packages/runner/tasks.blood). The host supplies one time observation for a slice. Use a fresh observation on the next slice.
- A pending coordinator decision takes priority over queued work. Custom hosts using `runner.park_with` can call `runner.next_claim(session)` to check scheduling eligibility. A lock waiter can have a task in the session queue while the runner remains blocked.
- The owner first runs serial workflow decisions. When a group blocks, the owner commits claims and hands each fresh linear permit to one scoped callback. Each callback uses the [worker dispatcher](../packages/worker/operations.blood) and submits its result to a bounded completion channel. Only the owner holds the mutable session and coordinator.
- The owner accepts reports in arrival order, rechecks epoch and task ownership, and commits conclusive results. A newly free slot can admit a spare while siblings are running. A race can wake the workflow and request a stop before a losing operation finishes. Replay reads committed ordinals. Join and batch replies retain input order.
- Every structured exit joins admitted callbacks. The host must bound provider calls, honor cooperative cancellation and avoid waiting for a future workflow activation as a condition of returning. A blocking callback can delay shutdown. Actual overlap requires a concurrent scheduler and available worker threads. A deterministic inline scheduler or a single-threaded target can serialize execution.

## Cancellation and recovery

Cancelling the enclosing task scope stops admission before the next serial activation or group claim. The executor supplies the optional cancellation predicate to `runner.park_with`. The embedded runner requires no scheduler. The owner joins in-flight callbacks and processes their reports while it retains authority.

If cancellation interrupts a committed claim or an immediately authorized serial retry, the executor consumes the unused permission and leaves the attempt pending. To cancel the workflow itself, commit the workflow cancellation command. That command also withdraws queued tasks and marks live work for cooperative cleanup.

An inconclusive result, interrupted send or lost claim response leaves the committed execution available for reconciliation. A stale owner cannot apply a late report. Reopen after ownership or commit errors, inspect `session.outstanding()` and `session.task(id)`, and look up evidence under the original identity. Use `provide { plasmaflow.executor.Local }` with the same provider to call `plasmaflow.runner.reconcile_task(mut session, binding, now_ms, id)`. Use `runner.reconcile` for a pending serial operation. Confirmed absence may authorize a fresh serial attempt if the retry policy allows it. An inconclusive lookup cannot authorize another execution. The [takeover exercise](../integration/executor/recovery.blood) performs the lookup and resumes without another send. Provider-side idempotency and fencing remain necessary.

## Native checks

Run `blood run executorcheck.main --release --frozen` to exercise the [native host](../integration/executor/main.blood). Latches require both callbacks to enter before either can finish. In the refill and race cases the first callback also waits for the third to enter. A bounded watchdog turns a broken dependency into a failed check. The assertions use the actual arrivals, ordinals, observed peak concurrency and send counts.

The exercise also covers a typed failure with a live sibling, workflow cancellation, host cancellation during both serial and parallel execution, stale-epoch takeover, one-worker execution and activation budgets.

Three cases interrupt the second claim while the first callback is running. They lose the commit response, close the coordinator or cancel the host after commit and before dispatch. All three settle the second claim from fenced evidence of absence. The [admission checks](../integration/executor/admission.blood) also cover a blocked lock acquisition and host cancellation during an immediate serial retry.

These are native scheduling checks. The [separate finite engine proof](../verification/fanout_tests.blood) covers the specified two-item event domain independently of the host scheduler.
