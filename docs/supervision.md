# Running a local workflow host

The [supervisor](../packages/supervisor) selects coordinator intents and runnable workflows for a trusted host. The host supplies a journal and queue for the same namespace, an operations provider and an observed Unix millisecond for each turn. No background thread, timer service or database connection belongs to the supervisor.

Run the [reminder example](../examples/supervision/main.blood) with `blood run supervisiondemo.main --frozen`. It submits an absolute deadline of 120, begins at 100 and advances a virtual clock only when the supervisor requests a wake. The returned timestamp is the recorded workflow result.

## Register callbacks and checked workflows

Construct one `plasmaflow.supervisor.Host` with `Host.new(programs, policy)`. Each program has one exact `runner.Binding` and an entry. A registration owns its numeric program ID. Empty registration sets, duplicate IDs, invalid bindings and out-of-range policies fail before any work begins.

* `.Callback(run)` accepts a general start. The callback receives only a replay context and a JSON value. `supervisor.invoke<I, O>` converts the value to a canonical typed input, invokes the workflow and returns its typed output as JSON. This lets programs with different input and output types share a host. A malformed invocation cannot produce a successful result.
* `.Checked` accepts a finite start. Supply a `Placement` with the trusted registry, worker ID and current membership on every turn. Selection verifies the exact binding, restores the [catalog admission](admission.md) and checks all placement requirements. The admission checks the same grants at invocation and guards operation dispatch. Missing grants, duplicate memberships, mismatched versions and edited pins leave the corresponding work parked.

```blood
priv fn turn(mut host: plasmaflow.supervisor.Host, registry: plasmaflow.catalog.Registry,
    members: Vec<plasmaflow.placement.Member>, worker: u64, now_ms: u64) -> plasmaflow.supervisor.Next
    needs { plasmaflow.store.Journal, plasmaflow.store.Queue, plasmaflow.worker.Operations }
    fails { plasmaflow.supervisor.Error } {
    let placement = plasmaflow.supervisor.Placement { registry, members, worker }
    host.turn(now_ms, .Some(placement))?.next
}
```

A host with only callbacks calls `host.turn(now_ms)`. A checked worker's grant snapshot lasts one turn. Authenticate it, reserve capacity and enforce revocation and provider fencing at the point of use. Workers with remote leases remain under the [dispatcher](transport.md). This supervisor never acquires, renews or overrides a lease.

## Drive bounded turns

Each active turn refreshes the coordinator, expires due locks, considers at most one coordinator intent, seeks at most one queue row and invokes at most one bounded runner slice. The default budget allows eight activations. Both the registration count and per-turn activation count have a hard maximum of 256. The budget limits scheduling decisions. Refreshing a journal prefix, opening a run, checking an admission, executing workflow code and finishing the runner's permitted retries can take additional time.

Read `turn.run` for the handle and runner progress of an authorized invocation. A skipped row exposes no handle, input or output. A `.NeedsEvidence` result requires the existing reconciliation path. The supervisor never invents a receipt or retries an uncertain operation on its own.

| `turn.next` | Caller action |
| --- | --- |
| `.Now` | Schedule another turn when the event loop permits. Another registration, intent or incomplete scan may need service. |
| `.At(ms)` | Arm a wake at that absolute time. Earlier calls return without reading the journal or queue. |
| `.Idle` | Wait for notification. An event-driven host can set `poll_ms: .None`. |
| `.Stopped` | The host has shut down. Further turns cannot execute work. |

Call `host.notify()` when external work arrives, a signal is committed, a paused run resumes, a receipt settles, or grants change. Notifications wake a parked host. They preserve the scan positions of other programs. A default one-second polling interval bounds the delay of discovering a missed notification after a quiet scan. The next known run timer or lock expiry can wake the host earlier. Clock readings must be nondecreasing and fit the signed storage range.

## Fairness and recovery

Programs rotate in registration order. Each scan uses the queue's exclusive `(wake_at, run)` key. A parked join, an inaccessible program version or a deleted cursor row cannot force repeated selection of the same head. The [coordinator](coordination.md) uses a separate increasing run-ID cursor. The coordinator alone authorizes child launch, observes completion and propagates owned cancellation. A child left between launch and acknowledgment cannot execute until its launch is durable in both streams.

A turn that makes progress invalidates earlier idle observations. Each interrupted scan finishes its suffix and checks the skipped prefix before parking. With a finite queue, stable grants and continued host turns this reaches later work even if earlier rows stay parked. An indefinitely changing input set or an unavailable provider has no completion bound. After a quiet scan, repeated calls at an unchanged clock do no queue polling until the next deadline or notification.

Use the existing control gateway to send `client.cancel(expected)` with a stable command key. Notify the host after the commit and continue driving to drain owned children. `host.stop()` is a separate, idempotent local shutdown between turns. It leaves durable runs and pending coordinator intents available to a replacement. A turn always closes any opened run session. After a crash, rebuild the host from the same registrations and trusted registry. Journal fences and the runner's fresh permits remain the source of execution authority. On storage ambiguity follow the [recovery protocol](protocol.md) before resuming the affected work.

An embedded runner checks the run revision again before handing a fresh permit to a handler. If cancellation has already changed that revision, the runner returns `.Stale`. Reopen the session and reconcile the pending attempt. A later cancellation can still race a provider call, so the provider must enforce its own fencing contract.

A [supervised turn](../integration/supervision/interrupted_turns.blood) reports `.NeedsEvidence` if the same attempt still needs reconciliation. It checks the epoch, operation identity and dispatch revision again. A worker that lost the claim or the lease cannot issue this notice. The dispatch count includes only calls that reached the handler.

The same rule applies if a [later task claim](../integration/supervision/interrupted_tasks.blood) loses a race after an earlier send. The turn reports only its own unresolved tasks. Another worker’s claims and tasks already settled during the race do not count.

If a turn sends A and claims B, another worker can settle B during cancellation. The supervisor still reports A. Only one call reached the provider.

A replacement supervisor can recover the receipt for an authorized launch even after the destination registration disappears. It compares the original admission without sending a second request. An unsent child stays parked until a parent turn withdraws it or a permitted host can launch it.

## Evidence

The [scheduler refinement](../packages/supervisor/refinement_tests.blood) checks a two-program example with two parked rows, later ready work and a competing registration. Its 12 states and 17 edges reach depth 7 including shutdown at every boundary. Resetting the first cursor after unrelated progress breaks the fifth-probe guarantee. A prepared notification and selection have zero heap allocations and zero buffer copies.

The [shared reopen contract](../integration/supervision) exercises typed parent and child callbacks, a pending foreign intent, a due lock, two child timers, cancellation, placement revocation, checked execution, an altered pin, explicit notification and shutdown. Its queue adapter isolates test namespaces. Production hosts use the queue supplied by their storage adapter.

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/supervisor --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/supervisor --engine native --release --frozen
blood run supervisiondemo.main --release --frozen
```
