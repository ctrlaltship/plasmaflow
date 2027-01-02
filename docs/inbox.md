# Durable inbox

[Runnable rehearsal](../packages/inbox/example.blood) · [Types](../packages/inbox/protocol.blood) · [SDK](../packages/sdk/inbox.blood) · [Client](../packages/client/inbox.blood)

An inbox belongs to one run. Its pure Blood owner accepts one workflow wait at a time, plus incoming commands while a wait is open. It retains early signals, approved choices, participant conversations and per-key news positions. It reads no clock and invokes no service.

Run a delayed delivery through owner replacement and an approval with the following command.

```sh
blood run plasmaflow.inbox.example.review_draft --release --frozen
```

The example succeeds silently after checking the selected attachment and the reviewer's decision. The [SDK tests](../packages/sdk/inbox_tests.blood) demonstrate typed calls and replay refusals.

## Wait for a keyed value

```blood
pub fn await_upload(mut ctx: plasmaflow.Context) -> plasmaflow.Timed<u64> fails { plasmaflow.Exit } {
    ctx.wait_signal<u64>("upload", .{
        channel: "uploaded", key: .Some("draft-7"), deadline_ms: .Some(20000),
    })?
}
```

The caller constructs a request against the current run fence. The client encodes the value as JSON.

```blood
let request = plasmaflow.client.deliver(fence, .{
    id: "upload-18", channel: "uploaded", key: .Some("draft-7"), available_ms: 15000,
}, 18u64)
```

- A route is the exact pair of channel and optional key. An absent key has its own queue. An empty key is invalid.
- The wait returns `.Delivered(value)` or `.Timeout`. An empty string, collection or JSON null remains data when accepted by the selected decoder.
- All instants use Unix milliseconds. The owner clamps a backward timestamp to the last committed inbox time. Availability is the later of the arrival time and `available_ms`. The default of zero allows immediate delivery. Equal availability times follow commit order.
- Registration checks the queue atomically. A matching arrival can satisfy an open wait even when every retention slot is occupied. A future arrival can bring the next wake forward. The wake is the earlier of the wait deadline and the next matching availability.
- **Expiry wins at and after the deadline.** A due wake and a valid new command both check expiry before claiming a delivery. A delayed item still in the queue when its consumer expires remains available to a later consumer. A new late signal is queued if space permits. A full inbox refuses a command that needs another slot. A refusal changes nothing and the due wake remains runnable.
- Cancellation closes admission, removes wait registrations, releases queued items and ends all sessions. Previously committed evidence and receipts remain inspectable. An update prepared before cancellation fails its revision check.

A delivery ID identifies one exact signal, decision, question, answer, post or publication across the run. Reuse with different contents or a different event kind fails with `.IdConflict`. Exact command duplicates return the original disposition without another reply, position increment or inbox revision. Replaying a workflow answer or post can also recover its original result. A journal command key and the run fence are separate controls at the storage boundary.

## Approvals and participants

```blood
let review = ctx.approval<u64>("approve", .{
    id: "publish", choices: ["publish", "revise"], reviewers: ["Ada"],
    schema: .Number, detail: "Inspect release notes", evidence: ["draft-7"],
    report: .Some("release-notes"), deadline_ms: .Some(90000),
})?
```

The SDK returns `Timed<ApprovalResult<T>>`. A successful result carries the delivery and approval IDs, actor, chosen option, decoded output and evidence. The owner checks the offered choices, reviewer set and top-level JSON kind. A narrower application type is checked on SDK decoding. An expired decision receives `.Ended`. A subsequent authorized vote with a fresh ID receives `.AlreadyAnswered`. Neither can change a recorded decision. The original offer remains queryable after cancellation.

```blood
let handle = ctx.participant("open", .{
    id: "reviewer", kind: .Human, tools: ["reader"], inputs: "42",
    budget: 5, permissions: ["read"],
})?
let current = ctx.resume_participant("resume", handle)?
let pending = ctx.asks("questions", current)?
for question in pending {
    if question.schema == .Bool {
        let disposition = ctx.answer("reply", "reply-${question.id}", question, true)?
        if disposition == .Ended { break }
    }
}
let page = ctx.messages("thread", .{ handle: current, limit: 16 })?
ctx.end_participant("close", current)?
```

Each fresh participant has a separate session. Resume increments its generation, fences stale writers and makes pending questions available under the new handle. The profile, fixed inputs, tools, budget and permissions remain pinned. A question belongs to its session. Answering returns `.Delivered`, `.AlreadyAnswered` or `.Ended`. The first accepted answer remains available. Explicit posts have one-based, per-session ordinals across resumes. A page starts after the supplied ordinal and stops at the item or byte bound. Continue from the last returned ordinal. Ended sessions preserve past messages.

The trusted host authenticates the principal, authorizes run access, binds actor and author, and enforces the profile's actual tools, permissions and budget. A supplied identity string carries no authority by itself. The inbox performs no external participant execution. The client offers `deliver`, `decide`, `ask`, `answer`, `post`, `end_participant`, `publish` and the lower-level `inbox_request`.

## News

```blood
let observed = ctx.news_position("observed", "stock")?
let changed = ctx.wait_news("changed", .{
    key: "stock", after: observed, deadline_ms: .Some(30000),
})?
```

Each new publication advances the named key by one. Registration with an older position immediately returns the current position. An equal position parks the workflow. A future cursor is refused. When registration and publication race from the same revision, one candidate must be prepared again. The recheck then sees the winning change. A publication arriving at expiry still advances the position for the next observation.

## Commit and restore

1. Call `State.new(signals)` with the run's retained signal limit. Zero permits direct handoff only.
2. Call `prepare(at_ms, event)` against the current state. The candidate exposes an optional reply, next deadline, disposition and duplicate flag. A step without a reply parks the workflow. A command without a reply preserves its current activity.
3. Persist the event, timestamp, workflow reply and next wake in the same fenced transaction. Call `apply` only after a fresh commit. The owner checks its local revision and re-evaluates the decision. Discard a failed candidate. Use `commit` for an exclusively owned local transition.
4. Rebuild from accepted events or restore a standalone `snapshot()`. The version 1 format contains a canonical JSON header and one newline-terminated frame per accepted input. The checksum covers retention policy, count and body. Restore checks size, version, checksum, monotone timestamps and every state transition before returning an owner. Derived indexes never come from the snapshot. The checksum detects accidental corruption. Storage integrity and authentication remain host responsibilities.

The snapshot is a full input log. Replay costs grow with the number and size of accepted inputs. Delivery receipts use a hash index, and each route has a priority queue ordered by availability and append ordinal. A prepared candidate owns its new frame and observations without cloning the history.

| Bound | Value |
| --- | ---: |
| Input frames including cleanup | 65,536 |
| Retained frame bytes including line endings | 64 MiB |
| Reserved for a final wake and cancellation | 2 frames and 256 bytes |
| One frame or encoded reply | 1 MiB |
| Canonical JSON payload | 256 KiB |
| Identifier | 256 bytes |
| Offered choices, reviewers, evidence, tools or permissions per list | 64 |
| Pending questions per session | 32 |
| Messages per page | 64 |

A run's policy can impose tighter bounds. Refusals leave prior evidence intact.

## Verification

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/inbox packages/sdk packages/client verification/inbox_tests.blood --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/inbox packages/sdk packages/client verification/inbox_tests.blood --engine native --release --frozen
blood bench packages/inbox --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

| Exhaustive domain | States | Edges | Checker depth |
| --- | ---: | ---: | ---: |
| [Signal ownership and reconstruction](../packages/inbox/signal_proof_tests.blood) | 30 | 161 | 6 |
| [Control input partitions](../packages/inbox/control_proof_tests.blood) | 1 | 148 | 1 |
| [Engine, inbox and typed SDK replay](../verification/inbox_tests.blood) | 180 | 422 | 16 |

The first `verify.Model` tracks one delivery, one bounded wait and a second consumer after expiry. It explores immediate and delayed availability, early and due wakes, duplicates, conflicting reuse, cancellation and reconstruction. The implementation uses `prepare`, `apply` and a serialized restore before each edge. The checker compares the observed state and output with `try_refine_out`. Separate mutants claim an expired or repeated delivery.

The control proof exhausts 96 approval cases, 20 participant cases and 32 news cases. It constructs a real prefix for each input and compares the resulting command or step observation. Three mutants allow an unauthorized vote, accept an old session owner or miss a news wake.

The engine proof runs an SDK workflow with one absolute timer, an authorized approval, a keyed wait, an unbounded follow-up after timeout and one resumed participant. A signal can cross the timer or the review, arrive on either side of expiry or remain queued until its scheduled wake. The model also covers one worker handoff, cancellation, stale session messages and restart. For each accepted edge the checker rebuilds the typed log with `Run.restore`, compares the full result history and checks the next typed proposal whenever ready. It checks the scheduler wake and rejects creation of an execution permit. Four mutants drop a wake, move a late vote before its deadline, admit an old worker or accept a stale session. Concrete tests also replace an expired lease during a prepared wake and refuse a changed reviewer on replay.

All three graphs must be exhausted, all positive refinements must be proved and each of the nine mutants must violate refinement.

These finite checks assume serialized commits, trusted clock inputs and authenticated identities. Arbitrary queue widths, scheduler fairness, storage isolation, arbitrary workflow composition and the behavior of participant hosts lie outside the proofs. Additional tests exercise multi-item ordering, corruption, boundary arithmetic and typed replay.

## Release workloads

The [native harness](../packages/inbox/bench_tests.blood) sampled 21 batches on a shared Apple M4 Pro with 48 GiB of RAM, macOS 26.7.5 on ARM64 and Blood 0.0.28 (`43475fb3`, `-O3`). Timings vary with other workloads on this machine. Each row describes an entire iteration. The p95 measures the distribution of batch averages.

| Workload | Median (ns) | p95 (ns) | Heap allocations |
| --- | ---: | ---: | ---: |
| Prepare the last of 32 keyed routes | 270.46 | 1,516.60 | 0 |
| Prepare the last of 1,024 keyed routes | 267.24 | 2,086.72 | 0 |
| Find one receipt among 1,024 | 9.41 | 62.45 | 0 |
| Commit 32 arrivals and prepare/apply 32 consumptions | 117,010.66 | 181,554.65 | 131 |
| Restore 128 retained arrivals from a snapshot | 959,987.63 | 2,130,157.55 | 688 |

The first three measurements use a prepared owner, short identifiers and a four-byte payload. The [allocation regression test](../packages/inbox/workloads_tests.blood) enforces zero heap allocations and zero buffer copies for the indexed lookup and short-key match. The batch includes owner construction and release. Recovery includes canonical decoding, checksum validation, state transitions and rebuilding the indexes. All five checksums were nonzero. These workloads exclude storage I/O and network time.
