# Remote workflow worker

[Transport](transport.md) · [TLS and process restart](distributed-example.md) · [Host cache](dispatch-cache.md) · [SDK](sdk.md) · [Runnable worker](../integration/agent) · [Agent source](../packages/agent)

The worker takes one bounded queue snapshot, competes for a lease and submits deterministic decisions against the exact run revision. The server owns the clock used for mutations, the durable journal, operation admission and the queue. The worker executes a provider call only when an authenticated reply grants a fresh dispatch.

| What the workflow needs | Where to start |
| --- | --- |
| Take repeated turns, park and renew a lease | [Remote scheduling](remote-scheduling.md) |
| Start tasks, join results or race callbacks | [Parallel operations](remote-parallel.md) |
| Hold locks and launch owned children | [Coordination](remote-coordination.md) |
| Execute a finite program under a sealed admission | [Checked workflows](remote-admission.md) |
| Recover across a lost acknowledgment or a change of owner | [Handoff proof](remote-recovery.md) |

## Run the contract

```sh
blood test packages/agent packages/dispatch --engine vm --frozen
blood test packages/agent packages/dispatch --engine native --release --frozen
blood run agentcheck.main --release --frozen
```

The [host](../integration/agent/main.blood) launches ten runs in a shared memory journal and binds a private loopback listener. A scoped client task receives its own worker credential. The first run renews, rejects a stale release, changes owner epoch and reconstructs three entries one page at a time. The second deliberately drops a successful reply between the authenticated adapter and the worker. A read finds an outstanding operation. A provider lookup proves the first execution absent, a new attempt gives an inconclusive outcome and a final lookup confirms its result. The contract checks final outputs and counts provider invocations.

Seven more [runs of a typed workflow](../integration/agent/jobs.blood) exercise immediate replacement, a full provider budget, settlement after exhaustion, refusal, fenced absence, a lost wake reply and capped backoff. The [wake scenarios](../integration/agent/wakes.blood) release and reclaim a scheduled retry, then discard the session and resume from a leased read. The fixture advances its shared workflow clock deterministically while socket deadlines use the host's monotonic clock.

The [tenth run](../integration/agent/coordination.blood) holds an inventory lock, performs a provider call and updates the protected value. The host checks both the operation grant and the lock. The contract counts three fresh provider calls and two lookups across the runs.

## Bind the two endpoints

Use the [authenticated transport](transport.md) profile. Bind a distinct credential to `.Worker` and grant its numeric identity the exact program, workflow, version and operation policies on the server. The server recovers that identity from the authenticated channel. The task message contains no worker ID or caller-selected timestamp.

The host binds a journal and queue, an `api.Clock`, a gateway and `dispatch.Access`. The [registered policy](../packages/dispatch/registered.blood) trusts a general workflow implementation under its pin. It checks each operation's name, recovery mode, settlement flag and complete retry policy. An ordinary grant leaves `settle` false and `retry` empty. A grant for `ctx.settle` must set `settle` true. A grant for explicit backoff must match the workflow's attempt limit, initial delay, maximum delay and multiplier. The host checks these restrictions again on recovered operations and retries. Parallel tasks require explicit opt-in. Locks and children require exact coordination grants. Runs with manual retries enabled are excluded. [Finite programs](remote-admission.md) use a dedicated policy and worker that check the pinned program and each permitted decision. Use the same authorization on every host that serves a namespace.

The agent needs `transport.Workers`, `api.Clock`, `worker.Operations` and `agent.Halt`. The [client task](../integration/agent/main.blood) binds these to `loopback.Workers(endpoint, key)`, a shared test clock, a provider and `agent.Watch(stop)`. For a live wall clock bind `loopback.Clock`. For hosts with no cancellation signal use `agent.Running`. Keep the credential and stop source alive until their borrowers finish. Cross-host links need an authenticated encrypted route and synchronized clocks.

### Upgrade both ends of a worker connection

The worker request format is **2**. A send requires a `Confirm` at the exact acknowledged fence. The host checks any controlling parent and reservations at that boundary. A passive `Read` is sufficient for recovery and can never grant a send. Upgrading the host and agent together prevents a version-one worker from treating a successful lookup as confirmation. The host rejects a mismatched request version before claiming work. The outer [transport version](transport.md) and the durable workflow version are independent. Upgrade all readers of the [journal](storage.md#parent-binding) before enabling remote child workflows.

## Take one bounded turn

For repeated turns use the [remote scheduler](remote-scheduling.md) to continue past unresolved operations and stale claims. It owns a cursor and a bounded candidate page. Keep a separate owner slot for each active lease. A coordinated workflow can hold a lock or a place in a queue across turns. Renew its lease while it waits.

The following function is for a serial workflow without locks or children. It accepts a typed workflow from its caller. It returns an empty option immediately when the queue is empty. A caller scheduling another turn supplies its own notification or delay.

```blood
fn turn(
    config: plasmaflow.agent.Config,
    workflow: (mut plasmaflow.Context, u64) -> Result<u64, plasmaflow.Exit>,
) -> Option<plasmaflow.agent.Progress>
    needs { plasmaflow.transport.Workers, plasmaflow.api.Clock,
        plasmaflow.worker.Operations, plasmaflow.agent.Halt }
    fails { plasmaflow.api.Error } {
    let rows = plasmaflow.agent.poll(config, 1)?
    if rows.is_empty() { return .None }
    let session = plasmaflow.agent.claim(config, rows[0], 30000)?
    let result = plasmaflow.agent.drive<u64, u64>(mut session, 16, workflow) catch {
        error => { session.close(); fail error }
    }
    session.release()?
    .Some(result)
}
```

The [full workflow](../integration/agent/provider.blood) and [recovery path](../integration/agent/scenarios.blood) show when to keep the session for reconciliation. The short example above releases pending work to the scheduler. A scheduler must route unresolved operations to explicit reconciliation to make progress.

| Call | Contract |
| --- | --- |
| `poll(config, limit)` | Observe up to 256 ordered candidates for one program. Each candidate can lose the race to claim. |
| `poll_after(config, cursor, limit)` | Continue strictly after the last deadline and run ID. An empty cursor uses the original poll request. |
| `claim(config, candidate, ttl_ms)` | Compare the candidate fence, advance the epoch and check the returned immutable pin. The lease lifetime is 1 through 86,400,000 ms. |
| `read(config, handle)` | Recover the latest state of a run still leased to this worker. The reply never grants execution. |
| `session.state()` | Borrow the last accepted state. Its pending request and scheduled retry carry no dispatch authority. |
| `session.renew(ttl_ms)` | Extend a live lease from host time. The new expiry must strictly exceed its predecessor. |
| `drive(mut session, budget, workflow)` | Spend at most `budget` activations and at most `budget` provider executions. Return immediately on an unresolved wait. |
| `reconcile(mut session, budget)` | With positive budget, perform one explicit provider lookup and at most `budget` freshly authorized executions. The returned count excludes the lookup. |
| `drive_concurrent(mut session, budget, width)` | Dispatch independent provider calls in a bounded scope. One session owner submits their observations. |
| `reconcile_task(mut session, id)` | Look up one claimed task and report its evidence. A task receives one attempt. |
| `session.release()` | Consume a session and relinquish its lease against the last fence. A terminal receipt already relinquished ownership. |
| `session.close()` | Consume the local session without sending a message. The host retains any outstanding lease until release or expiry. |

The default history limits are 100,000 entries and 64 MiB of canonical entry data. `Config.page_size` defaults to 64 and can be any integer from 1 through 64. Every page must carry the exact expected fence and offset. A short page advances the offset by the received count. Empty intermediate pages, oversized pages, decreasing step counts and changed fences stop activation. Within a session, successive acknowledgments preserve the immutable prefix and only the missing suffix crosses the connection. A new session starts with an empty cache.

## Decide what to do next

| Stop reason | Meaning |
| --- | --- |
| `.Yielded` | Ready work remains after the budget. The owner may take another bounded turn. |
| `.Blocked` | A timer, pause, deferred operation or other external dependency prevents progress. Wait for a notification or due time. |
| `.NeedsEvidence` | Use `reconcile` for an outstanding serial operation or `reconcile_task` for a claimed task. |
| `.NeedsHandoff` | The current grant excludes queued work or part of the replay history. Preserve outstanding evidence and hand off to a permitted worker. A lock may require a decision from its current owner. |
| `.Terminal` | The run has completed, failed or been cancelled. Read the status, output and optional typed failure from the receipt. |
| `.Halted` | The host requested stop. No new work starts. A stop inside an RPC sequence can instead return `.Unavailable`. |

A provider receives the exact operation, attempt and execution identity. Fresh calls additionally carry the acknowledged dispatch fence. The agent checks that grant against the prior action and the new pending obligation, reads the exact acknowledged state again, checks local expiry and consumes a linear permit through `worker.dispatch`. A changed revision stops the call. A lease can still be lost after the final check. Providers must enforce their own idempotency, fencing and reconciliation guarantees across that boundary.

Each new revision must add one nonempty journal frame. A worker reply cannot change the pause flag or start a manual retry branch. If the reply violates these rules, the worker discards the session before calling a provider.

An immediate return must contain the submitted value. A new approval can finish on the same revision only if its deadline has passed. A scheduled signal can wake a wait before its timeout.

When a result must wait for another task or the coordinator, the submitting worker keeps it until publication. Cancellation can still replace a pending success. This check ends when the session closes. A replacement worker relies on the host’s journal.

A lost reply can represent a committed mutation. The agent invalidates the session before sending each mutation and restores it only after validation. On uncertainty, close it and use a new leased read or wait for a later claim. A stale release or expired lease cannot be renewed through the invalid session. The agent never replays an uncertain action.

## Read the next history page

The worker keeps one unread step until the next snapshot. It compares the step and any confirmed value or failure with the journal entry. A clock sample must fall between the host timestamps for that decision.

A worker that recovered a pending call can check the operation and its result. The original step name and scope are available only from history. If a page contradicts the evidence, discard the session and reopen the run.

## Report an operation outcome

Use `.Confirmed` for durable evidence, `.FencedAbsent` only when the old execution cannot later take effect and `.Inconclusive` when evidence is unavailable. A missing lookup alone gives no authority. Use `.Failed(cause)` for a definitive negative outcome. Providers can report `.Final`, `.Refused` or `.Retryable`, with a reason and an optional canonical JSON partial result. The host reserves `.Exhausted` and `.Child` for its own conclusions.

For a serial operation, the first execution counts toward both attempt ceilings. The smaller attempt ceiling applies. A retryable failure or fenced absence can authorize another attempt while room remains. Without an explicit delay policy, that replacement can be immediate. If the current turn has already spent its provider budget, the agent leaves the previous obligation pending for an explicit lookup. It still reports evidence that schedules a delay or exhausts the ceiling.

The worker checks the execution identity and the number of records added. During cancellation, a confirmation still adds one record. A fenced absence adds none.

For an explicit backoff, the deadline must match the configured delay from a possible decision time between the two host timestamps. A late reply can arrive after that deadline.

A delayed retry appears as `.Sleeping` with a deadline, an empty `pending` and a `retry` descriptor for the closed attempt. A later wake can grant only the next attempt of that exact operation at the acknowledged revision. A timer without the descriptor cannot grant an operation. After a lost wake reply, recover by reading the leased run. If it is executing, use `reconcile` to obtain evidence instead of sending again.

On exhaustion, a typed retryable failure retains its reason and partial result. A workflow using `ctx.settle` can handle the recorded failure. An unhandled failure must match the history ordinal, scoped step address and cause before the host accepts a terminal failure proposal. An ordinary unsettled call that exhausts through fenced absence fails immediately without appending a workflow reply.

## Observe time and shutdown

The worker checks a new timer against the host timestamps before and after the decision. An absolute timer must keep the requested date. A relative timer must have a possible start between those two samples. A timer may already be due when the reply arrives. If the second sample is earlier than the first, the worker returns `.Stale` and requires a fresh read.

The local clock tells the agent when to ask for a wake or resume. The host clock in the reply must also have reached the last committed deadline. A paused run or a subscription without a deadline cannot wake on time alone. An invalid reply closes the session. Read the leased run again before continuing.

The agent uses the greatest observed local and server time for expiry checks. Expiry is exclusive. No local clock rollback can revive an expired session. Renew before the next bounded turn if necessary. The default driver calls providers synchronously. The concurrent driver joins outstanding callbacks on exit. Both paths require the application to bound callback duration. A stop request cannot preempt arbitrary callback code or a blocking application service.

## Verification scope

The [authority refinement](../packages/agent/refinement_tests.blood) explores one state and 247 edges at depth one. It crosses thirteen intents with nineteen delivery and state classes. The implementation path includes typed RPC decoding, successor validation, lease checks, revalidation and the provider dispatch boundary. Mutations that restore a missing grant, issue an operation on an ordinary timer or ignore changed retry policy must violate the specification.

The [reporting refinement](../packages/agent/budget_refinement_tests.blood) checks 70 edges across five attempt configurations, seven evidence classes and both possible budget states. It compares reporting, holding or rejecting evidence against a transport that deliberately loses the response. A mutation that ignores the provider budget must fail. The [failure regressions](../packages/agent/failure_tests.blood) check history entries, terminal receipts, scheduled metadata and the ordinary wire format.

The [lease lifecycle refinement](../packages/agent/session_refinement_tests.blood) exhausts 13 states and 104 edges. Its eight actions cover a clock rollback, both sides of the original expiry, extended expiry, stop, changed ownership, renewal and a lost renewal. It compares the exact error, high-water time, lease extension and ability to continue after each transition. A mutation that retains a session after a lost renewal must violate the model. The [lifecycle](../packages/agent/lifecycle_tests.blood) and [paging](../packages/agent/history_tests.blood) regressions separately exercise budget exhaustion, cancellation and bounded reconstruction.

These finite checks cover the enumerated inputs. The live test exercises socket and task lifetimes separately. Arbitrary host scheduling, storage durability, the provider contract and unbounded histories remain outside this proof.
