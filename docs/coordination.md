# Cross-run coordination

[Workflow methods](../packages/sdk/coordination.blood) · [Request contract](../packages/interrun) · [Runner bridge](../packages/bridge) · [Coordinator](../packages/coordination) · [Trigger evaluation](../packages/triggers) · [Live contract](../integration/coordination)

A coordinator serializes resource transfers, child ownership, subject admission and delivery receipts within one journal namespace. It reserves **run 0**. Give each ordinary run a unique positive ID in the signed database range. A namespace has one coordinator stream, shared across processes.

## Holding a lock across activations

```blood
priv fn update(mut ctx: plasmaflow.Context, grant: plasmaflow.interrun.Grant)
    -> u64 fails { plasmaflow.Exit } {
    ctx.write_locked("count", grant, 17u64)?
    17
}

pub fn allocate(mut ctx: plasmaflow.Context, deadline_ms: u64) -> u64 fails { plasmaflow.Exit } {
    ctx.lock<u64>("reserve", .{ name: "stock", expires_ms: deadline_ms }, { mut inner, move grant =>
        try update(mut inner, grant)
    })?
}
```

`ctx.lock` records acquisition, runs the body and records release on a definitive return. A yielded body propagates `Exit` with `?` and keeps its grant. Replaying a completed acquisition returns the original ticket. The [executable replay example](../packages/bridge/sdk_tests.blood) stops inside the body and checks that the next step stays unchanged until the write resolves.

Use `ctx.acquire` and `ctx.release` for explicit lifetimes. `ctx.renew_lock` extends a live reservation to a strictly later absolute Unix millisecond. Call it before the old deadline. Expiry is exclusive. A transfer or cancellation revokes the old ticket and worker epoch. A resumed body with a lost grant must fail closed. A new critical section needs a fresh acquisition.

`ctx.write_locked` sets one coordinator-owned JSON value in the same journal append that verifies the current holder. For external writes, pass the ticket to a resource that enforces fencing. A worker can stall between a validity check and a write. A capacity greater than one permits several simultaneous holders, so a provider must validate the applicable slot or the full live set.

### Queue and deadlock policy

- `.Shared` uses the namespace. `.Run` partitions by run. A resource's first claim fixes its capacity from 1 to 65,536. Capacity one is an exclusive lock.
- Each claim has an owner, an actor address and an absolute expiry. A run can have up to 4,096 live claims. The revision of the accepted request is its ticket. Releasing a waiter removes it. Releasing a holder promotes the oldest remaining waiter. An expiry transition processes every deadline through its supplied time before any action becomes visible.
- An actor takes shared names in increasing byte order, then run-local names in increasing byte order. It may have at most one waiting claim. A repeated or descending acquisition fails with `Deadlock`. Wait edges through held resources therefore increase in order. Within one queue they point to earlier tickets.
- A parent may join only a direct child and holds no live lock or waiting claim while joining. It cannot acquire until the join resolves. Parent-to-child joins strictly increase ancestry depth.
- FIFO progress assumes that holders eventually release or expire, the host advances time and the scheduler services every eligible run. Indefinite renewals or an unresolved external effect can postpone a waiter indefinitely.

A host can inspect `session.position(token)`, `session.pool(owner, scope, name)`, `session.deadline()` and `session.read(owner, scope, name)`. These are local projections. `session.current(token, at_ms)` also checks the coordinator head. Call `session.expire(at_ms)` at a due deadline when no other command is advancing time. This checks the journal head, allocates an internal key and expires all due holders and waiters in one append. It returns true when it advances the projection. An idle poll returns false and leaves the clock and revision unchanged. A stale prefix or clock regression returns `Stale` even on an idle poll.

## Child and subject ownership

```blood
pub fn build(mut ctx: plasmaflow.Context, move start: plasmaflow.api.Start)
    -> plasmaflow.interrun.Outcome fails { plasmaflow.Exit } {
    let child = ctx.start_child("index", move start, .Owned)?
    ctx.join_child("indexed", child)?
}
```

The child start intent and parent address are one coordinator record. The bridge derives the address from the parent's committed step ordinal. The parent can inspect or cancel only a matching child handle at that address. The root owns a maximum depth of 32 and a cumulative limit of 4,096 descendants, including detached children. Terminal children remain in lineage and count toward the cumulative bound.

`ctx.join_child` returns `.Ended(view)` when the entire encoded join reply fits in 256 KiB, including the envelope and escaped output. A larger terminal view produces `.TooLarge(handle)` for that same child. Both cases settle the join. The coordinator retains the complete view. An authorized host can read it with `session.outcome(handle)` or `plasmaflow.api.Gateway.inspect(handle)` outside workflow replay. Include `.TooLarge` in exhaustive matches and upgrade readers before recording that variant. Existing replies that fit keep their original bytes.

| Policy | On parent cancellation | On parent completion |
| --- | --- | --- |
| `.Owned` | Propagate the request recursively. Await all attached outcomes. | Hold the terminal gate until every attached child settles. |
| `.Detached` | Leave the independent child running. Release any parent join registration. | An explicit join waits for the child. Otherwise completion proceeds. |

`ctx.cancel_child` records a cooperative request. A child cancelled before dispatch authorization is withdrawn. An authorized launch may have reached the gateway, so it remains visible until a retry or [admission recovery](remote-coordination.md#drive-the-host) settles it. Then cancellation targets the live child through `durable.cancel_owned`. Only that trusted route can use the reserved control key `api.RUNNER_KEY_BASE - 1`. A confirmed terminal outcome, including retained output, survives a later cancellation.

Before a new launch or a workflow operation, the [coordinator](../packages/coordination/active_owner.blood) checks each owned ancestor in its run journal. A cancellation can already be durable there while the immediate parent is still waiting. The check stops at the first detached link. A parent waiting for its children during normal completion can still let them finish.

For direct [host commands](../packages/coordination/journal.blood), a managed holder must also be running, unpaused and in the recorded epoch. Its lock can still be released during cleanup. Exact retries recover the original receipt even when cancellation arrives before the reply. The host manages the lifetime of an external holder without a run journal.

The runner keeps one [status observation](../packages/durable/status.blood) per ancestor level and one for the direct caller. Each check reads fresh heads. Only an unchanged run ID, program, revision and epoch can skip replay. Keep the session in one append-only journal namespace. Discard it when switching stores or rolling back a transaction.

If a child never launched, `session.outcome(handle)` keeps the refused or withdrawn result for its parent. The ID remains unavailable to another coordinated launch. An independent durable run at that ID can register its own root and acquire locks. Its current ownership takes precedence in `session.state(handle)`. Joining or cancelling the old child cannot affect that root.

`ctx.latest(name, subject, start)` admits an independent run for a fixed subject. The active run continues. Only the newest pending input survives, with each discarded run pointing to its successor through `Superseded`. Releasing the active subject and promoting the successor share a coordinator transaction. A subject never promotes before attached children drain.

## Driving the host

1. Open `plasmaflow.coordination.open()` under the same `plasmaflow.store.Journal` as the run. The session captures one head and validates canonical, versioned, checksummed records up to that revision. Reopen after a stale write, a lost commit response or an outer transaction rollback.
2. Commit `Action.Coordinate` on the parent before calling `plasmaflow.bridge.advance`. Supply the actual committed parent fence, step ordinal and request bytes in `bridge.Obligation`. The bridge checks the run head. The runner is trusted to supply the committed request for that step. A `Pending` result leaves the same wait in place. A `Ready(bytes)` result can be committed as `Reply.Value(bytes)` against the original parent fence.
3. Use `session.next_intent(after_run)` for a bounded dispatch slice under `plasmaflow.api.Gateway` and the journal. Start at zero, pass the previous run ID to seek strictly beyond it, and restart at zero on a later pass when the cursor returns `None`. A promoted run can have a smaller ID. The cursor seeks in the active B-tree and allocates no queue snapshot. `session.pending()` returns the complete ordered list for inspection. `session.dispatch(handle, at_ms)` performs one launch, cancellation or status observation. An unresolved launch retains the exact request in `session.start_request(handle)`. `session.state(handle)` shows ancestry, phase, joining, owned count and admission closure. `session.outcome(handle)` exposes terminal results. Apply a bounded polling policy to live observations.
4. Before permitting new external work, use `bridge.assert_active` to check the parent fence and every retained workflow lock. Use `bridge.close` with `.Cancel` on a definitive failure or cancellation and `.Complete` at successful unwind. Completion seals admission. While close returns false, keep driving pending children and recheck the gate before parent closure. A normal workflow yield never closes the owner.

Direct host commands use a unique key from 1 through `api.RUNNER_KEY_BASE - 1` **on the coordinator stream**. Identical retries return the original revision. A changed action or timestamp under the same key fails. Workflow calls are indexed by the full run and step pair. A command in the internal range is allocated from the coordinator revision, avoiding truncated identities. Repeated calls compare the pinned owner and original action. Child handles survive worker replacement. Lock grants remain epoch-specific.

The journal serializes conflicting updates to one stream. A run and the coordinator have separate transactions. A failed append leaves the session unchanged. An ambiguous append can already be durable. Reopen and retry the original request to resolve it. Dispatch only after the outermost transaction commits. The host must prevent other writers from bypassing the coordinator's lifecycle and must authenticate callers before allowing journal or gateway access. Database integrity and stable idempotent start keys are trusted. Histories and receipt indexes grow with retained commands. Opening a new coordinator folds its complete history. Keeping a coordinator session and calling `refresh()` reads only the missing suffix.

### Worker replacement and restart

The [runner](../packages/runner) handles the parent side of the protocol. `drive` creates a temporary projection. `drive_with` reuses a coordinator across slices. Either method parks while an attached child has work outstanding. The host still owns child launch, cancellation and observation through `session.dispatch` and an authorized gateway.

After a committed handoff, `follow` checks the new parent epoch against the journal head, revokes old lock slots and preserves existing children. It can catch up across several handoffs in one transition. A reserved critical section whose ticket disappeared fails closed. Cancel the parent or recover it under a policy that reacquires the resource. The [replacement exercise](../integration/coordination/commit_cuts.blood) loses the acknowledgment at this boundary, then checks that the new worker can cancel without acquiring the old grant. [Workflow recovery](../integration/relations) also covers detached children, blocked joins, FIFO expiry and interrupted writes in both streams.

## Trigger preview and delivery

An ingress adapter authenticates an event or webhook before constructing `plasmaflow.triggers.Event`. Use a distinct trigger ID for every immutable definition. `trigger.evaluate(event)` checks the source, exact JSON equality filters, typed picks and selected subject without starting a run. A path is a vector of literal object keys. An empty path selects the root. Missing fields use a declared canonical fallback when present. A present field of the wrong type fails. Picks construct the output object in declaration order. With no picks the canonical body passes through unchanged.

For checked programs, copy the exact workflow limits into `trigger.target.limits`. The checked finite profile uses `administrative_bytes: .Some(0)`. Ask the trusted registry for `registry.trigger(project, delivery, profile)` and set `delivery.admitted = .Some(admission.start_request().to_owned())`. The host binds the normalized input and proof to the preview. The coordinator verifies the run, program, workflow, version and limits before accepting the override. Plain deliveries use the preview input directly.

Submit `.Deliver(delivery)` once per source identity. The durable key is the trigger ID plus delivery key, or the scheduled due millisecond. An identical delivery under a different host command key returns the first receipt. Changing the event, proposed run, definition or admitted request under that identity fails. Inspect `session.receipt(delivery.identity()?)` for an accepted, skipped, filtered or rejected payload. Authentication, definition, size and schedule errors can reject a command before any receipt exists. A subject pins its overlap policy.

| Overlap | When occupied |
| --- | --- |
| `.Allow` | Admit concurrent independent runs. |
| `.Skip` | Record the skip without starting a run. |
| `.Latest` | Retain only the newest pending input while the active run continues. |
| `.Replace` | Coalesce pending input, request active cancellation and wait for closure before promotion. |

`session.next_tick(trigger, at_ms)` derives the next due occurrence from the committed cursor. `.CatchUp` returns the oldest missed tick. `.Coalesce` returns the newest due tick with an exact omitted count. Supply that tick as `Event.Tick` at the same clock reading. The coordinator verifies it and advances the cursor with the receipt, even for a filtered occurrence. Fixed intervals and `triggers.daily` use a pinned UTC offset. They do not apply daylight-saving transitions or an external timezone database.

## Evidence and bounds

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/coordination packages/triggers packages/bridge --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/coordination packages/triggers packages/bridge --engine native --release --frozen
blood run memorycheck.main --release --frozen
blood run remotecoordinationcheck.main --release --frozen
blood run sqlitecheck.main --release --frozen
blood bench packages/coordination packages/triggers --frozen --samples 9 --warmup-ms 100 --min-ms 100
```

Use the [disposable PostgreSQL instructions](storage.md#run-the-contracts) for `pgcheck.main`. The [shared recovery exercise](../integration/coordination) uses two writers starting at one prefix, 96 contenders for four slots, interrupted commits, an acknowledged launch with a lost reply, subject coalescing, a retained workflow grant, renewal, unwind and revocation. These are interleaved transactional tests. The benchmark separately measures 256 grant checks, a complete 96-ticket in-memory queue lifecycle, and a coalesced schedule calculation. Allocation tests enforce zero heap allocations and zero buffer copies for [prepared token checks](../packages/coordination/locks_tests.blood) and [coalescing the largest tested time gap](../packages/triggers/evaluation_tests.blood).

| Production refinement | States | Edges | Depth | Domain and negative control |
| --- | ---: | ---: | ---: | --- |
| [FIFO allocation](../packages/coordination/refinement_tests.blood) | 71 | 304 | 8 | Three ordered tickets, capacities one and two, three distinct deadlines, release, cancellation, revocation and reconstruction. A mutant accepts a stale or waiting writer. |
| [Child ownership](../packages/coordination/child_refinement_tests.blood) | 14 | 30 | 6 | One attached child, authorization, launch, refusal, cancellation, terminal observation and reconstructed prefixes. Mutants drop an unresolved child, admit before launch, ignore cancellation, lose a known parent or block an independent run after refusal. |
| [Child join size](../packages/bridge/join_refinement_tests.blood) | 1 | 12 | 1 | Three encoded sizes around the limit crossed with the requested child, wrong run, wrong program and unfinished child. Mutants reject an exact fit, ignore encoding overhead or redirect the handle. |
| [Schedule boundaries](../packages/triggers/schedule_refinement_tests.blood) | 1 | 324 | 1 | Two nine-millisecond windows at the ends of the unsigned clock, three intervals, three cursor positions, nine observation times and both missed-tick policies. Independent enumeration checks the due instant and omitted count. A mutant discards the omitted count. |
| [Overlap selection](../packages/triggers/overlap_tests.blood) | 1 | 8 | 1 | Every policy crossed with both occupancy values. A mutant launches an immediate replacement. |

The [journal check](../packages/coordination/scheduler_refinement_tests.blood) crosses three ways to handle a missed tick with all four overlap policies. Each of the 12 models covers three deliveries, up to one launch and one completion. They range from 13 to 20 states and 101 to 151 edges. Five negative controls test stale writers, changed run IDs, duplicate starts, lost cursors and early promotion.

The [join boundary exercise](../integration/remotecoordination/join_size.blood) reopens embedded and remote parents against a memory journal. It checks nested, escaped results one byte below the limit, exactly at it and one byte above it. Each case verifies the settled parent and the original child view.

Each check requires an exhausted graph, a proved implementation refinement and a violated mutant. The FIFO snapshot retains the surviving tickets and grants. Recovery reconstructs their production indexes and checks the owner, deadline and queue membership. The child check reconstructs typed decisions and compares the cursor against every expected outbox state. The [live scheduling exercise](../integration/coordination/scheduling.blood) checks replacement cleanup, lost expiry acknowledgements and promotions behind the cursor. The schedule check bounds clock values and intervals. The overlap check covers the selector alone. Arbitrary histories, unbounded contention, cross-stream failure interleavings, storage isolation and external resource fencing remain separate obligations.
