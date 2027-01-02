# Parallel workflow operations

The [SDK](../packages/sdk/parallel.blood) records a named [instruction](../packages/parallel/protocol.blood) at the current workflow cursor. A run owns the [board](../packages/parallel/board.blood), assigns step IDs and records the order of completions. A worker reconstructs handles from the saved replies when it replays the function.

## Start, stop and join

```blood
priv fn lookup(id: u64) -> plasmaflow.Call<u64> {
    plasmaflow.operation("lookup", .Repeatable, id)
}

priv fn choose(mut ctx: plasmaflow.Context) -> Vec<plasmaflow.Settled<u64>> fails { plasmaflow.Exit } {
    let primary = ctx.start("primary", lookup(42))?
    let backup = ctx.start("backup", lookup(43))?
    let winner = ctx.race("first answer", [
        primary.entry("primary"), backup.entry("backup"),
    ])?
    if winner.key == "primary" {
        ctx.stop("stop backup", backup)?
    } else {
        ctx.stop("stop primary", primary)?
    }
    ctx.join("collect both", [primary, backup])?
}
```

A handle keeps its request type. Joining `Handle<Call<u64>>` values decodes numbers. Joining `Handle<Command>` values checks for JSON `null`. Join reads every outcome in handle order. A failure remains available for later inspection. Stopping asks a live operation to unwind and leaves a completed reply intact. An already authorized send can still succeed after a stop.

Each `Settled<T>` carries a durable `ordinal` and an `outcome`. Match `.Value(value)`, `.Failed { reason, partial }` or `.Stopped(partial)`. Optional partial replies retain their original JSON because a partial value may have a different schema.

## Races and reservations

A race accepts mixed request types. The returned `Winner` contains the key, target and original completion. A started handle can check and decode that completion with `handle.read_winner(winner)`. A missing value indicates a different target or a result incompatible with the request codec.

`plasmaflow.wait_entry("answer", 7)` creates an entry for wait 7. A second key pointing to wait 7 in the same race is an alias. The host binds that wait to its delivery source and submits the immutable delivery ID with the result.

The board registers all entries before a decision. A task may already have finished, or the host can submit several offers before resolving. Each new observation receives the next ordinal at commit, including failures. The lowest ordinal wins. Aliases share a single observation, with the first declared alias supplying the key. Resolution emits one action per distinct wait.

| Reservation | Action |
| --- | --- |
| Winning held delivery | Consume the delivery |
| Losing held delivery | Release the delivery |
| Losing registration without a delivery | Withdraw the registration |
| Independently started task | Retain its live obligation or completed reply |

A released delivery may be held again with the same body. A consumed or currently held delivery cannot be offered elsewhere. A second resolution of an already decided race produces no additional actions. Run cancellation releases every open hold and withdraws registrations without choosing a winner.

## Bounded fan-out

```blood
priv fn read_items(mut ctx: plasmaflow.Context) -> Vec<plasmaflow.Settled<u64>> fails { plasmaflow.Exit } {
    ctx.each("read", 2, [
        plasmaflow.item("red", lookup(1)),
        plasmaflow.item("blue", lookup(2)),
        plasmaflow.item("green", lookup(3)),
    ])?
}
```

The board checks the entire request before admission, including item keys, operation names, JSON, count, width, ID collisions and overflow. A group owns ID `g`. Item `i` owns `g + 1 + i` for its zero-based input position. The whole block remains reserved even when some items never start.

A success frees one slot. The first failure or stopped result closes admission and records its causal item ID. Started items keep running until every admitted item has a conclusive outcome. Results contain the admitted prefix in input order. An empty input completes immediately. A zero width is invalid even for an empty input.

## Scheduling across starts and groups

The [pool](../packages/parallel/pool.blood) is the workflow-facing owner of a board. It tracks unsent IDs in admission order, claimed executions and one parked instruction. A batch has its own width. The pool also caps the total number of live claims across independent starts and the current batch.

Use `decode_instruction(text, limits)` to read untrusted workflow commands. It checks the byte limit, array sizes and fan-out width before typed decoding. The SDK measures the encoded size of a join or batch before allocating its request vector. The engine supplies the pinned per-run limits.

`Limits.answer_bytes` bounds the complete encoded join, batch or winner reply. The pool [measures the borrowed results](../packages/parallel/answer.blood) before copying any payload. A repeated alias counts each time it appears in a join. An oversized result yields the fixed control reply `Answer.TooLarge`. Committing that drive clears the parked instruction and settles any race reservations. The SDK rejects the result, and the original completions remain on the board. Control messages retain their own space independently of this data budget.

1. Prepare a [request](../packages/parallel/update.blood) with `pool.prepare(move request, revision)`. The target commit revision must increase. Gaps are allowed. Preparation reads the pool without copying the board. The update owns its input, affected queue entries and projected answer.
2. Commit the request, command identity and wake decision under the enclosing run's fence. Call `pool.apply(move update)` on the same owner after a successful commit. A competing update from an earlier pool revision is stale. During reconstruction, repeat prepare and apply in committed order, discarding any dispatch indication.
3. `.Issue` for start or stop answers immediately. Join, race and each park. `pool.drive_ready()` requests a single `.Drive` once an answer is available, including an empty batch or a race with completed entries. A ready drive returns an owned answer and clears the parked instruction.
4. `pool.next_claim()` selects the oldest queued ID when there is capacity. Submit `.Claim(id)` and use its target revision as the execution ID. Only a trusted owner receiving a fresh commit acknowledgment can issue a permission. The [update](../packages/parallel/update.blood) itself grants none. Claims remain visible through `pool.execution(id)` until a matching `.Finish` arrives. An inconclusive reply leaves the claim live and unavailable for a second send.
5. The first batch failure closes the queue for that group. Unclaimed members settle locally as stopped. Claimed members retain their execution IDs while draining. Cancellation also closes unresolved races, stops queued work and marks live claims for cooperative cleanup. `active_count()` includes queued and claimed tasks. `drained()` additionally requires that no instruction is parked.

`wake()` becomes true for a ready drive or for queued work with an available claim slot. A full pool does not repeatedly wake the owner for the blocked queue. An immediate SDK answer is a separate reason for the enclosing workflow to run.

The [pool examples](../packages/parallel/pool_tests.blood) check competing commits, width across groups, stale execution reports, empty groups, recovered claims, cancellation and one-shot drives. The [wire tests](../packages/parallel/wire_tests.blood) and [answer tests](../packages/parallel/answer_tests.blood) cover preallocation limits, escaped values, aliases and exact byte boundaries.

## Dispatch and recovery

The [durable session](../packages/durable/obligations.blood) exposes the next claim, parked group, outstanding tasks and reservation decisions. [Runner drive](../packages/runner/runner.blood) advances the workflow until it blocks or spends its activation budget. It commits each claim before handing the fresh permission to the provider. The task identity uses the high bit of the step number and the claim revision, keeping it distinct from serial work on the same run.

Use the [native executor](executor.md) to overlap callbacks. A single owner commits each claim and records reports in arrival order. The owner asks `runner.next_claim(session)` for eligible work. A queued task can remain ineligible while the run waits for a coordinator decision. Host cancellation closes intake and joins callbacks. Cancellation during a claim can leave an unsent operation in the journal for later reconciliation.

An inconclusive operation can remain live while its siblings finish. Reopen the session and use [reconcile_task](../packages/runner/execution.blood) with its original ID to query the provider. A lookup can confirm an earlier effect without executing it again. The [executable workflow](../integration/fanout/workflow.blood) checks this path with typed starts, a join, a race, a stop and a batch. For direct journal ownership, the [lost acknowledgment example](../integration/fanout/recovery.blood) commits a claim, drops the reply and recovers the original receipt without a second permission.

A workflow return stays private until all issued work settles. [Cancellation and rejection](../integration/fanout/closing.blood) withdraw unsent work and retain live obligations through recovery. [Worker handoff](../integration/fanout/handoff.blood) rejects a report under the previous epoch, then accepts evidence for the original task under the new owner.

## Embedding the pure board

1. Pin `Limits` with the run. `steps` counts task and group IDs, including reserved items. `items` bounds one fan-out, race or join. `width` bounds concurrency in one fan-out. The enclosing run owner supplies its own aggregate capacity, byte limits, command receipts, leases and journal version.
2. Start with `Board.new(limits)`. Encode a `plasmaflow.parallel.Event` with `std.json.encode`. Before committing, call `board.validate(event)` on the current fenced prefix. For transactions involving external waits, apply to an isolated candidate to obtain the exact wait actions for the same transaction.
3. Commit the event and dependent changes atomically. Install the candidate or use `board.apply(move event)` against the identical prefix. Only the trusted owner of a fresh acknowledgment can authorize a dispatch for an ID in `Change.started`. A `Change` or `Task` is descriptive data.
4. After a lost acknowledgment or replacement, fold committed events with `board.restore(move event)` in order. This API has no output carrying a fresh dispatch. Inspect `outstanding()` and `pending(id)` for reconciliation. Record `.Uncertain(id)` while a send remains inconclusive. Send `.Finish` only with conclusive evidence for that task. Equal repeated completions preserve the first ordinal. A different outcome conflicts.
5. On cancellation, record `.Cancel` and deliver stop requests. `board.drained()` becomes true once no live tasks or open races remain. The external owner is responsible for authenticating reports, fencing providers, applying reservation changes and enforcing the [interruption protocol](protocol.md#interrupted-operations).

The board uses a sparse step index. Single task lookup is expected constant time. Race registration, resolution and ordered result collection are linear in the relevant group size. The event fold never copies a retained history. Cancellation visits the live task and open race indexes. Outstanding enumeration follows admission order. No worker, timer, mailbox or network runs inside this package.

## Evidence

Run the [board examples](../packages/parallel/examples_tests.blood), [prefix recovery checks](../packages/parallel/validation_tests.blood), [SDK replay examples](../packages/sdk/parallel_tests.blood) and [implementation refinements](../packages/parallel/refinement_tests.blood) together.

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/parallel packages/sdk --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test integration/fanoutproof --engine vm --frozen
blood run fanoutproof.main --release --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/parallel packages/sdk --engine native --release --frozen
blood bench packages/parallel --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

Every model requires an exhausted graph and a proved `try_refine_out` verdict against the actual board, pool or engine. Snapshots preserve the complete concrete state. The checker also attempts illegal actions from the discovered alphabet. Negative controls require specific state, output or admission violations.

| Finite domain | States | Edges | Depth | Rejected mutations |
| --- | ---: | ---: | ---: | --- |
| [One start](../packages/parallel/start_proof_tests.blood), acknowledgment loss, uncertainty, stop, cancellation, success, failure and stopped evidence | 14 | 56 | 4 | Recreate dispatch on recovery, abandon an uncertain send |
| [One race](../packages/parallel/race_proof_tests.blood), one independent start, two aliased waits, a third pending registration, cancellation and repeated observations | 68 | 214 | 8 | Prefer an earlier declaration, release a losing hold twice |
| [Two races](../packages/parallel/reservation_refinement_tests.blood) sharing one delivery, with aliased waits, mixed results and repeated join handles | 506 | 4,554 | 7 | Reuse a spent delivery, change its body, lose a hold or release, drop a failed result, change the winner |
| [One batch](../packages/parallel/batch_proof_tests.blood), three inputs, width two, all success and failure orders and cancellation | 53 | 222 | 6 | Admit the spare after failure |
| [One pool](../packages/parallel/pool_proof_tests.blood), two starts, one shared slot, fixed claim revisions, acknowledgment loss, stale reports, join and cancellation | 43 | 66 | 9 | Wake for a full queue, accept a substituted execution |
| [Engine fold](../integration/fanoutproof), two claimed or queued items, one success, one failure, lost replies, crash and cancellation | 31 | 82 | 8 | Repeat a lost claim, abandon live work, replace a stale fence |
| [Interrupted batch](../integration/fanoutproof/main.blood), every committed prefix with an optional pause and handoff | 2,980 | 8,554 | 10 | Forget a pause, issue a permit for the old owner, accept a stale fence |

A pause blocks new claims. A task already in flight can still finish. The [model](proofs/index.md) allows a handoff before, during or after the pause. The engine rebuilds each history and checks the queue, task identities, dispatch permissions and ordered result.

Every execution in this model settles if a worker keeps making progress, outstanding tasks eventually get evidence and a paused batch eventually resumes or is cancelled. [Removing any one assumption](../integration/fanoutproof/progress.blood) produces a repeatable stall.

These are separate finite proofs. Arbitrary widths, nested groups, unbounded payloads, mailbox transactions, cross-run interference, external evidence and distributed execution require additional arguments. The executable prefix checks exercise JSON encoding and reconstruction separately.

The [release workloads](../packages/parallel/bench_tests.blood) time a 128-item batch at width eight, 64 keys sharing 16 reservations, reconstruction of 128 completions, 128 claimed pool operations and indexed reads of 1,024 results. The [allocation check](../packages/parallel/benchmark_tests.blood) permits zero heap allocations and zero buffer copies for those indexed reads after preparation and for a fresh claim proposal over a completed prefix.
