# Resolve an interrupted send

[Operator API](../packages/resolution/resolution.blood) · [Engine transition](../packages/engine/resolution.blood) · [Reopen contract](../integration/resolution) · [Proof](../packages/resolution/refinement_tests.blood)

A provider receives a payment request and the worker loses the reply. The run still owns that execution. If normal [reconciliation](protocol.md#interrupted-operations) cannot recover the outcome, an authorized operator can submit a reference to independent provider evidence. The decision settles exactly one pending serial operation or claimed parallel task on a general run. It grants no permission to send, claim, retry or cancel.

## Select the execution

The host reads the reviewed session fence and the identity from `session.pending()` or `session.task(id)`. The fence includes run, program, revision and lease epoch. The identity includes run, step, attempt and execution. Preserve both unchanged while reviewing the case.

```blood
pub fn select_pending(session: plasmaflow.durable.Session, reference: str)
    -> plasmaflow.resolution.Request fails { plasmaflow.resolution.Error } {
    let .Some(work) = session.pending() else { fail .Rejected(.Stale) }
    .{ expected: session.fence(), identity: work.identity, reference: reference.clone() }
}
```

Save the selected request, then call `plasmaflow.resolution.resolve(request)` with the host's authority, journal and clock. This preserves the original target if the response is lost. Keep the journal and the low-level durable API inside the trusted host. Client, workflow and remote worker code must have no access to the operator capability.

## Verify the provider evidence

Implement `plasmaflow.resolution.Authority.attest` at the host boundary. Authenticate each caller, check their authority for this run and case, and independently match the provider record to the exact operation, retained request and execution. Return a stable actor ID, the reviewed fence, identity and reference, and one of the following outcomes.

| Provider guarantee | Authority reply |
| :--- | :--- |
| Applied with an authoritative result | `.Some` with `.Confirmed` carrying the original schema and canonical JSON bytes |
| Permanently ruled out, including every delayed packet, queued action and prior sender | `.Some` with `.FencedFailure` carrying the final reason and optional canonical JSON partial result |
| Still uncertain, including a timeout, missing receipt or expired lease | `.None` leaves the execution outstanding and returns `.Inconclusive` |
| Caller lacks permission | Fail with `.Denied` |

The host verifies the truth of these guarantees. A database fence alone cannot prevent an earlier request from reaching another system. If the provider cannot establish either conclusive outcome, leave the case unresolved.

Keep actor and reference nonblank, trimmed and free of ASCII control bytes. Each is limited to 512 UTF-8 bytes. The schema and failure reason also have a 512-byte limit. Result and partial JSON each obey the [codec bounds](../packages/codec/json.blood), including the 262,144-byte payload limit. Keep secrets and external case documents out of the audit labels.

## Commit and recover

A fresh decision reads trusted Unix milliseconds from `plasmaflow.api.Clock`. An active lease blocks it until the exact expiry instant. Recording evidence leaves the lease and epoch unchanged. A replacement worker needs its own claim. Deferred invocations, queued tasks and finite checked runs are ineligible.

One conditional append records the attestation, time and result. Confirmation saves a receipt or requires the existing receipt to match schema and bytes exactly. A fenced failure conflicts with any saved receipt. A serial failure records a typed final cause for workflow replay. A task records a completion ordinal for its join. If a separate serial call is deferred, its deadline or news wake remains scheduled. Pause stays in effect and a pending cancellation continues draining. A separate [manual retry](lineage.md) requires its own admission policy and authorization.

| Reply | Operator action |
| :--- | :--- |
| Acknowledgment | Retain its committed fence. A duplicate names the original commit even after later work or closure. |
| `.Rejected(.UnknownCommit)` | Repeat the original request. Each attempt rechecks authority and compares the original attestation, including actor and reference. |
| `.Rejected(.Stale)` | Inspect the changed run or task. Review the current target independently before submitting any new decision. |
| `.Rejected(.Conflict)` or `.ReceiptConflict` | Investigate conflicting evidence. The prior decision or receipt remains intact. |
| `.ActiveLease` or `.Deferred` | Let the owner or registered wake proceed. Expiry alone supplies no provider evidence. |

A privileged auditor can call [`plasmaflow.durable.resolution_receipt(expected)`](../packages/durable/resolution.blood) with the original fence to read the committed fence, original timestamp and attestation. Restrict this read independently. The receipt may contain provider data.

## What is checked

The [model](../packages/resolution/model_tests.blood) explores 10 states and 62 transitions through depth 4. The refinement runs the real operator API, cancellation and receipt commands against encoded journal prefixes and reopens after each edge. Four negative controls invent evidence, replace a receipt, change attribution or lose confirmation during cancellation. The [storage contract](../integration/resolution) also checks append interruptions, competing commits, lease expiry, stale task decisions, reverse-order joins and recovery across reopen. A [separate wait proof](../packages/operations/wait_refinement_tests.blood) checks that the staged wake survives a publication by either the waiting execution or its sibling.

```sh
blood test packages/resolution --engine vm --frozen
blood test packages/resolution --engine native --release --frozen
blood run memorycheck.main --release --frozen
blood run sqlitecheck.main --release --frozen
```
