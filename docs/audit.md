# Checkpoints and inspection

[Storage](storage.md) · [Authoring](authoring.md) · [Audit package](../packages/audit) · [Reopen contract](../integration/audit/checkpoint.blood)

A checkpoint is an ordered, self-contained export of committed journal records through one pinned revision. It includes the admission frame, exact command IDs, fences, wake times and event bytes. The [reader](../packages/audit/reader.blood) reconstructs a private durable session with the same validation used for recovery. The checked result is a read-only `Image`. No import path writes to a journal, issues an operation permit or exposes a mutable session.

## Pin and export a prefix

A trusted host selects the journal, namespace, lineage, run and program. Keep the anchor independently of the archive. A later write cannot change a pinned export.

```blood
let owner = plasmaflow.reports.Owner { namespace_id: 7, run: 7101, lineage: 7101 }
let anchor = plasmaflow.audit.pin(owner, 52)?
let checkpoint = plasmaflow.audit.capture(anchor, .{})?
let image = plasmaflow.audit.verify_checkpoint(anchor, .{}, checkpoint)?
defer image.close()
let state = image.inspect()
assert state.anchor == anchor
```

If a checked durable session is already open, `pin_session(owner, session)` binds its exact prefix without another journal read. Otherwise `pin` reads the admission and selects the current head. For a run with `manual_retries` enabled, it reconstructs that prefix to determine the active lineage.

`capture` collects frames in memory. For larger histories use [`write_to`](../packages/audit/export.blood) with a sink that accepts one owned frame at a time.

1. Stage the frames under a fresh private destination. The source reads bounded journal pages through the original high-water mark. It folds and validates each record before handing it to the sink.
2. Return `.Err(.Cancelled)` to stop, or `.Err(.Output)` when the sink fails. On any failure discard the staged output. The exporter returns no seal for a partial stream.
3. After successful export, persist the exact seal with the staged frames. Authenticate the archive and the association between its seal and the trusted anchor. Publish only the complete bundle.

The [format](../packages/audit/format.blood) uses one canonical JSON object per record. Preserve frame boundaries and the exact UTF-8 bytes. The seal contains the format version, owner, final fence, total encoded frame bytes and a CRC32C over the concatenated frame bytes. CRC32C detects accidental corruption. A hostile writer can replace both frames and checksum. The host owns authentication, access control, durable staging and atomic publication.

The default reader policy allows 100,000 records and 128 MiB of encoded frames. The per-frame limit allows the maximum JSON escape expansion of one bounded journal event plus 2 KiB for metadata. A seal is capped at 1 KiB. Workload limits from the admitted start also apply to reconstructed records. Streaming avoids buffering the entire export. The reader retains the reconstructed run and an index of accepted commands, so its memory grows with the retained history.

## Verify and extend

For streaming import, call `Reader.open(anchor, budget, first)`, then `reader.append(frame)` in order. Decoding checks the format, canonical representation, ownership and size. Reconstruction checks the previous fence, unique command, embedded event checksum, program, limits, target fence and wake plan. A failed append poisons the reader. Close it on cancellation or any append failure. `Reader.finish(move reader, trusted_seal)` consumes the reader on success or failure. State becomes readable only after the final fence, length and checksum agree.

To continue from a verified checkpoint, `Image.extend(move image, next_anchor)` transfers the old image into an unreadable reader. It requires the same namespace, run, lineage and program, a later revision and a nondecreasing epoch. Append just the new frames, then finish with the seal for the entire resulting stream. `write_suffix` reads those new frames from the selected journal and returns the combined seal. The host must bind the old checkpoint to the same immutable prefix as the chosen journal.

The [parallel checkpoint example](../packages/audit/obligations_tests.blood) verifies a claim, owner exchange and closure at each prefix. The [live contract](../integration/audit/checkpoint.blood) crosses a journal page boundary, interrupts export and reopens a pending operation. It verifies the old prefix after later writes. An exported suffix joined to that prefix must equal a fresh export byte for byte.

The [rehearsal comparison](../integration/audit/rehearsal.blood) starts a task while a review is pending. The first process exits after claiming the task. Reopening must recover both the claim and the question, with no second permission. Once the journal accepts the task result and reviewer decision, the final result and all publication revisions must match deterministic rehearsal.

## Keep operator branches separate

For starts without `manual_retries`, the host selects the archive lineage. For an opted-in start the original lineage is the run ID. After an operator retry use the lineage from the new session, or `view.lineage ?? view.fence.run` from the checked run view. The namespace remains a host responsibility. The exporter and importer both compare the owner with the reconstructed session at the selected head, including when every frame and its checksum have been relabeled.

An accepted branch advances the epoch, leaves the earlier journal records intact and starts a distinct lineage. Preserve the failed checkpoint and its artifact archive under their original owner. Pin the new owner and export a complete checkpoint from the admission. A suffix cannot cross this boundary. Changing the owner on `Image.extend` fails immediately. Keeping the old owner for a later head fails when the reader reaches the branch, before the exporter emits that record. Discard any staged prefix on error. Once the new checkpoint is verified, same-lineage suffix export works again.

The [operator retry tests](../packages/audit/lineage_tests.blood) reopen the failed and recovered heads, check the unchanged earlier receipts and compare suffix recovery with full reconstruction at every cut after the branch. A failed operation may disappear from the active step page as a successful retry replaces its outcome. The failed command remains in the timeline under its original execution lineage.

The [journal contract](../integration/audit/lineage.blood) records a fenced failure, exports the terminal checkpoint and accepts a retry. The process exits before the next wake. After restart the test checks the original resolution receipt and archive, rejects cross-lineage suffix export before the first frame and verifies the recovered branch’s new suffix against a complete export.

## Inspect without exposing payloads

- `image.inspect()` returns the fence, state, pause flag, deadline, step count and byte counters. It distinguishes a queued task, a parked group, a ready group result, a pending coordination request and an outstanding close acknowledgement. These fields describe the pinned state and confer no permissions. Administrative bytes are included in work bytes. Cleanup bytes and recovery during cancellation have separate allowances.
- `image.receipt(command)` and `image.timeline(offset, count)` expose command identity, post-commit status, epoch, execution lineage, wake plan and journal bytes in committed order. For a legacy start the execution lineage is the run ID even when the host assigns a different archive lineage.
- `image.steps(offset, count)` reports one-based workflow ordinals, action categories, occurrence, nesting depth, failure disposition and exact canonical history bytes. Failure reasons and partial results stay private. Workflow steps and journal revisions count different events.
- `image.project(owner, budget)` is a separate, owner-checked read of user-authored text and artifact references. Protect it as application data. It includes inherited report revisions and preserves their previous-revision links. If any inherited publication contains a saved artifact or a report source, it fails with `.Projection(.Denied)` to prevent a reference from being reinterpreted under a new owner.
- `image.project_local(owner, budget)` returns only publications made in the current lineage. It keeps absolute workflow ordinals and starts fresh revision chains. Read earlier references from the original verified image and fetch bytes through that owner’s archive. The checkpoint retains locators. Artifact bodies have their own [retention policy](authoring.md#artifact-ownership-and-retention).

Both page APIs take a zero-based offset and a count from 1 through 256. At the end of the sequence they return an empty page. The receipt timeline borrows the image. Step usage is an owned, bounded result.

Keep the old archive and its artifacts available for as long as an audit or abandoned lineage requires them. This package never truncates the source journal, authorizes migration to a new program or restores a writable database. Retaining full events supports independent inspection and checked suffix replay. It does not reduce the initial restore to constant time.

## Evidence

The [refinement model](../packages/audit/refinement_tests.blood) exhausts 8 states and 39 edges at depth 8. The workflow records time, publishes a report, starts and confirms one operation, waits for a timer and returns. Each one-record extension is checked against full reconstruction, including exact history and input, output, pending identity, lease, wake plan and receipts. Restarts, truncation, changed checksums and wrong lineage are tried at every revision. A mutant accepting a corrupted checksum must violate output refinement. This finite domain leaves arbitrary histories, external authentication and storage isolation outside the proof.

The [checkpoint tests](../packages/audit/partition_tests.blood) put cancellation on either side of a lease transfer. For each six-record history they check 63 ways to extend a trusted prefix and 120 ways to split a segment into pages. Skipping a record, dropping an earlier receipt or continuing after a rejected frame must fail.

```sh
export BLOOD_NO_VERDICT_CACHE=1
blood test packages/audit --engine vm --frozen
blood test packages/audit --engine native --frozen
blood test packages/audit --engine native --release --frozen
blood bench packages/audit --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

The [benchmarks](../packages/audit/performance.blood) separate full verification of 64 records from reading a checked image. The latter has a zero-allocation regression test.
