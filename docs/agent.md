# Remote workflow worker

[Transport](transport.md) · [Incremental host](dispatch-cache.md) · [SDK](sdk.md) · [Runnable worker](../integration/agent) · [Agent source](../packages/agent)

The worker takes one bounded queue snapshot, competes for a lease and submits deterministic decisions against the exact run revision. The server owns the clock used for mutations, the durable journal, operation admission and the queue. The worker executes a provider call only when an authenticated reply grants a fresh dispatch.

## Run the contract

```sh
blood test packages/agent --engine vm --frozen
blood test packages/agent --engine native --release --frozen
blood run agentcheck.main --release --frozen
```

The [host](../integration/agent/main.blood) launches two runs in a shared memory journal and binds a private loopback listener. A scoped client task receives its own worker credential. The first run renews, rejects a stale release, changes owner epoch and reconstructs three entries one page at a time. The second deliberately drops a successful reply between the authenticated adapter and the worker. A read finds an outstanding operation. A provider lookup proves the first execution absent, a new attempt gives an inconclusive outcome and a final lookup confirms its result. The contract checks both final outputs and counts provider invocations.

## Bind the two endpoints

Use the [authenticated transport](transport.md) profile. Bind a distinct credential to `.Worker` and grant its numeric identity the exact program, workflow, version and operation policies on the server. The server recovers that identity from the authenticated channel. The task message contains no worker ID or caller-selected timestamp.

The host binds a journal and queue, an `api.Clock`, a gateway and `dispatch.Access`. The [registered policy](../packages/dispatch/registered.blood) trusts a general workflow implementation under its pin. It checks allowed operation names and recovery modes. This policy excludes finite programs and the parallel and coordination instructions. Applications requiring stricter admission should supply an access policy that validates their decisions and evidence. Use the same authorization on every host that serves a namespace.

The agent needs `transport.Workers`, `api.Clock`, `worker.Operations` and `agent.Halt`. The [client task](../integration/agent/main.blood) binds these to `loopback.Workers(endpoint, key)`, `loopback.Clock`, a provider and `agent.Watch(stop)`. For hosts with no cancellation signal use `agent.Running`. Keep the credential and stop source alive until their borrowers finish. Cross-host links need an authenticated encrypted route and synchronized clocks.

## Take one bounded turn

The following function accepts a typed workflow from its caller. It returns an empty option immediately when the queue is empty. A caller scheduling another turn supplies its own notification or delay.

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
| `claim(config, candidate, ttl_ms)` | Compare the candidate fence, advance the epoch and check the returned immutable pin. The lease lifetime is 1 through 86,400,000 ms. |
| `read(config, handle)` | Recover the latest state of a run still leased to this worker. The reply never grants execution. |
| `session.state()` | Borrow the last accepted state. Its pending request contains no dispatch authority. |
| `session.renew(ttl_ms)` | Extend a live lease from host time. The new expiry must strictly exceed its predecessor. |
| `drive(mut session, budget, workflow)` | Spend at most `budget` activations and at most `budget` provider executions. Return immediately on an unresolved wait. |
| `reconcile(mut session, budget)` | With positive budget, perform one explicit provider lookup and at most `budget` freshly authorized executions. The returned count excludes the lookup. |
| `session.release()` | Consume a session and relinquish its lease against the last fence. A terminal receipt already relinquished ownership. |
| `session.close()` | Consume the local session without sending a message. The host retains any outstanding lease until release or expiry. |

The default history limits are 100,000 entries and 64 MiB of canonical entry data. `Config.page_size` defaults to 64 and can be any integer from 1 through 64. Every page must carry the exact expected fence and offset. A short page advances the offset by the received count. Empty intermediate pages, oversized pages, decreasing step counts and changed fences stop activation. Within a session, successive acknowledgments preserve the immutable prefix and only the missing suffix crosses the connection. A new session starts with an empty cache.

## Decide what to do next

| Stop reason | Meaning |
| --- | --- |
| `.Yielded` | Ready work remains after the budget. The owner may take another bounded turn. |
| `.Blocked` | A timer, pause, deferred operation or other external dependency prevents progress. Wait for a notification or due time. |
| `.NeedsEvidence` | A serial operation is outstanding. Use `reconcile` to look up evidence. |
| `.Terminal` | The run has completed, failed or been cancelled. Read the status and output from the receipt. |
| `.Halted` | The host requested stop. No new work starts. A stop inside an RPC sequence can instead return `.Unavailable`. |

A provider receives the exact operation, attempt and execution identity. Fresh calls additionally carry the acknowledged dispatch fence. The agent checks that grant against the prior action and the new pending obligation, reads the exact acknowledged state again, checks local expiry and consumes a linear permit through `worker.dispatch`. A changed revision stops the call. A lease can still be lost after the final check. Providers must enforce their own idempotency, fencing and reconciliation guarantees across that boundary.

A lost reply can represent a committed mutation. The agent invalidates the session before sending each mutation and restores it only after validation. On uncertainty, close it and use a new leased read or wait for a later claim. A stale release or expired lease cannot be renewed through the invalid session. The agent never replays an uncertain action.

Use `.Confirmed` for durable evidence, `.FencedAbsent` only when the old execution cannot later take effect and `.Inconclusive` when evidence is unavailable. A missing lookup alone gives no authority. Confirmed evidence can complete a pending call. Fenced absence can authorize a different execution under the attempt limit. When the final allowed provider call reports absence and another attempt is possible, the agent leaves the existing obligation for lookup on a subsequent turn. This avoids spending an attempt that the current turn cannot send.

The agent uses the greatest observed local and server time for expiry checks. Expiry is exclusive. No local clock rollback can revive an expired session. Renew before the next bounded turn if necessary. Workflow and provider callbacks are synchronous and must bound their own duration. A stop request cannot preempt arbitrary callback code or a blocking application service.

## Verification scope

The [authority refinement](../packages/agent/refinement_tests.blood) explores one state and 112 edges at depth one. It crosses seven intents with sixteen delivery and state classes. The implementation path includes typed RPC decoding, successor validation, lease checks, revalidation and the provider dispatch boundary. A mutation that restores a missing grant must violate the specification.

The [lease lifecycle refinement](../packages/agent/session_refinement_tests.blood) exhausts 13 states and 104 edges. Its eight actions cover a clock rollback, both sides of the original expiry, extended expiry, stop, changed ownership, renewal and a lost renewal. It compares the exact error, high-water time, lease extension and ability to continue after each transition. A mutation that retains a session after a lost renewal must violate the model. The [lifecycle](../packages/agent/lifecycle_tests.blood) and [paging](../packages/agent/history_tests.blood) regressions separately exercise budget exhaustion, cancellation and bounded reconstruction.

These finite checks cover the enumerated inputs. The live test exercises socket and task lifetimes separately. Arbitrary host scheduling, storage durability, the provider contract and unbounded histories remain outside this proof.
