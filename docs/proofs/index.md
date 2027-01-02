# Verification ledger

The verification target is the observable behavior of every admitted workflow and every accepted, refused or interrupted transition of the engine. Proofs live in Blood and use [`verify` from the pinned toolchain](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/verify/README.md).

**Current evidence** includes finite protocol models, resolver refinement and checked reconstruction of a bounded workflow with the real engine. No row implies a proof of an entire distributed service. A test of a database, benchmark or diagram adds no formal coverage.

[Run the suite](../testing.md) · [Execution protocol](../protocol.md) · [Delivery gates](../roadmap.md)

## Reproduce

```sh
blood pkg fetch
BLOOD_NO_VERDICT_CACHE=1 blood test verification --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test verification --engine native --release --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test integration/fanoutproof --engine vm --frozen
blood run fanoutproof.main --release --frozen
```

Every exhaustive check requires `Proved` and an exhausted graph. Expected graph sizes are assertions. A sampled, bounded, incomplete or unknown result cannot satisfy the gate. The suite also requires counterexamples against broken rules.

## Checked properties

| Subject | Exact domain | States | Edges | Maximum search depth |
| :--- | :--- | ---: | ---: | ---: |
| [Authorized control frames](../control-frames.md#verification-scope) | 24 frames at an active signal wait and the same 24 after pause, including invalid fences and refusal without mutation | 9 | 48 | 2 |
| [Authenticated RPC](../transport.md#verification-scope) | Four roles, four methods and nine delivery classes, including forwarding and a lost reply | 1 | 144 | 1 |
| [Leased operation](../remote-recovery.md) | Two workers, one transfer, a delayed provider packet and up to two attempts | 134 | 978 | 8 |
| [Worker handoff](../../integration/handoffproof) | Distinct committed prefixes per host with the real worker, direct and cached dispatch and memory journal | 231 | 1,408 | 7 |
| [Three lease epochs](../remote-recovery.md#evidence-and-limits) | Each of A → B → C and A → B → A, with up to two transfers | 245 | 2,005 | 9 |
| [Repeated handoff](../../integration/handoffproof/transfers.blood) | Committed prefixes for each three-lease schedule on each dispatch host | 618 | 3,849 | 8 |
| [Checked provider access](../remote-admission.md#verify-the-boundary) | Two calls, four authority sources, twelve request conditions and six provider replies | 1 | 576 | 1 |
| [Task permission](../../packages/agent/group_refinement_tests.blood) | Six intents and 22 claim reply variants | 1 | 132 | 1 |
| [Leased journal progress](../../packages/agent/progress_model_tests.blood) | Nine worker and coordinator actions, six byte counts, pause changes and retry branches | 4 | 216 | 1 |
| [Decision replies](../../packages/agent/decision_model_tests.blood) | 29 proposals and 19 possible reply shapes | 3 | 551 | 1 |
| [History after acknowledgment](../../packages/agent/entry_model_tests.blood) | Eight sources, changed rows and clock samples across three read paths | 3 | 255 | 1 |
| [Inbox pages](../../packages/agent/inbox_model_tests.blood) | Fourteen inbox requests and 22 reply variants | 3 | 308 | 1 |
| [Recorded waits](../../packages/agent/resolution_model_tests.blood) | Immediate replies, scheduled signals, timeouts and reopened timers | 3 | 556 | 1 |
| [Serial observations](../../packages/agent/observation_model_tests.blood) | Eight call states, five provider reports and 16 replies | 3 | 640 | 1 |
| [Final task](../../packages/agent/held_model_tests.blood) | 14 paths and eleven final replies | 5 | 154 | 1 |
| [Coordinator close](../../packages/agent/held_model_tests.blood) | 23 paths and eleven final replies | 5 | 253 | 1 |
| [Task then close](../../packages/agent/held_model_tests.blood) | 23 paths and eleven final replies | 5 | 253 | 1 |
| [Remote deadlines](../../packages/agent/deadline_model_tests.blood) | Five wait types with independent worker and host clocks | 1 | 1,344 | 1 |
| [Opaque JSON](../../packages/codec/scalar_model_tests.blood) | Raw and escaped ASCII at nine offsets, nested values, keywords and size limits | 6 | 4,637 | 1 |
| [Timer proposals](../../packages/agent/timer_model_tests.blood) | Absolute dates and five delay units across three possible decision times | 27 | 282 | 2 |
| [Grant changes](../../packages/agent/group_handoff_tests.blood) | Restricted offers, outstanding evidence and ownership transfer | 1 | 24 | 1 |
| [Worker budget](../../packages/agent/group_drive_tests.blood) | Twelve work conditions, four budget states and both shutdown states | 1 | 96 | 1 |
| [Store model](../store-refinement.md) | One run, four keys, both orders of two contenders, loss before or after a write and reopen | 6 | 37 | 4 |
| [Memory journal](../../integration/profiles/store_refinement_tests.blood) | Rebuild each committed snapshot and compare every legal observation with the same model | 6 | 37 | 3 |
| [Tied queue model](../store-refinement.md#tied-deadlines) | Three runs at one deadline, two writers, a lost reply and a reopen | 25 | 176 | 3 |
| [Queue implementation](../../integration/profiles/store_queue_tests.blood) | Compare pages, journal prefixes and receipts after each move or retry | 25 | 176 | 2 |
| [Retained status](../../packages/durable/status_refinement_tests.blood) | Nine prefixes across two runs, worker handoff, cancellation, completion and missing or inconsistent heads | 10 | 246 | 2 |
| [Checkpoint import](../../packages/audit/partition_tests.blood) | All checkpoint chains through six records, per order of cancellation and takeover | 64 | 213 | 6 |
| [Paged export](../audit.md#evidence) | Page splits and interrupted reads for each order of the same two events | 7 | 141 | 2 |
| [Child driver](../../integration/remotecoordination/driver_proof.blood) | Two launch intents, grant withdrawal, notification, restart and stop | 14 | 70 | 7 |
| [Coordinator grants](../../packages/dispatch/grant_proof_tests.blood) | Eight history or registration contexts and 21 proposals | 1 | 168 | 1 |
| [Coordinator replies](../../packages/agent/coordination_proof_tests.blood) | Three wait phases and eleven acknowledgment classes | 1 | 33 | 1 |
| [Child result size](../../packages/bridge/join_refinement_tests.blood) | Exact payload boundary, wrong owner and unfinished child | 1 | 12 | 1 |
| [Interrupted operation](../../verification/effect_tests.blood) | One logical effect, two attempts, sender, packet, provider, cancellation | 42 | 140 | 9 |
| [Race](../../verification/races_tests.blood) | Two registered entries, each a wait or independent start, worker replacement | 52 | 92 | 4 |
| [Commit authority](../../verification/authority_tests.blood) | One open revision, two workers and epochs, wrong program, repeated replies | 10 | 70 | 3 |
| [Engine fold and permissions](../../verification/fold_tests.blood) | One operation, two attempts, an absolute timer, acknowledgment loss, restart and cancellation | 22 | 53 | 7 |
| [Completion receipts](../../verification/completion_model_tests.blood) | Fresh and replayed commits, refusals, incorrect fences, one pause cycle and one handoff | 8 | 68 | 4 |
| [Recorded steps](../../verification/completion_tests.blood) | Both interruption orders for each of 27 ways to complete a step | 10 | 84 | 3 |
| [Timer lifecycle](../../verification/timer_model_tests.blood) | One timer, one optional pause and handoff, early and repeated wakes, cancellation | 23 | 66 | 7 |
| [Timer reconstruction](../../verification/timer_tests.blood) | Distinct committed prefixes for each of six ways to set the deadline | 35 | 96 | 6 |
| [Approval and dispatch](../../verification/approval_model_tests.blood) | Boolean review, one publication, two attempts, restart, cancellation and reply loss | 22 | 82 | 7 |
| [Approval journal refinement](../../verification/approval_tests.blood) | Distinct committed histories of the same review, including both orders of confirmation and cancellation | 24 | 86 | 6 |
| [SDK failure propagation](../../packages/sdk/settlement_refinement_tests.blood) | Recorded response, changed call site, callback exit and unread suffix | 33 | 329 | 3 |
| [Unhandled operation failure](../../verification/settlement_tests.blood) | Two attempts, delayed retry, cancellation, typed failure and propagation | 19 | 65 | 6 |
| [Retry permissions](../../packages/durable/retry_model_tests.blood) | Six operation states × six attempt budgets × eleven reports | 9 | 396 | 1 |
| [Settled operation failure](../../verification/settlement_tests.blood) | Same evidence with an explicit handling branch | 20 | 62 | 6 |
| [Parallel claims and replay](../../integration/fanoutproof) | Claim order, cancellation and pending execution ownership across restores | 31 | 82 | 8 |
| [Interrupted batch](../../integration/fanoutproof/model.blood) | Two tasks, one pause cycle and one ownership transfer, both optional | 647 | 2,290 | 11 |
| [Batch reconstruction](../../integration/fanoutproof/refinement.blood) | Distinct committed prefixes, including late replies, cancellation and a stale owner | 2,980 | 8,554 | 10 |
| [Task recovery notices](../../integration/memory/notices.blood) | Three tasks, cancellation on either side of a claim, every settlement subset and eligible worker replacement | 1 | 126 | 1 |
| [Shared delivery model](../../packages/parallel/reservation_model_tests.blood) | Two races with aliases, one delivery, cancellation and repeated join handles | 410 | 3,690 | 8 |
| [Reservation board](../../packages/parallel/reservation_refinement_tests.blood) | Check the winner, holds, releases and join order after replay | 506 | 4,554 | 7 |
| [Cross-run lock ownership](../../verification/relations_tests.blood) | One protected workflow, inline and scoped drivers, expiry, cancellation and restart at journal boundaries. Counts per driver. | 47 | 97 | 12 |
| [Author diagnostics](#shortest-counterexamples) | One independent inspection per connected layout and choice of branch behavior | 1 | 3,726 | 1 |
| [Occurrence counters](../../packages/sdk/occurrence_refinement_tests.blood) | All sequences of five uses of three names, with six reset positions per sequence | 1 | 243 | 1 |
| [Replay validation](../../packages/runtime/prefix_refinement_tests.blood) | Up to three valid or malformed steps, append, rewind and replay at every position | 15 | 285 | 4 |
| [Prepared replay](../../packages/certify/transcript_refinement_tests.blood) | Legal and malformed traces, changed arguments and missing Boolean replies | 1 | 105 | 1 |
| [Child ownership](../../integration/relationsproof) | Parent, child and coordinator on native memory storage | 35 | 60 | 7 |
| [Operator resolution](../../packages/resolution/refinement_tests.blood) | Interrupted sends, attestation, duplicate decisions and recovery | 10 | 62 | 4 |
| [Manual retry lineage](../../verification/lineage_tests.blood) | Two scoped occurrences, propagation, one authorized branch, competing outcomes and replay | 24 | 75 | 10 |
| [Resolver refinement](../../verification/resolution_tests.blood) | Three evidence classes × two cancellation states × two retry states | 1 | 12 | 0 |

Depth describes the fully explored graph. It is not a trace-length cutoff. The graphs model different systems. Adding their sizes would convey no joint guarantee.

### Interrupted operation

The model tracks a durable journal separately from an unobservable world of paused senders, delayed packets and applied writes. A permission can move to a packet and then to a write. A definitive negative excludes all three. No reachable terminal state has a live sender or packet. At most one write applies, cancellation survives recovery and the receipt flag agrees with the applied result at closure.

**Liveness is conditional.** The checker verifies eventual closure under weak fairness of the modeled worker, transport and evidence event classes. A continuously enabled class must eventually make progress. Removing evidence fairness yields a checked infinite cycle with an unresolved operation. The model neither promises a time bound nor assumes every provider can furnish a conclusive answer.

A concrete counterexample for the unsafe retry policy is

```text
authorize → send → expire → lookup miss → authorize again
          → send again → deliver old packet → deliver new packet
```

Two packets can both land. The broken rules for immediate cancellation and retry on an ordinary miss must each produce their own expected invariant failure.

### Leased journal progress

The [worker check](../../packages/agent/progress_conformance_tests.blood) covers a record, a provider grant, renewal and release with or without a pause, and three coordinator outcomes. Each rejected reply must leave the prior state intact, disable the session and issue no permit.

Seven faulty variants hide invalid charges, reject a full frame or mask a pause or branch change. The check bounds the size of one append. Only the journal can establish which bytes were written.

### Decision replies

The [worker check](../../packages/agent/decision_conformance_tests.blood) covers recorded steps, subscriptions, immediate returns and rejections. For each of three possible decision times it considers buffered messages, scheduled signals, cursor changes and expired waits.

Ten negative controls change a record, a task, a gate, a deadline or the result. The worker checks the fields visible in the reply. A parked result stays private until the last task or coordinator finishes.

### History after acknowledgment

The [page check](../../packages/agent/entry_conformance_tests.blood) reads the acknowledged step directly, after renewal or after access is restored. A short page may end before the expected row. Twelve negative controls change a step, clock sample, operation or result.

The [loopback test](../../integration/agent/page.blood) changes the returned value after reconciliation. A fresh read must see the original result without another provider call or journal write caused by the bad page.

### Inbox pages and recorded waits

Before a worker caches an inbox reply, it checks the request, the shape of the result and its canonical encoding. The [page model](../../packages/agent/inbox_conformance_tests.blood) checks 308 combinations. Fourteen negative controls change a route, reviewer, session, ordinal or cursor. A [separate test](../../packages/agent/inbox_page_tests.blood) accepts a 64-message page above the limit for a single payload.

The [timing model](../../packages/agent/resolution_conformance_tests.blood) enumerates possible decision times for 556 cases with a monotonic host clock. A new approval can finish immediately only by timing out. A queued signal may wake the worker before the timeout. A late reply can still report a decision taken on time.

Fourteen negative controls include a changed wake time, a timer that would have started in the future and delivery after expiry. After reopening, the worker can check the observed deadline and the kind of wait. Only the original session retains the full submitted step. The host still owns the inbox state and authenticates senders.

### Serial observations

The [worker check](../../packages/agent/observation_conformance_tests.blood) covers immediate and delayed retries, pause, cancellation, settlement and both attempt limits. Twelve negative controls change the recorded step, the deadline, the grant or the outcome.

The [engine test](../../packages/engine/observation_tests.blood) commits 48 reports, including inconclusive evidence. The [delay test](../../packages/definition/retry_tests.blood) checks 792 small intervals by repeated addition and exercises the largest counters separately.

### Delayed results

Each [case](../../packages/agent/held_conformance_tests.blood) follows a decision or provider report through the final task, coordinator close or both. The same worker can renew its lease, refresh the run or observe a cancellation. A lost reply leaves the result uncertain.

Twelve negative controls change the result, failure cause, cancellation, waiting state or delivery of the reply. A [separate check](../../packages/agent/extension_tests.blood) bounds the bytes and completed steps across two intervening revisions.

The [child workflow test](../../integration/remotecoordination/publication.blood) changes or drops the final reply after the host commits. The worker must discard the session and the journal must contain the original result exactly once.

### Remote deadlines

The [timer model](../../packages/agent/timer_conformance_tests.blood) checks 207 proposal replies and 75 subsequent wakes. It enumerates the possible scheduling instants between two host samples, assuming a monotonic host clock. A valid reply establishes that a decision was possible. The journal records the actual instant.

Five faulty variants change the date, complete a future timer, drop a delay, confuse units or wake early. The [SDK test](../../integration/agent/timers.blood) checks all five recorded replies through a lease transfer and a worker restart with both dispatch hosts.

The [worker check](../../packages/agent/deadline_refinement_tests.blood) compares request selection and reply acceptance for a timer, an inbox wait, two kinds of retry and a deferred provider call. It checks one reply against the previous state. It assumes the host reports its actual clock.

Waking a timer or an inbox wait must leave the run ready with exactly one more step. Seven counterexamples cover clock substitution, an ignored pause, a clamped date, an invented deadline, a send without permission, a missing entry and an unexpected cancellation.

### Remote handoff

The [recovery model and refinement](../remote-recovery.md) separate a fresh dispatch grant, its final confirmation and the external write. A change of owner before confirmation must prevent a send. A transfer afterward can leave a delayed request in flight. A replacement needs provider evidence, including a fence against later arrival before retrying on absence.

The refinement reopens real journal prefixes with an independent provider model. Direct and cached dispatch each check 1,408 transitions for two leases and 3,849 per three-lease schedule. Earlier prefixes occur in multiple schedules. Each host must detect five mutations for A → B, seven for A → B → C and eight for A → B → A. The returning worker must reject a renewal from its first epoch even when the revision is current.

The progress check assumes eventual successful turns and conclusive evidence when continuously enabled. Dropping either assumption exposes a nonterminal cycle. The proof covers one serial operation with at most two transfers. It assumes truthful provider evidence and excludes network and database failures outside the listed cuts.

### Race

All four wait/start pairs are initialized. Either side can finish first. A replacement can discard volatile observations. The committed winner must equal the first durable completion. A losing wait releases a held delivery or withdraws its registration. An independently started losing operation remains live or finished. The negative suite breaks winner selection, delivery return and ownership of the losing start separately.

The model begins after registration. Aliases, simultaneous registration and delivery, more than two entries, cancellation and nested races still need composition proofs.

### Commit authority

A worker must present the current epoch, pinned program and base revision. Only a fresh acknowledgment can grant a send right. Repeating an earlier receipt or losing a commit acknowledgment grants nothing. A separate observer predicts the row and grant count independently of the modeled implementation. Five mutations remove one guard or mint permission incorrectly.

This model permits an epoch change without a revision change. It exercises why the epoch comparison matters even if a particular backend also advances the revision. Model actions are abstract transactions. Real isolation, transport and session behavior remain obligations.

### Activation isolation

The [SDK refinement](../../packages/sdk/buffer_refinement_tests.blood) exercises all 100 ordered pairs of ten activation scenarios. They include repeated steps and scopes, completion, history disagreement, an unread suffix, a swallowed exit, a malformed reply and a recorded failure. The two calls share [counter capacity](../../packages/sdk/buffers.blood). Each must agree with the independently specified decision, including step names, scope paths and occurrence numbers. The proof detects a retained step counter after an invalid exit and a retained child counter after a suspension.

The [counter check](../../packages/sdk/occurrence_refinement_tests.blood) compares 1,458 cases against a count of earlier equal names. It includes an empty name before step validation. It catches merged names and either counter surviving a reset.

The [worker tests](../../packages/worker/activator_tests.blood) also check replacement fences and typed return values. This claim covers sequential reuse. Each concurrent worker has a separate owner. The [allocation budget](../performance.md#finite-workflow-checks) covers first and repeated activations with one timer name and a fixed history.

### Engine fold and permissions

The [serial engine refinement](../../verification/fold_tests.blood) independently specifies a workflow with a provider request and an absolute timer. The checker drives `Run.prepare`, `Run.accept` and `Run.restore` through the entire model. It rebuilds each accepted prefix under a new owner and compares the run phase, completed step count, attempt and revision. It checks the pending deadline, refusal of early wakes and concurrent proposals, and exactly which transitions issue a permission. A negative control that reports a grant after a lost acknowledgment must produce a violation.

This profile includes one retry, definitive evidence, cancellation before and during the request, crash self-loops and timer delivery. The immutable log provided to the model stores typed actions. Encoding, journal I/O, arbitrary callbacks, corrupted records and concurrent database writers require separate evidence.

### Who owns the pending request?

The [engine](../../packages/engine/completion.blood) keeps the original request until a matching commit installs the result. If the receipt is refused, the [checker](../../verification/completion_refinement_tests.blood) retries on the same live run and compares the complete history entry.

The [fifteen cases](../../verification/completion_fixture_tests.blood) exercise every step kind. They include immediate and delayed timers, buffered and live signals, and both successful and failed calls.

Five controls accept a duplicate, rebase a stale candidate, change the request occurrence or replace a reply on the first attempt or on retry.

The [inbox checks](../../verification/completion_inbox_tests.blood) add twelve paths and twelve controls. A participant operation starts with a recorded session. A refused write must leave that earlier entry intact and a retry must append exactly one matching reply.

Each of the 27 paths covers 84 implementation transitions. The check assumes each fence identifies one immutable journal prefix. The [large payload tests](../../packages/engine/inbox_bench_tests.blood) also cover a cancelled wake and a full page of messages.

### Timers at the storage limit

The [six cases](../../verification/timer_clock_tests.blood) use an absolute deadline or a delay in milliseconds, seconds, minutes, hours or days. Each targets the last millisecond the journal can store.

The engine rebuilds each committed prefix and checks the deadline, queue entry, fence and recorded result. A pause hides the queue entry. A handoff keeps the deadline. Immediate and missed deadlines complete in the scheduling decision.

Four negative controls hide an overflow, accept an early wake, lose a deadline on handoff or expose a paused timer. The [reopen tests](../../integration/settlement/timers.blood) check absolute and relative timers on memory, SQLite and PostgreSQL.

### Approval and dispatch

The [checked review](../../verification/approval_fixture_tests.blood) has three rules. Only a positive vote can authorize publication. A negative vote rules out success. A successful return needs a publication receipt. The [model](../../verification/approval_model_tests.blood) distinguishes confirmation before cancellation from confirmation while closing. Both orders can leave the same visible result with different journal histories.

The [refinement](../../verification/approval_tests.blood) checks each reachable prefix against the [catalog and worker](../../verification/approval_actions_tests.blood). It restores the actual start and encoded mutations, recomputes admission on restart and derives the vote and publication from [recorded replies](../../verification/approval_projection_tests.blood). A [scripted journal](../../verification/approval_journal_tests.blood) checks the expected command, fences, bytes and wake time before acknowledging or losing the reply. A lost reply leaves the current owner unchanged. A replacement sees the committed attempt without a send permission.

Only a fresh publication and a fresh retry after fenced absence can grant a send. The check compares the exact operation, input, run, step, attempt and dispatch revision. A forged proposal, invalid vote or wrong reply type is refused. Inconclusive reconciliation leaves the attempt pending. Three negative controls report a grant after a forged proposal, an uncertain commit or a duplicate command. Each must fail output refinement.

This safety check covers one local submission and one retry. It assumes an atomic journal and truthful provider evidence. A separate [live contract](../../integration/catalog/review_recovery.blood) exercises a task-supplied request, a Boolean operation reply and owner replacement on memory, SQLite and PostgreSQL. That test withholds a real commit acknowledgment. Database internals, external publication and eventual delivery remain separate obligations.

### Replay validation

The [model](../../packages/runtime/prefix_model_tests.blood) tries a match, a different occurrence, an invalid request and an early finish at every position. Each position has one valid and one malformed descriptor.

The [replay check](../../packages/runtime/prefix_refinement_tests.blood) compares the validated count, entries consumed and decision. The model reaches depth four and the implementation reaches depth three. Neither search stops at a depth limit.

Three negative controls retain a count after rewind, accept an invalid step or ignore a changed occurrence. Each must produce a counterexample.

### Operation failures and retry authority

The [SDK refinement](../../packages/sdk/settlement_refinement_tests.blood) checks the real replay cursor, typed settlement and exit rules. Its three negative controls invent a failure, drop its partial output or accept an unread suffix. The [engine refinement](../../verification/settlement_tests.blood) runs every admitted transition against the owner and reconstructs its history. Six mutations grant a retry too early, discard a cause, accept a forged failure, retry during cancellation, alter an error code or forget a replay refusal.

The [retry check](../../packages/durable/retry_refinement_tests.blood) asks whether a report needs permission to send again. It compares the answer with the permit returned by a [fresh commit](../../packages/durable/retry_commit_tests.blood). Four cases send immediately and eight schedule a retry.

The [fixtures](../../packages/durable/retry_fixture_tests.blood) cover active, deferred, resumed, paused and cancelling calls, plus a call with a recorded receipt. They include changed identities, an invalid failure and an uncertain result. Eight controls omit permission or request it when a constraint forbids another send.

This comparison covers one serial call under a local owner. It assumes the journal accepts each valid proposal.

The [reopen contract](../../integration/settlement) exercises the runner and all three stores, including receipt conflicts, the smaller of two attempt limits and deadline overflow. The model assumes correct classification of external evidence. It does not prove that a provider actually excluded every delayed send.

### Ownership across journals

The pure [lock refinement](../../verification/relations_tests.blood) checks one activation per journal boundary. Both the inline and scoped drivers must refine every edge. Before each of the 47 reachable states advances, a stopped host must preserve both revisions, the query result and the operation count. The native [child refinement](../../integration/relationsproof) reopens all three streams over the real memory adapter. The tests must catch four broken lock transitions, an ignored stop and three broken child transitions. Run the latter with `blood run relationsproof.main --release --frozen`. The [live contracts](../../integration/relations) separately exercise both SQL adapters. Interleaving and abrupt process termination have distinct coverage.

The [ancestor check](../../integration/remotecoordination/owner_chain.blood) exercises 1,089 cases on a 32-edge chain. It crosses every cancelled prefix of the 32 ancestors with each possible location of a single detached edge or no detachment. A direct-parent check and a check that ignores detachment both disagree with the expected results. This finite exercise covers one chain shape and ordered cancellation prefixes.

The [supervisor contract](../../integration/supervision/interleaving.blood) inserts a cancellation between committing an independent claim and returning its receipt. It requires zero provider sends and successful reconciliation on memory, SQLite and PostgreSQL.

Run `blood run memorycheck.main --release --frozen` to check all 126 cases against the [supervisor](../../integration/supervision/interrupted_tasks.blood). Each starts with a fresh journal. The test varies the turn boundary and settles selected tasks in issue order. It must detect four faulty implementations. SQLite and PostgreSQL also run twelve interruption scenarios.

### Retry lineages

The [implementation refinement](../../verification/lineage_tests.blood) checks the active history, byte counters, refusal and operation identity after a branch. Reconstruction replays the journal without issuing another grant. Six negative controls and a separate partition of 1,024 possible target matches test the guards. The [reopen contract](../../integration/lineage) checks the real provider boundary and the [operator policy](../lineage.md) names the remaining trust assumptions.

### Resolver refinement

The [production resolver](../../packages/effects/effects.blood) is called by a `verify.Sut` for every input in the domain. The specification runs in the opposite direction. Given an output, it states the necessary evidence, cancellation and budget predicates. `try_refine_out` checks those observations against every reachable edge. A mutant mapping uncertainty to retry must fail. This check covers the entire discrete input domain of the function, independent of how an adapter classified the raw evidence.

[Additional executable checks](../../verification/core_tests.blood) cover all sixteen equality patterns of the four write preconditions, 256 equality patterns for original command receipts, counter boundaries, replay divergence and a swallowed yield. These are concrete and partition-based tests. They do not prove the implementation over every possible 64-bit input or arbitrary history.

### Store agreement

The [finite histories](../store-refinement.md) span every modeled edge. Six negative controls change a receipt, fence, accepted key, committed prefix or wake row. All must fail. The [live checks](../../integration/profiles/store_histories.blood) compare each complete observation before and after reopening storage. They test fixed serial orders. Database isolation, physical durability and arbitrary races require separate evidence.

### Opaque JSON

The [validator](../../packages/codec/json.blood) accepts exact keywords and strings with plain text or short escapes directly. It relies on Blood strings being valid UTF-8. Unicode escapes, alternate spellings and structured values still go through the document parser.

The [comparison](../../packages/codec/scalar_conformance_tests.blood) checks acceptance and the exact error against that parser for 4,608 generated strings and 29 fixed inputs. Eleven negative controls change a verdict or its error. The [boundary tests](../../packages/codec/scalar_tests.blood) cover a 256 KiB string, one byte over the limit and repeated escapes. The result covers this input set and assumes the document parser and encoder are correct.

### Journal encoding

The [bounded encoder checks](../../packages/codec/encode_tests.blood) exercise 50 escaped byte limits and both buffer paths. The [control measurements](../control-frames.md) compare fixed and variable commands. The [typed decoder checks](../../packages/codec/canonical_tests.blood) compare 276 inputs to the full encoder, with escaped characters, multibyte values, whitespace, truncation and the exact stack-buffer boundary. The [parent binding checks](../../packages/durable/adoption_tests.blood) compare nine pairs of recorded and replayed parent identities, reject damaged or substituted envelopes, and check the administrative limit one byte below, exactly at and one byte above a late binding. These are finite input checks. The encoder, parser and storage integrity remain assumptions.

### Remote execution

The [scheduler](../remote-scheduling.md#check-and-measure) checks 27 states and 189 transitions across three rows and two-row pages. Without progress or notification the number of remaining turns must strictly decrease. The [evidence model](../../packages/agent/evidence_refinement_tests.blood) checks two states and 14 transitions for a single parked fence. The [owner check](../../packages/agent/owner_refinement_tests.blood) exercises 50 combinations of timing, stop signals, renewal responses and notification. The [callback budget](../remote-parallel.md#verify) checks 22 reachable states and 132 transitions with two slots and three available calls. The [turn decision](../remote-parallel.md#when-a-turn-runs-out-of-budget) distinguishes runnable work from an unchanged coordinator wait.

The [worker group](../../packages/agent/worker_rotation_refinement_tests.blood) checks four positions and 1,200 transitions. A continuously eligible participant must be selected or move closer every turn. Two negative controls prefer intake or overbook a full group. A separate [rank check](../../packages/agent/worker_rank_tests.blood) enumerates 93,664 triples at widths 1 through 64. The [live checks](../../integration/remoteturns/group_lifecycle.blood) cover lost claim, release and renewal replies. [Protected callbacks](../../integration/remoteturns/group_recovery.blood) lose a proposal or observation reply while the other slot renews. These results bound selection in turns. Long callbacks and external waits can still exceed the lease duration.

The [host and agent](../remote-coordination.md#check-the-contract) check grants, receipts, owned launches and cancellation independently. The [child driver](../remote-coordination.md#drive-the-host) checks each edge after replaying a shortest path into fresh memory journals. Other paths to the same abstract state need separate evidence. Six [nested recovery traces](../../integration/remotecoordination/nested_recovery.blood) combine two grandchild admission cuts with three lost worker replies. [Grant tests](../../packages/dispatch/grant_proof_tests.blood) and the [host contract](../../integration/remotecoordination/cuts.blood) exercise refusal before an unsupported start can create a wait. The [checked worker](../remote-admission.md) has a distinct boundary for provider evidence. The [SQL interruption suite](../storage.md#process-interruptions) tests process exits. The [two-host contract](../storage.md#two-active-hosts) keeps both servers live during takeover. Its [parallel schedules](../../integration/replicas/task_handoff.blood) cover 20 transfers per SQL adapter, including a committed winner with a live sibling and interrupted provider lookups. A separate [process exercise](../../integration/replicas/interrupt.blood) interrupts the supervisor at four committed child transitions and tests recovery with launch authority withdrawn. Combining these results does not prove arbitrary concurrent database histories, network schedules or provider behavior.

### Authenticated network boundaries

The [transport refinements](../transport.md#verification-scope) cover authorization and message outcomes over finite inputs. The 144 RPC cases include successful forwarding, explicit refusal and uncertainty after transfer. The [shared exchange test](../../adapters/network/exchange_tests.blood) independently enumerates four methods, four interruption points and three transport errors. It counts I/O attempts and checks the exact uncertainty result at all 48 cuts. [Frame checks](../../adapters/network/packet_tests.blood) cover partial and coalesced input, capacity boundaries and allocation budgets. These are bounded implementation tests.

The [concurrent listener](../concurrent-ingress.md#verification) checks 510 occupied-lane sets and 4,096 transitions at widths one through eight. The [maintenance wait check](../../packages/dispatch/wait_tests.blood) compares 238 deadline and queue wait cases to an additive oracle. Four negative controls cover narrowing, oversleep, clock wrap and idle spinning. The live contract exercises two simultaneous handlers, a silent peer, cancellation and pressure on a single-owner queue. Lane allocation and request correlation are separate from thread scheduling.

The [TLS exercise](../../integration/tls) and [restart scenario](../distributed-example.md) run on native sockets. In a separate Linux arm64 replay, isolated containers used an internal network with no published ports. The first host was killed after the worker recorded a quote and a timer. The replacement preserved the original five event rows, moved from epoch 1 to 2, finished at revision 9 and removed the due row. SQLite integrity and foreign-key checks passed at both snapshots. This evidence covers a committed timer handoff on one kernel. The TLS provider, trust anchors, credential provisioning, nonce generation, clocks and operating system remain assumptions.

## Workflow verification for authors

The [author checks](../checks.md) apply to the pinned finite program and one normalized submission. They have separate [acceptance criteria](../roadmap.md#workflow-verification-for-authors) for safety, coverage and progress.

| Property | Mechanism | Reproducible evidence |
| :--- | :--- | :--- |
| Declaration ownership | Decode input and task records separately. Enforce the declared source, type and default through admission, pin reconstruction and worker activation. | The [reader refinement](../../packages/catalog/declaration_refinement_tests.blood) checks 100 combinations of ownership, default availability and two supplied values. It catches exchanging sources or changing a missing value to approval. [Codec checks](../../packages/codec/source_tests.blood) cover escaped duplicate keys, nested defaults and expanded size. |
| Safety | Require or forbid an earlier step, optionally with a particular branch, before a named request or successful return. | [80 rule combinations](../../packages/certify/policy_refinement_tests.blood) match an independent truth table. A mutant that confuses completion with approval fails. |
| Coverage | Enumerate the legal reply prefixes. Track both Boolean outcomes even when they reach the same destination. Report static unreachable instructions, input-dependent gaps and unreachable triggers separately. | [Checker cases](../../packages/certify/invariants_tests.blood) cover merges, nonvacuous triggers, stable shortest paths and resource limits. The [coverage refinement](../../packages/certify/coverage_refinement_tests.blood) exhausts 16 input and reply layouts. It catches merged destinations being treated as one choice and omissions of unreachable requests. [Display tests](../../tools/plasmaflow/report_tests.blood) check that clipping the output preserves the verdict. |
| Prefix traversal | Explore a merged decision tree in false-first order. Reuse an ancestor’s entries without carrying a sibling’s replies, addresses or byte counts. | The [traversal refinement](../../packages/certify/traversal_refinement_tests.blood) reconstructs each prefix independently from its tree index. It checks all 16 states and 15 advances with path tracking on and off. Dropping a pending sibling breaks refinement. |
| Incomplete checks | Keep prefix counting, actual worker matches and final pin admission separate. Report the stop phase and position without releasing evidence. | [Checker tests](../../packages/certify/check_tests.blood) corrupt one worker exit. [CLI tests](../../tools/plasmaflow/report_tests.blood) stop at a resource or prefix limit. [Regression exports](../../tools/plasmaflow/cases_tests.blood) also require enough room for the pin. |
| Shortest counterexamples | Compare every individual finding and every covered edge with an independent breadth-first search. Preserve false-first order on equal lengths. | The [three-branch proof](#shortest-counterexamples) checks 201,204 property results, including the precise witness and terminal or waiting step. |
| Worker correspondence | Replay each reported violation through the real worker and independently check the endpoint and violated fact. | [Replay](../../packages/certify/replay.blood) supplies a typed history only. It cannot grant an operation permit. |
| Dispatch after recovery | Enforce the approval rule across restart, cancellation and retry for the review example. | The [approval refinement](#approval-and-dispatch) checks 24 concrete prefixes, including ambiguous writes and duplicate commands. |
| Replay isolation | Evaluate a batch in order from an immutable inspection. Start each trace with an empty history. Reject the entire batch if one recipe is invalid. | The [replay refinement](../../packages/certify/replay_refinement_tests.blood) exhausts 512 ordered triples from four legal and four malformed recipes. A retained endpoint and a leaked partial result each cause an output mismatch. [Pin tests](../../packages/catalog/invariant_tests.blood) show that a stopped inspection cannot replay. |
| [Release comparison](../compatibility.md) | Compare both workers on every legal reply prefix for one submission. Use a paired search for a shortest difference. | The [refinement](../../packages/certify/compatibility_refinement_tests.blood) checks 64 pairs of Boolean functions, layouts and operation versions. Two negative controls ignore a changed version or return. A match grants no migration authority. |
| Possible completion | Starting at **each** reachable state, **some** continuation leads to a Boolean return. Work backwards over the selected forward edges. | A [stranded branch](../../packages/certify/progress_tests.blood) defeats the check even when its sibling terminates. A backward edge invalidates the ranking argument. |
| Eventual completion | **Every** execution that satisfies the selected fairness assumptions reaches a return. Each advancing transition increases the program counter. Every infinite execution in the model must therefore postpone a single step forever. | The [temporal cross-check](../../packages/certify/progress_tests.blood) exhausts 8 states and 16 edges at depth 6. All 16 fairness selections agree with the report. Removing any one required assumption yields a repeating cycle. |

Both progress results are inconclusive when exploration fails. A safety proof alone never certifies progress. The progress model permits waiting for worker activation, a due timer, a signal or a typed operation reply. It assumes the same pinned program and input throughout. It excludes administrative pauses, lease churn, provider behavior outside the declared alphabet, cancellation, faults and arbitrary callback loops. A paused run can remain ineligible indefinitely. Fair scheduling cannot force an operator to resume it. The [interruption proof](#interrupted-operation) has a separate domain.

### Shortest counterexamples

Run the [author proof](../../integration/authorproof) with `blood run authorproof.main --release --frozen`. Each of the 3,726 actions describes a complete program. The graph has one state because no inspection carries information into the next.

- Three branch sites can jump to any later instruction, including the two final returns for false and true. There are 138 layouts where all five instructions are statically reachable. Both arms may lead to the same instruction.
- Each site can wait for a Boolean signal or choose a fixed false or true branch from the submission. The 27 assignments per layout can make instructions dynamically unreachable.
- A [rule](../../integration/authorproof/properties.blood) fires before the second or third site, or on success. It requires or forbids a prior visit to one of the three sites, with either a specified answer or any answer. This gives 54 rules per program.

The [reference search](../../integration/authorproof/breadth_first.blood) retains all histories in breadth-first order. The first matching prefix is shortest, with false before true on ties. The proof compares trigger counts, verdicts, confirmations and witnesses. It replays each violation and covered edge through the worker, checks omitted edges and compares progress with and without promised signal delivery. The [negative controls](../../integration/authorproof/checker.blood) must each cause an output mismatch when they discard branch requirements, replace input tests with signals or assume delivery without evidence.

The domain fixes the number and order of sites and returns. Operations, timers, larger graphs and interrupted execution have separate checks.

## Assumptions

| Boundary | Required fact | What would break without it |
| :--- | :--- | :--- |
| Provider | Each transmission applies at most once or carries a provider-enforced idempotency key. A receipt is truthful, stable and correctly scoped. | A single send could produce several external actions or a false receipt. |
| Negative evidence | The provider excludes every earlier application **and** every possible late application for the same key. | A delayed send could race an authorized retry. |
| Store | A committed batch is atomic, serializes conflicting updates and remains readable after the modeled failure. | History, ownership, receipt and wake state could diverge. |
| Runner | Only trusted code mints a permit. The runner consumes each fresh authorization once and isolates operation handlers. | Replayed messages could cause duplicate sends. |
| Time | Recorded times are authoritative. Due work eventually becomes eligible under the stated scheduling assumptions. | A sleeping run could remain parked forever. |
| Program | The registry binds immutable code, codecs and policy to a version. Replay uses that exact binding. | Equal addresses could execute different code. |
| Toolchain | Blood compiler, runtime, first-party libraries, hardware and the verification checker preserve the semantics used by the proof. | A source-level result might not hold in an executable. |

A pure Blood implementation still relies on this trusted base. An operating system, storage device, database server or third-party API needs its own assurance case. Unknown assumptions must be exposed as deployment constraints.

## Closing the remaining gaps

| Obligation | Evidence needed before claiming coverage |
| :--- | :--- |
| Program admission | Determinism check over the reachable call graph, unique addresses, bounded resources, valid codecs and a checked termination or progress argument for each admitted loop. |
| Arbitrary histories | Inductive proof over prefix extension, including failures and rejection. Prove snapshot compaction produces the same observations as full replay. |
| Wire and codecs | Round trip, normalization, malformed input, resource bounds, schema evolution and reject-without-mutation. Include invalid, ambiguous and non-canonical representations. |
| Store refinement | Show successful, refused and ambiguous commits refine the abstract store, including conflicting transactions and restart after every durable boundary. Test both backends independently. |
| Workers | Relate acquisition, renewal, expiry, graceful shutdown, lost replies, cleanup and duplicate delivery to authority consumption. Model worker restarts and session identity. |
| Parallel work | Prove token conservation for mailbox delivery and locks. Extend the pair model to aliases, joins, fan-out and nested children. Bound or prove fairness and resource acquisition order. |
| Scheduler | Timers cannot wake early. News cannot be lost. Trigger admission respects deduplication, overlap and placement under contention. State fairness requirements explicitly. |
| End-to-end | Prove the abstraction maps compose for local and remote deployments. Include projection lag, adapter failures, crash recovery and cancellation at every transition. |

For a finite profile, exhaust the exact reachable state space. For unbounded counters, payloads, queues or histories, supply a machine-checked inductive invariant or a proved abstraction and refinement map. Where the available Blood proof tools cannot establish a property, leave the claim open or restrict the admitted profile explicitly. A larger random test suite cannot close a missing proof.

## Release evidence

For every claim retain the statement, domain, assumptions, source revision, compiler and checker identity, machine result and a negative control. A modified transition invalidates all dependent claims until rerun. Require both the formal result and executable correspondence checks before using the word “verified” for a behavior. The [test instructions](../testing.md) separate model runs, live backend checks and performance measurements.
