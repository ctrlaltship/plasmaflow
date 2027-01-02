# Checked remote workflows

[Checked worker](../packages/checkedagent) · [Host policy](../packages/placement) · [Authenticated example](../integration/checkedagent) · [Admission](admission.md) · [Leases and recovery](agent.md)

A finite workflow carries its release, normalized inputs, constraints and evidence in the durable start. Each endpoint independently rebuilds the executable from its own published registry. A worker cannot install code by submitting a decision or a proof.

```mermaid
sequenceDiagram
    participant W as Checked worker
    participant H as Dispatch host
    participant J as Journal
    participant P as Provider
    W->>H: Claim candidate at revision R
    H->>J: Read start and current fence
    H->>H: Restore admission and check worker
    H->>J: Commit lease against R
    H-->>W: Pinned start and leased state
    W->>W: Restore admission and check capabilities
    W->>H: Propose next step from paged history
    H->>H: Replay exact history and compare decision
    H->>J: Commit fresh attempt
    H-->>W: One dispatch permission
    W->>H: Confirm same owner, pin, state and revision
    W->>P: Execute once under current inventory
    P-->>W: Return receipt
    W->>W: Recheck authority and codec
    W->>H: Observe exact attempt
    H->>J: Validate and commit evidence
```

## Bind the endpoints

Publish the same immutable release to both registries. Choose a stable program ID, an explicit finite entry and enough administrative journal space for the intended claims, renewals and releases. The example reserves 65,536 bytes. Admit as `.Checked` and launch the resulting `admission.start_request()`. A general development callback cannot become a finite program through a worker grant.

The [host](../integration/checkedagent/main.blood) binds an authoritative clock, journal, due queue, `placement.Inventory`, `placement.Checked(registry)` and `dispatch.Host` or `dispatch.CachedHost`. Give the authenticated worker identity a single current inventory entry for each program it may execute. The entry must match its binding, placement constraints, capabilities and operation contracts. A duplicate fixed entry or zero slots denies access. The host checks membership on every request and recomputes proposed decisions against its own history.

The [worker](../integration/checkedagent/connection.blood) binds `transport.Workers`, `api.Clock`, `agent.Halt`, its local `placement.Inventory` and `worker.Operations`. The client credential must identify `config.worker`. Keep the channel, inventory and operation providers alive while borrowed. The loopback exercise uses separately scoped credentials for the worker and the caller that cancels one run. Follow the [transport requirements](transport.md) for deployment.

## Own one lease

```blood
fn turn(registry: plasmaflow.catalog.Registry, config: plasmaflow.agent.Config)
    -> Option<plasmaflow.agent.Progress>
    needs { plasmaflow.transport.Workers, plasmaflow.api.Clock, plasmaflow.agent.Halt,
        plasmaflow.placement.Inventory, plasmaflow.worker.Operations }
    fails { plasmaflow.api.Error } {
    let rows = plasmaflow.agent.poll(config, 1)?
    if rows.is_empty() { return .None }
    let session = plasmaflow.checkedagent.claim(registry, config, rows[0], 30000)?
    let result = plasmaflow.checkedagent.drive(mut session, 16) catch {
        error => { session.close(); fail error }
    }
    session.release()?
    .Some(result)
}
```

A checked session linearly owns the underlying agent session, its worker identity and one reconstructed admission. No caller-supplied workflow callback runs inside it. The [shared agent driver](../packages/agent/drive.blood) owns paging, action budgets, exact successor checks and fresh permissions. Its `drive_decisions` callback accepts a borrowed snapshot and returns a proposal for that same fence. The checked adapter calls `Admission.activate` with fresh authority. Both endpoints use the same placement rules. The worker calls `placement.restore` with the authenticated worker ID and the exact start from the host.

For a custom interpreter, `agent.Session.worker()` returns the worker ID bound to the lease and `session.start_request()` lends the immutable start. `session.snapshot()` reconstructs the bounded prefix for the current fence and returns a borrowed snapshot. End that borrow before mutating the session. A stale proposal fails before submission. An interrupted page request invalidates the volatile session.

| API | Ownership and failure behavior |
| --- | --- |
| `checkedagent.claim` | Acquire the exact candidate and verify the host start locally. A local pin or inventory refusal attempts to release the newly acquired lease. A release failure takes precedence because ownership may be uncertain. |
| `checkedagent.read` | Reopen a lease still held by this identity. A failed read cannot relinquish another session's ownership. |
| `session.state()` | Borrow the last accepted workflow view, pending identity and lease. The pending descriptor grants no send right. |
| `session.renew(ttl_ms)` | Require current local authority and extend the lease from host time. |
| `checkedagent.drive(mut session, budget)` | Bound activations and dispatches independently. Stop on pause, halt, budget, an external wait, unknown evidence or a terminal state. |
| `checkedagent.reconcile(mut session, budget)` | With positive budget, query one outstanding identity. Only a fresh host reply can authorize a replacement execution. |
| `session.release()` | Consume the owner and relinquish its lease. The host still checks access. Terminal acknowledgments already release ownership. |
| `session.close()` | Consume local state without sending a request. A remaining lease can expire or be read by its owner. |

## Schedule checked work

Use [the remote scheduler](remote-scheduling.md) with the [checked turn handler](../packages/checkedagent/turn.blood). The scheduler acquires the lease, lends it to the handler and owns cleanup. The handler restores the exact program once for this claimed turn using the session's authenticated worker identity. It reuses the same admission, history checks and provider guard as the manual worker.

```blood
fn scheduled_turn(
    mut scheduler: plasmaflow.agent.Scheduler, mut owner: plasmaflow.agent.Owner,
    registry: plasmaflow.catalog.Registry, policy: plasmaflow.checkedagent.PendingPolicy,
) -> plasmaflow.agent.Turn
    needs { plasmaflow.transport.Workers, plasmaflow.api.Clock, plasmaflow.agent.Halt,
        plasmaflow.placement.Inventory, plasmaflow.worker.Operations }
    fails { plasmaflow.agent.TurnError } {
    provide { plasmaflow.checkedagent.Turns(registry, policy) } {
        scheduler.turn(mut owner)?
    }
}
```

Keep one scheduler per pinned program and supply an empty `agent.Owner` slot. Use `.Park` to report an unresolved operation as `.NeedsEvidence` without crossing the provider boundary. Choose `.Reconcile` explicitly to query a pending operation on a later turn. A paused or deferred call cannot trigger a lookup. Either policy can run ready work and wake due timers. A new inconclusive dispatch parks until a later turn.

The scheduler's default evidence policy remembers the released fence. When new evidence arrives, call `scheduler.notify_evidence(handle)` and select `.Reconcile` on the next visit. An ordinary queue notification leaves that fence parked.

If the evidence table is full, inspect the owner slot for a suspended lease. To continue before expiry, take ownership with `owner.take()` and lend the returned session to `agent.TurnHandler.run` under `checkedagent.Turns(registry, .Reconcile)`. The new owner must release or close that session. See [remote scheduling](remote-scheduling.md) for the slot lifecycle.

Reconciliation consumes one activation slot and performs one lookup. The dispatch count covers only newly authorized executions, up to the turn budget. A settled receipt leaving a ready workflow returns `.Yielded` for the next turn. Losing authority during a lookup discards the receipt. The next claim under revoked access fails closed. Handle the scheduler error and resume only after the underlying condition has changed. See [the executable recovery sequence](../integration/checkedagent/turn.blood).

## Worker trust

Generic `agent.drive`, `agent.drive_concurrent` and `agent.reconcile` refuse finite sessions. Use the checked adapter whenever the worker must enforce the local release and inventory. The low-level decision APIs accept an explicit trusted interpreter. That interpreter owns the program and provider policy. Use the same interpreter throughout a lease. Neither a custom callback nor an ordinary program registration can replace the host's checked policy.

The [recovery gate](../packages/agent/decision_recovery.blood) compares the interpreter's proposal fence, call ordinal and complete operation against the recovered descriptor before any lookup or resume. A successful replay remains valid for that immutable prefix through a lease renewal. Freshly committed calls and their retries are already bound to the exact decision by the successor checks. A new read reconstructs the prefix again. No cached replay gives permission to execute a provider or replaces live inventory checks.

## Recover interrupted work

The short turn above releases unresolved work for scheduling. A scheduler must explicitly select reconciliation for `.NeedsEvidence`. The dispatch counter covers consumed permissions, including one refused by the local guard before the provider runs. See [the recovery cases](../integration/checkedagent/scenarios.blood) for keeping an owner or reopening it after an uncertain reply.

- After `.UnknownCommit`, discard the volatile owner. Read the current lease or compete for a new one when due. A read never reissues a permission.
- A resumed pending, deferred or scheduled call must match the next call obtained by replaying the committed prefix. An operation reachable on a different branch at the same ordinal cannot pass that check. A failed recovery check prevents lookup and dispatch. A manual owner closes the local session. The scheduler releases a still-valid lease and discards an uncertain session.
- A successful receipt is conclusive only while the worker still has its grant and the result matches the declared Boolean or unit codec. The guard maps malformed results, typed failures and lost authority during a provider call to `.Inconclusive`. A later lookup can settle that same obligation.
- A confirmed receipt completes the attempt. Fenced absence can authorize another attempt within the configured limit. During cancellation, absence closes the unresolved obligation without another send. The provider must supply truthful evidence and fence old attempts before declaring absence.

## Verify the boundary

```sh
blood test packages/agent packages/placement packages/checkedagent --engine vm --frozen
blood test packages/agent packages/placement packages/checkedagent --engine native --release --frozen
blood run checkedagentcheck.main --release --frozen
blood bench packages/checkedagent --samples 21 --warmup-ms 100 --min-ms 500 --frozen --json
```

The [output refinement](../packages/checkedagent/refinement_tests.blood) exhausts 576 single-call cases across two invocation kinds, four sources of authority, twelve request or inventory conditions and six provider results. Its independent oracle compares the actual guarded outcome. Three negative controls require counterexamples for granting a recovered send, accepting a different worker and inferring absence from a malformed reply.

The [manual recovery tests](../packages/checkedagent/recovery_tests.blood) exercise real paging and admission against approved, rejected and malformed prefixes. The [scheduled recovery tests](../packages/checkedagent/turn_tests.blood) cover both pending policies across pending, deferred and retry states. They reject changed pins, general callbacks, wrong branches and malformed history. The [native contract](../integration/checkedagent) checks eight runs over authenticated loopback with two independent registries and a memory journal. It covers release during shutdown, both approval outcomes, a lost permission, a lost observation acknowledgment, malformed output, revocation during execution and lookup, scheduled retry and cancellation during review.

The refinement covers the finite delivery matrix. It does not prove transport delivery, provider truthfulness, database durability or eventual scheduling. The native contract gives evidence for the composition exercised here.

## Measure one guarded lookup

The [benchmark](../packages/checkedagent/bench_tests.blood) uses one worker, four finite instructions and a pending operation with an unsigned input and Boolean output. Both paths check the current grant before and after the provider returns and assert the exact result. One reuses the lease admission. The other reconstructs the same admission on every lookup. The measurement excludes compilation, registry publication, history loading, network and journal access.

Blood 0.0.28 ran 21 release samples on an Apple M4 Pro with macOS arm64. The figures below are per lookup.

| Worker path | Median ns | Range ns | Allocations | Heap bytes | Buffer copies |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keep the lease admission | 390 | 334–929 | 6 | 784 | 4 |
| Restore for each lookup | 29,427 | 28,084–146,354 | 71 | 27,482 | 9 |

The [raw results](results/remote-admission.json) include a shorter nine-sample run. Other workloads shared the machine, so elapsed times include scheduling variation. Allocation counts were stable across both runs. The [allocation test](../packages/checkedagent/access_tests.blood) also covers a synthetic inventory that constructs both authority snapshots during the lookup.
