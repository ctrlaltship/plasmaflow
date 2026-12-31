# Rehearsal, reports and operation extensions

[Workflow SDK](sdk.md) · [Protocol](protocol.md) · [Verification ledger](proofs/index.md)

Use a [scenario](../packages/scenarios/scenario.blood) to run the real workflow against a fixed input, virtual clock and scripted responses. Inspect the resulting transcript, replay its decisions with a fresh engine, then build a separate report index. The three packages on this page declare no ambient host capabilities.

## Rehearse a typed workflow

This example selects one operation by name, address, occurrence and attempt. The workflow receives a decoded number. The operation stub checks the exact encoded input and recovery policy.

```blood
priv fn lookup(mut ctx: plasmaflow.Context, input: u64) -> Result<u64, plasmaflow.Exit> {
    let request = plasmaflow.operation<u64, u64>("read", .Repeatable, input)
    try ctx.step("value", move request)
}

test "a captured reply can be replayed without the provider" {
    let scenario = plasmaflow.scenarios.Scenario {
        start: .{ handle: .{ run: 16, program: 8 }, workflow: "lookup", version: "v1", input: "7" },
        start_ms: 100,
        stubs: [ .{
            target: .{ address: .{ name: "value" }, operation: "read" },
            input: "7", recovery: .Repeatable,
            response: .{ at_ms: .Some(110), outcome: .Confirmed("8") },
        } ],
    }
    let script = plasmaflow.scenarios.Script.new(scenario)?
    let trace = script.rehearse_result<u64, u64>(lookup)?
    assert trace.summary().output == .Some("8")
    assert trace.summary().elapsed_ms == 10
    trace.replay_result<u64, u64>(lookup)?
}
```

Use `rehearse<I>` and `replay<I>` for unit workflows. The [executable scenarios](../packages/scenarios/rehearsal_tests.blood) also test nested reports, repeated step names, timers, evidence, retries, cancellation and malformed results.

| Script field | Meaning |
| :--- | :--- |
| `start` | Immutable run, program, workflow, version, canonical input and run limits. The caller binds the matching workflow function. |
| `namespace_id`, `lineage` | Together with the start handle, these bind every projection and receipt read to the exact run owner. |
| `target.address` | Exact step name, scope, zero-based same-name occurrence and optional item key. The root scope is empty. A nested scope can be built with `plasmaflow.definition.segment(parent, "c", name, occurrence)`. |
| `target.operation`, `target.attempt` | Exact operation name and one-based attempt. A retry selects a new stub. |
| `settle`, `retry` | Match the workflow's exact handling mode and retry schedule. Every attempt of the same call uses the same policy. |
| `response`, `evidence` | One transmission and zero or more follow-up observations. Evidence may follow only an inconclusive observation. Evidence consumes no new dispatch. |
| `tasks` | One conclusive reply for each issued start or batch item. Supply its exact operation and step address, including `item` for a batch. |
| `offers` | An optional wait ID, delivery ID and candidate result at the address of a race. |
| `exchanges` | Typed coordination requests and acknowledgements, including child outcomes and lock grants. |
| `signals` | One scripted delivery per wait address. An early delivery becomes available when the workflow reaches the wait. An absent delivery leaves the run waiting. |
| `inbox` | Timed, ordered `plasmaflow.inbox.Command` values. A command with `after_activations: 1` may run at the starting instant, after the first proposal. This supports keyed delivery, approvals, participant questions, answers, posts, session endings and news. |
| `cancel_ms` | A cancellation at the same instant as a timer, signal or operation response goes first. A live operation still needs conclusive evidence. |
| `activation_limit`, `transition_limit` | Bound workflow executions and recorded engine events separately. The input and encoded event bodies also consume the run byte limit. |

All instants use Unix milliseconds. Time advances monotonically. An omitted reply time means the current instant. A reply already available at dispatch arrives immediately. Script preparation checks canonical JSON, selector uniqueness, evidence order and budgets. Missing operation stubs and changed request bytes have distinct errors. The serial driver matches `stubs` with an empty item key. The task driver matches `tasks` with the key assigned by the batch. A direct `Script.select` lookup can also include an item key.

### Failure and delayed retries

Use `.Failed` with a definitive cause when the provider knows the operation failed. A partial reply contains canonical JSON. Only the owner can derive exhaustion or child failure. Use `.Inconclusive` when the result remains unknown.

A call through `ctx.step` propagates a recorded failure with the original ordinal, address, reason and partial reply. Read it through `trace.summary().failure`. For `ctx.settle`, set the matching stub's `settle` flag. The workflow receives the failure as data and can publish its own fallback report.

The [failure examples](../packages/scenarios/failure_tests.blood) use a retryable result at 110 ms and a 10 ms backoff. The next reply is already available at 115 ms. Its attempt cannot begin before 120 ms. A cancellation at 120 ms prevents that dispatch.

### Parallel work and virtual time

The [task driver](../packages/scenarios/tasks.blood) lets a ready workflow propose its next step before claiming queued work within the engine's width limit. A start followed immediately by a stop can retire without dispatch. It records each permission once, then schedules the reply on a priority queue. Concurrent responses can arrive while a serial call, timer or participant question is still pending. Equal-time tasks settle in script order. The workflow receives batch results in original item order with an ordinal for each observed completion.

The [batch and race examples](../packages/scenarios/tasks_tests.blood) cover an early failure that closes admission, cancellation with queued and active tasks, a stopped task with a partial result and a workflow that returns before its final task. At the same virtual instant, cancellation precedes another claim. Among timed inputs the order is cancellation, inbox commands, task completions, wait offers, then the active deadline or serial response. The inbox resolves its own deadline ties. A race drives as soon as its first eligible result arrives. A later offer for that race remains unused.

For [coordination scenarios](../packages/scenarios/coordination_tests.blood), each exchange checks the exact request and the allowed type of reply. A missing reply leaves the owner waiting. After all claimed tasks drain, the simulated owner acknowledges closure immediately. Scripted answers exercise the application contract. They do not execute a child program or acquire a real lock.

The [inbox scenarios](../packages/scenarios/inbox_tests.blood) exercise a delayed message that survives a timeout, an authorized reviewer, a participant answering before the workflow, and a report that survives artifact expiry. Keep the inbox in nondecreasing order by time and activation gate. The [timeline](../packages/scenarios/timeline.blood) applies each command through the engine and checks the next deadline again. `trace.delivery(scenario.owner(), id)` retrieves the receipt recorded when the command first arrived.

The [recorder](../packages/scenarios/recording.blood) consumes each fresh permission once. The transcript lends its committed events through `transitions()`. [Replay](../packages/scenarios/replay.blood) compares each proposed decision before restoring its transition. A divergence reports the first offending revision. Replaying all prefixes of a serial workflow may take quadratic time. A rehearsal uses the in-memory engine and the scripted clock. Both rehearsal and replay run the durable host's event validation for the selected profile. The rehearsal byte limit covers input and event bodies. The durable host separately meters journal envelopes, administrative reserves and cleanup capacity. Transport, provider authentication and database isolation need separate integration tests.

## Reports and explanations

Call `ctx.report("state", "preparing")?` and `ctx.report("state", "ready")?` in the same scope to replace the visible report. A report in another scope has its own head. `ctx.report_scope` restores the parent after an exit. `ctx.explain` records a scoped explanation. `ctx.artifact` records a host-supplied capture result.

```blood
let index = trace.project(.{ run: 16 }, .{})?
if index.latest("", "state") is .Some(current) {
    if current.previous is .Some(previous) {
        assert index.at(previous).is_some()
    }
}
```

The [projection](../packages/reports/projection.blood) keeps every publication, its source address and any links to earlier revisions and artifact locators. A history projection uses the one-based workflow step ordinal as the publication revision. A direct event reader may supply increasing sparse source revisions. Reapplying an identical event is idempotent. A changed revision, reused step address, foreign source or exhausted budget leaves the index unchanged.

`page(start, count)` borrows up to 256 events by zero-based position. Entry count bounds fixed fields. Metadata accounting charges the retained UTF-8 bytes of addresses, IDs, scopes and text. Artifact bodies have a separate allowance. Reader failures leave the transcript and run unchanged. Publishing a new fact inside a workflow still consumes a recorded step, so its request must match on replay.

## Artifact ownership and retention

The [archive](../packages/reports/archive.blood) owns bytes for one namespace, run and lineage. A trusted host selects the owner and policy, grants access to the caller, and binds exactly one immutable occurrence table to that owner. The reference identifies the owner, address, ordinal and byte count. The host must preserve that binding across restarts.

```blood
let owner = plasmaflow.reports.Owner { run: 16 }
let archive = plasmaflow.reports.Archive.new(owner, .{
    allow_bytes: true, file_bytes: 4096, total_bytes: 65536, page_bytes: 1024, retention_ms: 500,
})
defer archive.close()
let capture = archive.capture_bytes("review-output", [0, 255, 7])?
if capture is .Saved(reference) {
    let page = archive.read(owner, reference, 0, 1024)?
    assert page.len() == 3
}
archive.seal(.{ outcome: .Failed, at_ms: 1000 })?
assert archive.prune(1499) == 0
assert archive.prune(1500) == 3
```

- Byte capture is disabled by default. An authorized first capture checks the file and total allowances before copying. A changed successful body at the same address conflicts.
- Path capture requires an exact workspace, pinned revision and canonical directory. `capture_from_path` checks the path before invoking the supplied reader and checks its byte count afterward. The reader must enforce the same directory when resolving links and must honor the supplied allocation bound.
- `Capture.Unavailable` records denial, missing data, oversized data, read failure or cancellation. A failed occurrence stays unavailable on retry. It cannot be upgraded by rereading a provider.
- Reads check the authenticated owner separately from the entire stored locator. A bounded page may be shorter at the end of a file. An offset at the end returns an empty page. Zero lengths, oversized pages and offsets beyond the file fail.
- Seal completed, failed, cancelled and abandoned lineages. The host calls `prune` with its trusted clock. Pruning evicts bodies after the retention interval while preserving audit metadata, including failed captures. Closing the linear in-memory owner releases all storage. A durable deployment needs its own archive persistence and cleanup schedule.

[Artifact tests](../packages/reports/archive_tests.blood) exercise binary payloads, pinned paths, repeated capture, read denial, expiry and times near the integer limit.

## Typed extension ports

Declare operations with serializable request and result types. Bind these traits at the operation host. A workflow never receives a provider object or a job grant.

| Port | Host behavior and examples |
| :--- | :--- |
| [Jobs](../packages/extensions/jobs.blood) | `Grant.new` pins the job key, revision, environment, program, arguments, timeout, success code and attempt policy. `evaluate` checks the grant and live authority before dispatch. Only an explicit intermittent reply permits another attempt. The [fixture](../packages/extensions/jobs_tests.blood) retains evidence on failure and cancellation. |
| [Versions](../packages/extensions/versions.blood) | `MemoryVersions` stores ordered immutable file manifests over artifact references. [Scratch checkouts](../packages/extensions/scratch.blood) support copy, take, snapshot and atomic restore. Close the scratch owner on all exits. [Compare and three-way merge](../packages/extensions/merge.blood) preserve independent edits and identify conflicting paths. A branch, tag or local reference update must match both revision and generation. [Version tests](../packages/extensions/versions_tests.blood) include returning a reference to a prior revision. |
| [WorkItems](../packages/extensions/items.blood) | `MemoryBoard` deduplicates drafts by stable key and exact content. Inspect `page.pending()`, then conditionally claim its ticket. Release on cancellation or close after completion. A different actor cannot discharge the claim. [Board tests](../packages/extensions/items_tests.blood) cover stale tickets, conflicting drafts and cursor ownership. |

Work-item pages bound the number of scanned entries, including closed rows. An empty page can have a continuation. A board change invalidates every earlier page cursor. The host authenticates the actor and supplies the authorized board or workspace. Snapshot references retain identity only. A host reading their contents must enforce the archive policy separately. A job provider owns timeout enforcement, cooperative interruption and deduplication by job key and attempt ordinal.

## Evidence and reproduction

All formal checks use `verify.Model`, require an exhausted graph and check actual implementation outputs with `try_refine_out`. Each has a negative control that must produce a violation. These domains bound the claims.

| Model | Domain | States | Edges | Depth |
| :--- | :--- | ---: | ---: | ---: |
| [Report replacement](../packages/reports/projection_proof_tests.blood) | Two scopes and explanations, two entries, duplicate, conflict, foreign locator and capacity refusal | 13 | 76 | 3 |
| [Artifact reads](../packages/reports/artifact_proof_tests.blood) | Four terminal dispositions, path, pin, availability, retention, caller, locator equality and preserved evidence | 1 | 256 | 1 |
| [Projection independence](../packages/scenarios/replay_proof_tests.blood) | One operation between two reports, confirmation, cancellation, reader identity and budget | 1 | 16 | 1 |
| [Batch scheduling](../packages/scenarios/tasks_proof_tests.blood) | Two orders, simultaneous or staggered completions, first failure and cancellation of three items at width two | 1 | 16 | 1 |
| [Job dispatch](../packages/extensions/jobs_proof_tests.blood) | Grant, active authority, intermittent response and retry budget | 1 | 16 | 1 |
| [Reference publication](../packages/extensions/versions_proof_tests.blood) | Three reference kinds, owner, existence and generation after a return to the original revision | 1 | 24 | 1 |
| [Workspace merge](../packages/extensions/merge_proof_tests.blood) | One path, three sides, absent file or either of two references, immutable sources and no snapshot on conflict | 1 | 27 | 1 |
| [Work ownership](../packages/extensions/items_proof_tests.blood) | One draft and one claim through release or close, including stale, wrong-actor and cross-board requests | 4 | 23 | 3 |

Depth is reported by the checker. A one-state domain checks complete input classes as self-loops. These finite checks leave unbounded histories, arbitrary file contents, adapter behavior and concurrent storage outside their proof scope.

```sh
export BLOOD_NO_VERDICT_CACHE=1
blood test packages/reports packages/scenarios packages/extensions --engine vm --frozen
blood test packages/reports packages/scenarios packages/extensions --engine native --frozen
blood test packages/reports packages/scenarios packages/extensions --engine native --release --frozen
blood bench packages/reports packages/scenarios packages/extensions --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

The benchmarks prepare inputs before timing. They measure two report revisions in a 1,000-entry history, 64 borrowed 4 KiB pages, 64 indexed lookups among 1,024 scripts, full prefix replay over 64 timer steps, rehearsal of 64 tasks at width eight, comparison of 256 files and 64 claim/release cycles. Allocation tests protect the prepared reads, lookups, comparisons and work-item transitions.
