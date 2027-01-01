# Locks and owned children on remote workers

[Remote worker](agent.md) · [Coordinator lifecycle](coordination.md) · [Workflow example](../integration/remotecoordination/workflow.blood) · [Host policy](../packages/dispatch/grants.blood)

A remote workflow can hold a lock across activations, update a protected value, start an owned child and wait for its result. The host checks the registration, commits each request and derives its answer from the coordinator journal. The worker receives a replayable result through ordinary workflow history.

## Register a parent

This [host fixture](../integration/remotecoordination/fixture.blood) grants one worker access to a single parent's inventory reservation and exact shipment request. Register each replacement worker separately.

```blood
let shipment = plasmaflow.api.Start {
    handle: .{ run: 2, program: 102 }, workflow: "ship", version: "v1", input: "42",
}
let parent = plasmaflow.dispatch.Program {
    worker: 11, program: 101, workflow: "fulfil", version: "v1",
    operations: [.{ name: "packs", recovery: .Reconcile }],
    coordination: [.{
        parent: 1,
        locks: [.{ name: "warehouse/east", until_ms: 100, values: ["42"] }],
        children: [shipment],
    }],
}
```

The example clock starts at 10 ms. Use absolute Unix milliseconds with a live clock. Bind the registered programs to `dispatch.Registered` and provide a journal, queue and trusted clock to `dispatch.Host` or `dispatch.CachedHost`. Keep the [authenticated transport](transport.md) and host authorization consistent across the namespace. Authorize the child's execution separately under its own program.

| Grant | Enforcement |
| --- | --- |
| Parent | The worker, program, workflow and version must match. Coordination is disabled by default. Each enabled parent run must have one matching registration. |
| Lock | Name, scope and capacity must match exactly. Defaults are shared scope and capacity one. Acquisition and renewal must stay within `until_ms`. The coordinator checks actual time, ordering, ownership and live capacity. |
| Protected write | The host matches an issued ticket against immutable acquisition history and the current epoch. The value must match an allowed canonical JSON string. An empty list denies writes. Release retires the ticket. |
| Child | A new `.Owned` start requires the `.General` profile, no manual retry budget and an exact match on the registered request, including input, limits and run identity. Join and cancellation require the exact child handle and address issued to this parent. |
| Excluded actions | The registered policy denies detached starts and subject admission. The worker cannot provide a coordinator command, result, closure reason or launch receipt. |

The registered policy trusts general workflow code for its application logic. It checks coordination requests on proposal and again before resolving a committed wait. A ticket or child reference requires a backward scan of the completed steps to find the original issuance. Long gaps between issuance and use increase the cost of this check.

The [host](../integration/remotecoordination/cuts.blood) returns `.Denied` for an unsupported child profile or retry budget before recording the request, even with an exact grant. The [original grant](../packages/dispatch/grant_proof_tests.blood) still permits joining or cancelling a previously issued handle.

A custom `dispatch.Access` implementation owns the same checks in `propose`. It must reject unsupported actions and authorize the full request, including any nested start. The finite profile excludes these operations.

## Execute and recover

```mermaid
sequenceDiagram
    participant W as Worker
    participant H as Dispatch host
    participant R as Parent journal
    participant C as Coordinator journal
    participant D as Child dispatcher
    W->>H: Propose SDK step at parent fence
    H->>R: Authorize and commit the step
    H-->>W: Request pending
    W->>H: Coordinate at acknowledged fence
    H->>R: Verify lease and committed step
    H->>C: Invoke by parent and ordinal
    alt Waiting for a lock or child
        H-->>W: Unchanged parent fence
        D->>C: Record launch or terminal evidence
    else Ready
        H->>R: Commit coordinator result
        H-->>W: One parent revision advanced
    end
```

1. Call `agent.drive` on a claimed session. A `.Request` or `.Closing` state takes priority over new work. A pending turn returns `.Blocked` without spending another activation. Allow a later turn after the host advances a child or frees a lock. A spent budget can return `.Yielded` with the request already committed.
2. Run the trusted [child driver](#drive-the-host) under the same journal as the endpoint. It owns launch, cancellation, observation and lock expiry. A parent result remains private until every owned child settles. An authorized launch whose response was lost must be reconciled before cancellation can finish.
3. Keep the worker lease live while a protected body is suspended. Renew it before expiry. Releasing or reclaiming a lease changes the epoch and revokes old lock slots. A replacement can resume a child join. A replacement inside a lost critical section must stop and let the host cancel or recover the run under an explicit policy.
4. Discard a session after a lost response. Use `agent.read` under a live lease or claim again when eligible. A repeated coordinator turn for the same parent and ordinal resolves the recorded operation. The two journals commit separately. Recovery handles a durable coordinator result whose parent acknowledgment still needs to commit.

The [task protocol](../packages/tasks/tasks.blood) carries the exact run fence in `Coordinate(expected)` and `Confirm(expected)`. Uncoordinated state omits the optional coordination field. A pending reply must preserve the whole parent state apart from the sampled host clock. A resolved request adds one completed step. A resolved closure publishes a terminal result without adding a step. Neither reply grants a provider call.

## Drive the host

Use [`dispatch.ChildDriver`](../packages/dispatch/child_driver.blood) beside the worker endpoint. A driver belongs to one append-only journal namespace. It needs only `store.Journal`, and the two workflow callbacks stay in [separate worker sessions](../integration/remotecoordination/driver_contract.blood).

```blood
let destination = plasmaflow.dispatch.Program {
    worker: 12, program: 102, workflow: "ship", version: "v1",
}
let programs: Vec<plasmaflow.dispatch.Program> = [parent, destination]
let driver = plasmaflow.dispatch.ChildDriver.new(.Some(1000))?
let turn = driver.turn(now_ms, programs)?
```

Supply trusted, nondecreasing Unix milliseconds in the signed 64-bit range and the same live registration snapshot used by `dispatch.Registered`. The driver caps scheduled wake-ups at the last representable instant. At that instant an idle driver can still receive explicit notifications. Each active turn refreshes the projection, expires due lock holders and waiters in one transition and services at most one intent. The bound counts decisions. Cold recovery folds the coordinator history. A fresh launch replays the parent and an observation may replay the child. The driver keeps its own projection for the life of the instance. It retains no connection or launch permission. The endpoint cache budget applies to the endpoint only.

| `turn.next` | Host response |
| --- | --- |
| `.Now` | Schedule another bounded turn. |
| `.At(ms)` | Wake at the earlier lock deadline or polling deadline. |
| `.Idle` | Wait for notification. Passing `.None` to the constructor disables periodic polling. |
| `.Stopped` | Release the driver. This instance cannot resume. |

To [share a journal owner](concurrent-ingress.md#share-the-journal-with-scheduled-work), use `owner.turn(turn.next.wait_ms(clock_ms))` after each driver turn. Read the clock again after servicing the intent. The delay is zero for due work, capped at `u32.MAX` milliseconds for a future deadline and absent when the driver is idle or stopped. Recheck the deadline each time the wait ends. Keep periodic polling enabled if another process can write without waking this host.

Call `driver.notify()` after child completion, parent requests, grant changes or other external writes. It breaks a wait and preserves the exclusive run cursor. A denied or interrupted low-numbered row cannot keep the driver from considering the next run. After an interrupted pass the driver revisits the skipped prefix before parking. Call `driver.stop()` at shutdown. Cancellation remains a separate durable request. A new driver starts at the beginning and reconstructs its projection from the journal. Keep the instance alive between turns so that repeated low-numbered arrivals cannot starve later work.

The driver accepts up to 256 program registrations. It does not retain them across turns. Only an owned child may launch. The host matches an eligible parent registration against its stored start, requires the full child grant for that parent run and checks an independently registered destination. Each worker and program pair for either program must be unique. A replacement registration cannot resolve an ambiguous pair. The check is independent of list order. Finite, detached and subject launches are outside this driver's admission policy.

Before a new launch authorization, the coordinator reads each [owned ancestor](coordination.md#child-and-subject-ownership). A cancelling or terminal ancestor leaves an unsent launch pending with `.Stale`. The parent worker must finish the closure turn to withdraw the child. An authorization already in `.Sending` can still reach the gateway. The coordinator must reconcile that start and propagate cancellation. Parent and coordinator writes are separate, so a cancellation concurrent with the driver’s read can still race authorization.

| `turn.event` | Meaning |
| --- | --- |
| `.None` | No intent selected. `turn.expired` separately records lock expiry. |
| `.Serviced(intent)` | The gateway handled one authorized launch, cancellation or observation. The child can still be active. |
| `.Denied { intent, reason }` | The host withheld the request. The intent stays pending for a later authorized turn. |
| `.Refused { handle, reason }` | The gateway declined a launch or a different immutable start occupied its ID. The coordinator saved the rejection. |
| `.Recovered(handle)` | A previously authorized launch already committed. Recovery verified its original start without sending another request. |

The [two-host contract](storage.md#two-active-hosts) tests both a running driver and replacement processes that exit at four distinct commits. Recovery reads a committed start under a withdrawn grant while a journal layer refuses writes to that child.

If a turn fails, handle the reported error and retry from the same journal. The cursor moves ahead of a failing row. A lost reply can leave the launch in `.Sending`. With a live grant the gateway deduplicates an identical start. After revocation, [launch recovery](../packages/coordination/dispatch.blood) reads the immutable admission without issuing another launch. Observation and cancellation of an existing owned child can finish after grant withdrawal.

`Session.recover_launch(handle, at_ms)` requires a current coordinator prefix and a child in `.Sending`. It returns a `LaunchRecovery` value or propagates a coordinator error.

| Admission at the child run ID | Result | Effect after revocation |
| --- | --- | --- |
| Missing | `.Pending` | Keep the launch pending. An earlier request can still arrive. |
| Identical | `.Recovered` | Record the original launch and resume observation or cancellation. |
| Valid but different | `.Conflict` | Record `.Rejected(.Conflict)` and release the parent's wait. The immutable admission prevents any delayed request from replacing it. |
| Damaged or unreadable | Error | Keep the launch pending. The stored program pin is validated before comparison. |

A refused or withdrawn reservation retains its outcome for the original parent. It cannot grant ownership of an independent run at that ID. The [collision checks](../integration/remotecoordination/collisions.blood) exercise different inputs and programs, cancellation, damaged admissions and an independent run that acquires its own lock across worker restart. A persisted parent binding still requires the matching live owner.

## Admit an owned child

The child run can appear in the work queue before its launch acknowledgment reaches the coordinator. The [supervisor and dispatch host](../packages/coordination/readiness.blood) use the same readiness rule, even when the child workflow never uses a lock or starts a child.

| Coordinator state | Remote behavior |
| --- | --- |
| Queued, ready or sending | Refuse claims and new work. The dispatcher retries an uncertain launch with the original start. |
| Running | Allow the matching child to compete for a lease under its own program. Check its active reservations before issuing work. |
| Cancellation requested | Refuse new work immediately. Once gateway delivery moves the child to `.Cancelling`, allow a replacement worker to reconcile outstanding effects. |
| Draining or terminal | Keep the run out of execution. |

The host records the first observed parent handle in the child's [run journal](storage.md#parent-binding). Replacement workers and a cold host recover the same binding. An absent, inconsistent or unreadable registration for a known child blocks execution. An earlier lease without a binding still requires a live check. An independent run can become owned later, so the host never caches an absence across requests. Keep both journals in one append-only namespace and restore them together. Before the first positive binding, a missing coordinator stream is indistinguishable from an independent deployment.

The host checks new work before committing it and checks fresh grants again before returning them. This includes an observation that would issue an immediate retry. A confirmed result, an exhausted attempt or cancellation evidence can still settle the pending attempt. Passive reads remain available after lock expiry.

Every provider send uses `Confirm(expected)` immediately beforehand, including sends from plain and parallel workflows. Confirmation rechecks the exact run fence, live lease and current coordinator authority. It replaces the existing pre-send read, so it adds no worker round trip. A worker can still stall after confirmation, and the two journals commit separately. External resources must enforce fencing and idempotency at the point of effect.

## Bound the coordinator cache

Set `dispatch.CachedHost(.{ coordinator_bytes: 1048576 })` to retain one projection of up to 1 MiB of canonical coordinator frames. The default is zero. For mixed workloads, give the coordinator enough space to retain its current prefix so plain runs can check ownership without replaying the stream at every gate. An empty namespace needs only a head lookup. The run cache and coordinator budgets together may use up to 512 MiB. Container overhead and active calls consume additional process memory.

One host scope belongs to one append-only journal namespace. Each turn checks the coordinator head and folds the missing suffix. A busy slot uses a separate projection. An oversize projection is discarded after use. This cap controls retention. Cold recovery can still require reading the complete stream. Change the host scope when restoring or replacing a database.

## Check the contract

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/agent packages/activation packages/dispatch packages/bridge packages/coordination packages/durable packages/supervisor integration/remotecoordination --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/agent packages/activation packages/dispatch packages/bridge packages/coordination packages/durable packages/supervisor integration/remotecoordination --engine native --release --frozen
blood run agentcheck.main --release --frozen
blood run handoffproof.main --release --frozen
blood run dispatchcachecheck.main --release --frozen
blood run remotecoordinationcheck.main --release --frozen
blood bench packages/dispatch --frozen --samples 9 --warmup-ms 100 --min-ms 100
```

| Bounded correspondence check | Domain | Negative controls |
| --- | --- | --- |
| [Host grants](../packages/dispatch/grant_proof_tests.blood) | 8 prepared history or policy contexts × 21 proposals, 168 edges | Transfer a ticket, resurrect a released ticket, substitute child input, ignore revocation |
| [Worker acknowledgments](../packages/agent/coordination_proof_tests.blood) | 3 wait phases × 11 responses, 33 edges | Trust a grant, accept changed ownership, assume a lost response succeeded |
| [Child ownership](../packages/coordination/child_refinement_tests.blood) | 14 states, 30 edges, depth 6 | Close early, admit before launch, ignore cancellation, lose the known parent or block independent work after refusal |
| [Child driver](../integration/remotecoordination/driver_proof.blood) | 14 states, 70 edges, exploration depth 7 | Lose position on notification, ignore revocation, ignore shutdown, forget a child on restart |
| [Provider handoff](../integration/handoffproof) | 231 states, 1,408 edges, depth 7 | Send twice, replay a read, send after replacement, guess absence, ignore provider fencing |

Each check requires an exhausted graph, production correspondence and a detected violation for every mutant. The first two use one-state graphs at depth one. The [driver model](../integration/remotecoordination/driver_model.blood) covers two children and five actions. It checks every edge from its shortest prefix against fresh real memory journals. The longest prefix is six actions. This reset-based check does not exhaust every concrete history for an abstract state. Arbitrary histories, journal isolation, network failures and scheduler fairness need separate evidence. The [underlying coordinator checks](coordination.md#evidence-and-bounds) cover ticket and child transitions.

The [authenticated loopback exercise](../integration/agent/coordination.blood) drops a successful lock acknowledgment, restores the worker and checks the protected write and child withdrawal. The [native contract](../integration/remotecoordination) covers both dispatch hosts, grant revocation, unauthorized proposals, interruption on either journal, a lost authorized launch, cancellation, a contended acquisition across renewal, explicit handoff, lease loss and lock expiry before provider dispatch. A [plain child workflow](../integration/remotecoordination/managed.blood) exercises unacknowledged starts, older leases and an independent lease acquired before the parent registered its child. The [pre-send tests](../integration/remotecoordination/child_fences.blood) interrupt a fresh grant with cancellation or owner replacement, withhold the coordinator from a cold host and check that a retry cannot advance the run after cancellation.

A [transfer interruption](../integration/remotecoordination/leases.blood) checks both sides of a lease change. If the run append fails before committing, the next holder sees the original refusal. If the lease has advanced but updating the coordinator fails, the host returns `.UnknownCommit`. Inspect the current lease before deciding whether to retry. The scheduler must never skip a committed takeover as a lost race.

The [driver contract](../integration/remotecoordination/driver_contract.blood) uses one worker for the parent and another for the child. It interrupts launches before and after the child commit, revokes authorization, attempts recovery against a different input, and keeps changing the coordinator between probes. It checks that an interrupted low-numbered launch leaves later work reachable and that matching registrations cannot launch detached or subject work. The [deadline case](../integration/remotecoordination/driver_expiry.blood) expires a lock, checks FIFO promotion, rejects a backwards clock and observes the return to polling.

The [three-level exercise](../integration/remotecoordination/nested_launch.blood) runs an order, its shipment and a packing workflow in separate worker sessions. It restarts the driver on either side of packing admission. Only a grant to the shipment can authorize a new packing run. A committed admission can be recovered after all grants are withdrawn.

Each restart is paired with three [lost worker replies](../integration/remotecoordination/nested_recovery.blood). All six traces count the host's fresh permissions before dropping a reply. Each trace requires exactly one permission and reopens every journal to check ownership, lease release and the order in which the two joins drain.

| Lost packing reply | Recovery on a cold host | Provider calls |
| --- | --- | --- |
| Initial grant or final send confirmation | Cancel the order while packing still owes evidence. The shipment and order both wait until the driver observes their respective children. | One lookup, zero sends |
| Committed observation | Recover the recorded result and complete both joins. | One send, zero lookups |

Cancellation clears the join registration immediately. The owner still counts the child until terminal observation. The [prefix checks](../integration/remotecoordination/nested_tests.blood) reject early release, a join targeting the wrong child and duplicate permissions even if the provider saw only one send.

The [two-host SQL exercise](storage.md#two-active-hosts) transfers both an owning parent and its child to a replacement worker. It uses independent TLS hosts, then reopens both run journals and the coordinator after completion.

### Child observation benchmark

The [driver benchmark](../integration/remotecoordination/driver_bench.blood) compares the bounded host turn with a direct coordinator refresh, seek and dispatch. Nine running children share one memory-backed journal. The first observation warms both paths. Each of 21 alternating pairs measures the remaining eight observations. The exercise checks the order, event, coordinator revision and each child revision. Blood 0.0.28 in release mode on a shared Apple M4 Pro measured these per-observation costs.

| Host path | Median | p95 | Median allocations | Median allocated bytes |
| --- | ---: | ---: | ---: | ---: |
| Manual | 1.942 µs | 2.010 µs | 6 | 2,176 |
| Child driver | 1.989 µs | 2.020 µs | 6 | 2,176 |

These timings exclude cold recovery, launch admission, worker execution, database I/O and network latency.

### Ordinary dispatch benchmark

The [dispatch benchmark](../integration/dispatchcache/batch.blood) appends 16 ordinary steps after either four or 256 completed steps, with no coordinator stream. Each host runs 21 alternating batches with one untimed read before each batch. The benchmark compares every response and verifies the final revision. On a shared Apple M4 Pro with Blood 0.0.28 in release mode, the retained run prefix gave these per-append measurements.

| Prior steps | Median | p95 | Median allocations | Median allocated bytes |
| --- | ---: | ---: | ---: | ---: |
| 4 | 4.622 µs | 14.500 µs | 7 | 4,443 |
| 256 | 3.591 µs | 3.820 µs | 7 | 14,019 |

The [recorded run](results/remote-coordination.json) used inline canonical comparisons. The [paired workload](performance.md#worker-dispatch) measured one fewer allocation and 264 fewer bytes per cached append. These measurements include a memory-backed head lookup. Networked database latency depends on the storage deployment.

### Pending join benchmark

The [benchmark](../integration/remotecoordination/benchmark.blood) sends the same serialized wait to a memory-backed host, retaining the parent prefix in both variants. Each variant receives one untimed warm-up and eight measured calls in each of 21 alternating pairs. It checks every response byte, both journal revisions and provider counts. A [separate probe](../integration/remotecoordination/retention.blood) checks exact-byte retention, one-byte overflow, suffix refresh and eviction after growth.

Blood 0.0.28 in release mode on a shared Apple M4 Pro measured the following per-call averages over batches. The coordinator contained 66 revisions and 5,988 canonical bytes. This measures direct host dispatch including serialization and journal reads. It excludes sockets, authentication, provider execution and database I/O.

| Coordinator prefix | Median | p95 | Median allocations | Median allocated bytes |
| --- | ---: | ---: | ---: | ---: |
| Replayed on each turn | 34.494 µs | 35.104 µs | 184 | 74,415 |
| Retained at the exact byte limit | 5.229 µs | 5.265 µs | 12 | 4,895 |

A separate prepared-resource benchmark measured 256 mixed lock checks against eight grants in 10.810 µs median and 25.906 µs p95. The allocation test enforces zero heap allocations and zero buffer copies for prepared resource matching. Timing depends on host load, suffix size and storage latency.
