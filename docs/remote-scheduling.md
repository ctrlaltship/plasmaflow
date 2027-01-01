# Scheduling remote workers

[Remote worker](agent.md) · [Scheduler](../packages/agent/scheduler.blood) · [Turn lifecycle](../packages/agent/turn.blood) · [Evidence waits](../packages/agent/scheduler_evidence.blood) · [Retained owner](../packages/agent/scheduler_owner.blood) · [Runnable contract](../integration/remoteturns)

A worker that always polls the first row can keep reclaiming the same unresolved operation. `plasmaflow.agent.Scheduler` walks a bounded page in order and continues after the last candidate. Later runs get a turn even when the head still needs evidence. By default the cursor remembers which released runs need evidence so an unchanged queue cannot exhaust their administrative write allowance.

## Give the event loop one turn

Create one scheduler per pinned worker and program. Keep its queue cursor and a bounded pool of `plasmaflow.agent.Owner.new()` slots across event loop iterations. Bind the usual worker transport, clock, operations and stop source. A `TurnHandler` borrows the current session for one synchronous call. The [example handler](../integration/remoteturns/workflow.blood) binds a typed workflow to `agent.drive`.

```blood
priv layer Reports: plasmaflow.agent.TurnHandler
    needs { plasmaflow.transport.Workers, plasmaflow.api.Clock,
        plasmaflow.agent.Halt, plasmaflow.worker.Operations } {
    fn run(mut session: plasmaflow.agent.Session, budget: u64) -> plasmaflow.agent.Progress
        fails { plasmaflow.api.Error } {
        plasmaflow.agent.drive<Job, u64>(mut session, budget, { mut ctx, job =>
            try report(mut ctx, job)
        })?
    }
}
```

Call `scheduler.turn(mut slot)` with an idle slot. Each call fetches at most one queue page, attempts one claim and invokes at most one handler. A successful claim creates a linear session. Ordinary turns release the lease. A terminal receipt already relinquishes ownership. Check the slot after each turn. Coordinated work and overflow from a full evidence table can retain a live session.

A nonterminal [coordinated workflow](remote-coordination.md) keeps its session in the slot. Releasing it at a budget boundary would revoke the run's lock tickets. The wire state identifies coordination without exposing which tickets are live, so retention also covers child waits and closure. An occupied slot refuses a new queue claim with `.Conflict` and leaves the cursor unchanged.

This example services one slot that the event loop selected. The caller owns the scheduler and the slot.

```blood
priv fn service_slot(mut scheduler: plasmaflow.agent.Scheduler, mut slot: plasmaflow.agent.Owner)
    -> plasmaflow.agent.Turn
    needs { plasmaflow.transport.Workers, plasmaflow.api.Clock,
        plasmaflow.agent.Halt, plasmaflow.worker.Operations }
    fails { plasmaflow.agent.TurnError } {
    provide { Reports } {
        if slot.next() == .Idle { scheduler.turn(mut slot)? }
        else { slot.turn()? }
    }
}
```

Construct the cursor with `plasmaflow.agent.Scheduler.new(config(), policy)`. The optional policy has these defaults.

| Option | Default | Accepted values |
| --- | ---: | --- |
| `queue_page_size` | 16 | 1 through 256 queue candidates. `Config.page_size` separately bounds history pages. |
| `budget` | 8 | 1 through 256. `drive` independently limits activations and provider calls to this count. |
| `ttl_ms` | 30,000 | 2 through 86,400,000 milliseconds. Renewal needs at least one millisecond between acquisition and exclusive expiry. |
| `poll_ms` | 1,000 | Positive milliseconds within signed storage range, or `.None` to disable periodic work checks. |
| `evidence` | `.Park(256)` | Remember 1 through 256 released evidence waits per cursor. Use `.Poll` to allow a fresh claim on each pass. |

A custom handler can inspect `session.state()` and choose an explicit evidence policy. It must honor the budget and bound its own running time. Returning an excessive count fails with `.Limit`. Claiming `.Yielded` without an activation or a changed revision fails with `.Invalid`. These checks cannot preempt arbitrary application code.

## Decide when to call again

Read `turn.run` for an optional handle and progress. An unchanged evidence wait consumes the candidate without claiming it. A stale, missing, contested or denied claim consumes the candidate without invoking the handler. A denial during polling or after a successful claim remains a failure. An empty seek or a renewal alone also returns no activity.

The cursor and each owner have independent deadlines. `turn.next` belongs to the receiver of the call. After a successful queue claim, inspect both `scheduler.next()` and `slot.next()`. Rotate through due slots and give the cursor an idle slot when one is available. If every slot is occupied, wait for an owner wake or completion. Reserve capacity for child workflows or run a separate child worker when parents wait for children.

| Hint | Event loop action |
| --- | --- |
| `.Now` | Schedule a short turn for this cursor or owner as capacity permits. |
| `.At(ms)` | Arm a wake at this absolute worker clock time. Earlier turns issue no RPC. |
| `.Idle` | A queue cursor waits for notification. An owner slot is free for another claim. |
| `.Suspended` | Check for retained evidence, a handoff or a failure. Clock changes and notifications cannot resume either. |
| `.Stopped` | This cursor or owner has stopped accepting work. |

Use `scheduler.notify()` after an external launch or a grant change affecting unparked runs. A notification during a scan preserves the current page and cursor. A released run that yields also requests a fresh pass. Both finish the suffix before checking the skipped prefix. A run waiting only for evidence never requests an immediate new pass.

Only the host decides what is due on the queue. Queue pages expose no future timers or lease expirations. With `poll_ms: .None` the application must notify the cursor when unclaimed runs become due. With polling, the quiet delay begins after the empty seek. It saturates at the largest signed millisecond and switches to `.Idle` at that ceiling.

### Wait for provider evidence

A provider may have accepted a request even when its reply is missing. `.NeedsEvidence` tells the application to decide when and how to reconcile the operation. Neither evidence policy retries an earlier send or initiates a lookup. Choose an explicit handler that can call `agent.reconcile` or `agent.reconcile_task` when reliable information arrives.

Under `.Park(limit)` the scheduler records only the fence and optional deadline from a validated lease release. Later scans advance past an unchanged wait without a claim or a journal write. A general `scheduler.notify()` preserves these waits. A newer queue fence, including one produced by a peer or cancellation, makes the row eligible again. An authorized workflow deadline also ends the wait on the first scan at or after that instant. An eligible sibling, a ready group or workflow, or a coordination request or closure prevents parking.

A sibling can first become eligible on the release receipt. The scheduler finishes the current pass before checking that work, even with `poll_ms: .None`. A callback that leaves eligible work without making progress can request just one extra pass across the whole queue. A notification, timed wake, explicit resume or continuation after a verified activation and fence change permits another check. If the callback still declines the work, notify the cursor when it can proceed.

Call `scheduler.notify_evidence(handle)` when provider evidence arrives or a grant change makes a parked run eligible at the same fence. The method returns `true` if it removed that handle's entry. It wakes a running cursor and preserves its page position. An unrelated handle leaves the cursor alone. A suspended cursor still requires `resume()` after the failure has been handled.

If the table is full, an additional evidence wait stays in its own `.Suspended` slot. Other slots can continue to serve the queue. An evidence-only coordinated owner also suspends to preserve its epoch, unless it has an authorized future workflow deadline to service. Suspended slots never renew automatically. Take the live session for reconciliation or release it explicitly before expiry. Clearing a table entry does not act on a retained slot.

The table is local to one scheduler in one process. A restart, another worker or a second cursor can claim the same row. Entries for runs finished elsewhere may remain until a targeted notification removes them. Deliver external settlement notices to every relevant cursor. Budget explicitly for changes of ownership, lost replies and independent workers. With `.Poll` every pass may spend additional administrative bytes on claims and releases, including passes triggered by unrelated traffic.

### Service a retained owner

`slot.handle()` identifies the held session. Use `slot.notify()` for external changes to that run, including signals, cancellation, reconciliation, a newly available lock or a settled child. A yield requests another owner turn. A parked session wakes for its workflow deadline, optional poll or lease renewal, whichever comes first. The renewal remains scheduled with `poll_ms: .None`. A renewal alone preserves the existing workflow deadline without calling the handler.

A due owner reads the current state before continuing. A newer revision in the same epoch can carry control changes. An epoch change invalidates the slot even when the numeric worker ID is unchanged. The slot targets renewal halfway through the configured lease and cannot revive an expired session. If a slow claim or callback leaves only the last live millisecond, renewal is due immediately. Budget synchronous callbacks and network delays to finish before expiry. Renewing a worker lease leaves a lock's independent deadline unchanged.

### Resolve a handoff

A handler can report [`.NeedsHandoff`](../integration/remoteturns/denied.blood) when the current worker lacks permission for the next operation. Ordinary turns release the lease for another eligible worker. A coordinated owner instead reports `slot.next() == .Suspended` with `slot.handle()` still populated. The queue cursor remains independent.

A worker change cannot transfer a lock ticket. The slot now issues no further reads, renewals, callbacks or automatic releases, even after a notification or stop request. Act before the lease expires. Use `slot.take()` to continue under the same identity and epoch, or `slot.release()` only when giving up the epoch is safe. If a lock protects unfinished work and authority cannot be restored, arrange explicit cancellation or recovery with the host.

## Handle failures and stop

A failed turn reports `TurnError.cause` and, once a candidate was selected, `TurnError.handle`. A callback failure on a valid ordinary session triggers release. A failed release is reported to the owner. An invalid session, uncertain action or failed coordinated callback closes locally without a follow-up mutation. The lease may still be live on the host.

On an uncertain reply, inspect the reported run with `agent.read` under the same live lease. A recovered obligation carries no authority to send. Route `.NeedsEvidence` through an explicit reconciliation decision. The scheduler never submits a lookup or retries an uncertain action by itself. After handling a cursor failure, call `scheduler.resume()` to continue from the consumed position. A failed retained owner discards its session. Consume that slot with `close()` and create a fresh slot. Other owners and the cursor can keep running.

Each owner is linear. Choose the appropriate way to consume it.

| Method | Consequence |
| --- | --- |
| `slot.take()` | Move the optional live `agent.Session` to a new local owner with the same lease and lock tickets. The recipient owns cleanup. |
| `slot.release()` | Relinquish a live lease through the dispatcher. This changes the epoch and revokes reservations. |
| `slot.close()` | Discard local state without any message. The lease can remain active until expiry. No other owner receives it. |

Call `scheduler.stop()` to stop taking new claims. The cursor owns no sessions. Drain or explicitly hand off retained slots separately. With `agent.Watch`, an owner turn that observes shutdown releases a valid lease without starting new work. A stop during an RPC can still report a failure. Releasing or losing a lease inside a protected body requires explicit host recovery or cancellation. Durable workflow cancellation remains a separate control operation.

## Use the cursor without a scheduler

`agent.poll(config, limit)` and `agent.poll_after(config, .None, limit)` use `Poll` in [worker format 2](agent.md#upgrade-both-ends-of-a-worker-connection). Pass `.Some(last_row)` to `poll_after` to use `PollAfter`. Upgrade the dispatcher before using this additional method. The client never falls back to repeatedly polling the head.

The host authorizes the program and calls `store.Queue.after` with its own clock. Each page is a new observation. The exclusive key is the deadline followed by run ID, so a deleted cursor still works. The client rejects oversized, unordered or duplicate rows within a page and checks the first row against the cursor. A claim always compares the observed fence. The cursor is disposable after a crash. Under continued turns, a finite stable queue and successful transport, later candidates are reached despite an unresolved head. Continuous insertion, unavailable providers and workflow termination have no bound from this scan.

## Check and measure

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/agent packages/dispatch --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/agent packages/dispatch --engine native --release --frozen
blood run remoteturncheck.main --release --frozen
```

The [finite refinement](../packages/agent/scheduler_refinement_tests.blood) exhausts 27 states and 189 transitions. It compares real scheduler turns in `.Poll` mode against a three-row model with a two-row page, unresolved operations, stale and denied claims, reply loss, notifications, recovery and stop. Without further notifications or progress, each turn strictly decreases the remaining bound. The bound counts the unvisited suffix and empty seek, any already scheduled pass and at most one extra check. Mutations that forget the cursor, automatically resume a lost claim or keep revisiting an idle offer must fail. A [separate budget](../packages/agent/scheduler_tests.blood) checks zero heap allocations and zero buffer copies for notification and selection from a prepared page. This evidence covers the stated finite profile.

The [owner refinement](../packages/agent/owner_refinement_tests.blood) checks 40 cases from one parked-session state. It crosses four time or stop conditions with five reply classes and both notification choices. Delaying the heartbeat to expiry or waking an interrupted owner must violate the model. The same allocation budget applies to a prepared owner notification.

The [evidence refinement](../packages/agent/evidence_refinement_tests.blood) checks both states of a single released wait across 14 transitions. It compares claim attempts for older, identical and newer observations and distinguishes general, matching and unrelated notifications. Mutations that clear the table on every notice or ignore a new revision must fail. [Additional checks](../packages/agent/scheduler_evidence_tests.blood) cover timer expiry, coordinator cleanup, a grant restored on release and zero heap allocations or buffer copies when skipping a prepared page against a full table.

The [evidence checks](../integration/remoteturns/evidence.blood) run 32 additional passes over two pending operations with 1 KiB of administrative writes per run. They check both fences, targeted notification, an independent peer, cancellation and bounded overflow. [Parallel scenarios](../integration/remoteturns/siblings.blood) exercise an eligible sibling and explicit reconciliation inside a lock.

The [contention check](../integration/remoteturns/owners.blood) keeps two lock contenders in separate slots through four renewals while a third run completes. The [child check](../integration/remoteturns/child.blood) lets a child run while its parent remains parked under the same queue cursor. Other [owner scenarios](../integration/remoteturns/owner_lifecycle.blood) exercise handoff, external pause and cancellation, release, shutdown, expiry and recovery after a lost renewal.

The [integration checks](../integration/remoteturns) use the dispatcher and memory journal. They cover a peer replacing a cached fence, insertion before the cursor, a delayed wake, 257 queued runs, authorization and page bounds, handler rejection and cancellation after claim. The [recovery scenarios](../integration/remoteturns/recovery.blood) discard successful replies to a claim, proposal, provider observation and release, and check execution counts after recovery.

The [benchmark](../integration/remoteturns/benchmark.blood) compares queue pages of one and sixteen on a shared macOS arm64 host running Blood 0.0.28. It warms each variant, then alternates order over 21 pairs of 32 separate runs. Each sample includes queue RPCs, authorization, claims, activation, terminal commits and the final empty seek through the cached dispatcher. Each run returns the same value. The benchmark checks order and reopens every result. It excludes seeding, final inspection, sockets, authentication, database I/O and provider work.

The [queue measurements](results/remote-scheduling.json) use worker format 2, one owner slot and the default evidence policy. The workload contains no pending effects. The table shows median and nearest-rank p95 per-run averages over the 21 samples. These observations depend on host load.

| Queue page | Median (ns) | p95 (ns) | Median heap allocations | Median allocated bytes |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 14,093 | 14,167 | 37 | 13,728 |
| 16 | 13,127 | 13,173 | 32 | 12,545 |
