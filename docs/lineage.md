# Retry a failed execution

[Operator API](../packages/lineage/retry.blood) · [Engine transition](../packages/engine/lineage.blood) · [Reopen contract](../integration/lineage) · [Proof](../verification/lineage_tests.blood)

A workflow has one active history. The journal keeps every version of it. An operator can retry the **exact operation that ended the run**, preserving all earlier successful steps. The operator supplies a reason to reopen the case and the host decides whether a new attempt is safe.

Suppose a workflow reserves inventory and then posts an invoice. Posting fails after the provider permanently rules out the original write. The operator can authorize another invoice attempt. The reservation stays at the same history ordinal with its original receipt.

## Opt in at launch

Set `limits.manual_retries: .Some(1)` on a general start to permit one operator intervention across the run. The default is disabled. Choose a positive limit no greater than 10,000. The retry budget for automatic execution remains bounded by the run and operation. An authorized manual retry consumes a separate slot even if an automatic attempt was available. A new execution increments the existing attempt number. It never resets an automatic budget.

This profile is for independent embedded runs. Checked submissions, remote leases and coordinator-owned starts exclude this option. A run that coordinated with another run, still owns a task or closed a group by cancelling work cannot branch. These restrictions prevent a new attempt from invalidating an outcome another owner already used.

## Authorize a branch

The host supplies `plasmaflow.lineage.Authority` and a trusted clock. Its authorization method must authenticate the operator, check access to the selected run and case, and establish that no prior sender can still succeed. It returns a stable actor ID or refuses. Keep external documents and sensitive details outside the journal. Both the actor and evidence reference are bounded audit labels.

```blood
pub fn retry_failed(session: plasmaflow.durable.Session, reference: str)
    -> plasmaflow.api.Ack
    needs { plasmaflow.lineage.Authority, plasmaflow.store.Journal, plasmaflow.api.Clock }
    fails { plasmaflow.api.Error } {
    let .Some(target) = session.retry_target() else { fail .Invalid }
    plasmaflow.lineage.retry(.{ target, reference: reference.clone() })?
}
```

Keep the original request until the acknowledgment is known. Each repeat asks the host to authorize again. Identical authorized content returns the same committed fence, including after a later wake. A changed actor or reference for that decision conflicts. An old fence selecting a different execution is stale.

An ambiguous provider call stays pending. Use reconciliation or a [provider-backed resolution](resolution.md) first. A successful step, handled failure, cancelled run or replay refusal has no retry target. A recorded receipt precludes a negative decision for the same operation.

## What changes on commit

1. The engine checks the selected run, program, revision, epoch, lineage, execution, attempt, step ordinal and scoped address. Only the matching terminal cause is eligible.
2. One append records the branch, increments the epoch and registers a wake. It grants no provider permission. The old terminal record remains in the journal. If the last replay entry is the unhandled failure, only that entry leaves the active view. Immediate exhaustion on fenced absence has no failure entry to remove.
3. At the wake, a fresh commit authorizes the same operation under a new execution ID and attempt. The run ID, operation key, retained request bytes, completed prefix and input are unchanged. Cancellation before this commit withdraws the wake.
4. A crash after the grant requires reconciliation under that new identity. Reconstructing the branch never creates a grant.

The active lineage is `session.lineage()`. The original value is the run ID. Later values occupy the upper half of the unsigned 64-bit range and are scoped by run. `session.previous()` exposes the last link. `View.lineage` is absent for the original lineage. Read it as an exact integer. The earlier journal and [audit checkpoints](audit.md) retain the original evidence.

## What is checked

The [refinement model](../verification/lineage_tests.blood) starts with a successful operation and explores a second occurrence, failure, replay refusal, cancellation, retry and recovery. Separate tests check all 1,024 equality patterns in a retry target. The [live contract](../integration/lineage) covers a successful retry, cancellation before wake, repeated exhaustion and a crash after a new send. It verifies the original request and tests the response to a changed request. The host remains responsible for authorization and for the truth of provider evidence.
