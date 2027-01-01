# Remote recovery

Only a fresh dispatch grant can authorize a send. A replacement process reads the outstanding operation, asks its provider for evidence and reports that evidence to the host. A claim, a read and a restart each confer **zero sends**.

[Agent contract](agent.md) · [Protocol](protocol.md) · [Executable proof](../integration/handoffproof)

## Final confirmation

The [agent](../packages/agent/operations.blood) sends `Confirm` for the grant's exact fence immediately before calling the provider. Consider a worker holding revision 3 of a run after the first operation was scheduled. The next worker claims revision 4 at the exact expiry of the old lease. The old worker and its host still observe the earlier time.

| Moment of takeover | What the first worker sees | What the replacement must do |
| --- | --- | --- |
| Before confirmation | The host refuses `Confirm`. The grant is discarded. | Reconcile the pending execution. A retry requires evidence that the earlier execution can no longer take effect. |
| After the host confirms the grant | The operation can take effect. The host refuses the old worker's report. | Recover the provider's recorded result for that execution and resume from history. |

The same two orderings apply to cancellation. An outstanding operation keeps the run in `.Cancelling` until its outcome is known. Cancellation after a successful operation preserves its reply in history. Definitive absence during cancellation cannot grant a retry.

## What runs

The [model](../integration/handoffproof/model.blood) follows one serial operation with at most two attempts and an independent provider. The original profile allows one transfer from worker A to B. Two additional profiles allow a second transfer. In **A → B → C**, a third worker takes over. In **A → B → A**, the original authenticated identity returns on a new lease.

Claims occur at 100, 130 and 160 ms with a 30 ms lease. The model permits either transfer before or after a grant's confirmation. It can also hold the same grant or confirmation across both transfers. If A holds a grant at revision 3 in epoch 1, the two claims advance the run to revision 5 in epoch 3. A confirmation of revision 3 must now fail. If A already confirmed revision 3, its one permitted send may still take effect. Its late report must fail and the current session must reconcile the result.

A delayed packet may arrive after either transfer, cancellation or exclusion of the execution by the provider. Arrival after exclusion cannot take effect. The checker requires evidence before retry and completion. At most one attempt takes effect. No delayed request can still take effect after closure.

The [native refinement](../integration/handoffproof/refinement.blood) restores the committed rows into an empty memory journal for each transition. It uses the SDK workflow, agent, task encoding, both dispatch hosts, lease and queue machinery, durable replay and an independent two-slot provider. The snapshot retains journal rows and provider facts. Sessions, permissions and call counts belong to one transition. A fresh durable session supplies the observed revision, owner, expiry, pending identity, history and final result.

Each profile runs through `dispatch.Host` and `dispatch.CachedHost` with a single slot. The cache survives across all requests within one transition, including a repeated request after reply loss. A claim interleaved with an active session runs through a separate direct host at the exact expiry. The old host retains its original clock and must refresh its prefix before allowing a send. No cache entry survives into another graph branch.

The [session check](../integration/handoffproof/transfers.blood) keeps an actual epoch-one session alive while both transfers commit. Its first renewal reaches the host and fails as stale. Another drive and renewal must fail locally. The probe then submits a confirmation and renewal with the **current revision and old epoch**. Both must fail, even when A is the worker named in the current lease. A new read by the current worker succeeds. The original session still fails locally after that read.

| Interruption or competing action | Required observation |
| --- | --- |
| Append fails before the write | The worker sees `.Unavailable`. The provider may already have excluded an old execution. |
| Append commits but its outcome is lost | The worker sees `.UnknownCommit` and a replacement reads the committed revision. |
| A claim, grant, evidence report or completion reply disappears | The committed transition survives. Recovery cannot reissue an earlier grant. |
| A rival knows the latest fence | Polling hides the leased run. Claim, read, renewal and a competing result report are refused. |
| The provider cannot settle an execution | The obligation remains pending. A restart cannot execute it. |
| A delayed packet arrives after definitive absence | The provider keeps the old execution fenced, including after closure. |

The wire probe checks each send against the original grant and a later `Confirm` by the same worker at that exact revision. When a committed reply disappears, the transport delivers the identical request bytes again. The host must refuse the stale request. After an interrupted mutation the same session must refuse both another drive and a renewal locally, without another RPC. The probe counts returned grants, lookups and sends separately. The model and fixture share the list of possible interruption points. The actual host decides whether to accept competing calls.

The [two-host check](storage.md#two-active-hosts) repeats both sides of confirmation for a single transfer through live TLS calls to different processes on SQLite and PostgreSQL. The older host retains its cached prefix and its original clock during transfer.

## Evidence and limits

| Lease sequence | Model states | Model transitions | Model depth | Prefixes per host | Transitions per host | Refinement depth | Negative controls per host |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A → B | 134 | 978 | 8 | 231 | 1,408 | 7 | 5 |
| A → B → C | 245 | 2,005 | 9 | 618 | 3,849 | 8 | 7 |
| A → B → A | 245 | 2,005 | 9 | 618 | 3,849 | 8 | 8 |

Each model must exhaust its reachable graph. The refinement checks distinct committed histories even when their abstract states agree. Both hosts must separately meet the recorded counts. The profiles share earlier prefixes, so these rows overlap.

Each [negative control](../integration/handoffproof/main.blood) must fail on its intended action and failure class. Five apply to every profile. They send twice, execute a request recovered by a read, spend an obsolete grant after transfer, interpret uncertainty as absence or apply a fenced packet. Both three-lease profiles must also detect spending a grant after **two** transfers and ignoring the provider fence only once epoch three is reached. The returning profile replaces the old epoch in a stale renewal with the current one. This makes the renewal valid, so the stale-session check must catch the substitution.

[Eventual closure](../integration/handoffproof/progress.blood) has two weak fairness assumptions. A worker must eventually succeed if its action stays enabled. A conclusive evidence report must eventually commit if it stays enabled. Removing either assumption must produce a reachable cycle that can run forever without closing. Closure includes cancellation and exhaustion.

The proof assumes authenticated worker identities, a trusted clock at each host decision and truthful provider fencing and receipts. The provider implements those rules in memory. An epoch fences requests carrying obsolete preconditions. A process that still controls A's credentials can open a fresh session once A holds the lease again. Revoking a process's credentials is a separate deployment responsibility.

The schedules cover the listed interruption points and lease sequences for one run. Socket authentication, arbitrary thread scheduling, process termination, database durability, a fourth lease and longer workflows require separate evidence.

## Reproduce

```sh
export BLOOD_JOBS=1 BLOOD_NO_VERDICT_CACHE=1
blood test integration/handoffproof --frozen --engine vm
blood test integration/handoffproof --frozen --engine native --release
blood run handoffproof.main --release --frozen
blood bench integration/handoffproof --frozen --warmup-ms 100 --min-ms 100 --samples 9 --json
```

The tests run the model and targeted histories. The native executable runs the full implementation refinement, fairness checks and negative controls for each host and lease sequence. The package requests no host capabilities.

## Cost of a proof run

[Raw samples and allocation counts](results/remote-epochs.json) compare the original two-lease proof with all three profiles in the extended executable. Each benchmark took nine release samples on a shared Apple M4 Pro running macOS 26.7.5 and Blood 0.0.28. Cached verdicts were disabled. Compilation and startup are outside the timed interval.

The model benchmark includes exploration, progress and both missing-fairness controls. Each host benchmark also restores the durable rows for each reachable transition and runs its negative controls. The original and retained two-lease checks both produced model checksum `2934` and host checksum `4224`. Both three-lease profiles produced `6015` and `11547` respectively.

| Profile | Workload | Median (ms) | p95 (ms) | Allocations | Cumulative heap bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Original A → B | Model | 0.108 | 0.497 | 781 | 257,534 |
| Original A → B | Direct | 107.947 | 217.196 | 283,091 | 118,136,329 |
| Original A → B | Cached | 117.149 | 218.019 | 256,918 | 128,387,513 |
| A → B | Model | 0.124 | 3.437 | 781 | 291,070 |
| A → B | Direct | 258.644 | 413.329 | 283,114 | 118,198,097 |
| A → B | Cached | 308.153 | 485.294 | 256,941 | 128,449,281 |
| A → B → C | Model | 1.328 | 6.193 | 1,239 | 432,915 |
| A → B → C | Direct | 1224.655 | 1679.884 | 948,177 | 397,655,455 |
| A → B → C | Cached | 1605.096 | 2342.405 | 870,121 | 422,252,575 |
| A → B → A | Model | 0.667 | 3.157 | 1,239 | 432,915 |
| A → B → A | Direct | 638.380 | 909.273 | 894,162 | 371,580,140 |
| A → B → A | Cached | 609.801 | 1111.050 | 815,916 | 396,337,828 |

The two-lease implementation check added 23 allocations and 61,768 cumulative heap bytes per host. Each three-lease profile checks 2.73 times as many concrete transitions. The distinct-worker profile also registers a third worker and challenges each lease with two rivals. The returning-worker profile has an additional mutation for epoch substitution.

The host was busy during sampling. The two three-lease models allocate the same number of objects and bytes but their median times differ by almost a factor of two. Use the timing ranges as a cost estimate for these checks. They do not establish a performance ranking between hosts or measure production workflow latency.

### Earlier two-lease measurements

[Raw batch times and allocation counts](results/remote-recovery.json) come from nine release samples on a shared Apple M4 Pro running macOS 26.7.5 and Blood 0.0.28. Each iteration rebuilds the graph. The full workload also reopens the journal for each concrete transition and runs all five mutations. Compilation and startup are outside the timed interval.

| Workload | Median (ms) | p95 (ms) | Allocations | Cumulative heap bytes |
| --- | ---: | ---: | ---: | ---: |
| Model, progress and fairness controls | 0.272 | 0.442 | 781 | 257,534 |
| Full proof with cloned rows | 92.149 | 117.366 | 331,754 | 131,095,890 |
| Full proof with transferred rows | 96.725 | 164.657 | 319,831 | 126,327,802 |

The [snapshot helper](../integration/journalfaults/replay.blood) now takes ownership of the first page and moves subsequent rows. The same proof checksums required **11,923 fewer allocations** and **4,768,088 fewer cumulative heap bytes**. The unchanged model varied from 0.103 to 0.272 ms across the two runs. These samples establish no speedup. They measure verification work separately from production latency.

### Earlier comparison of dispatch hosts

A separate run of the same benchmark with [worker format 2](agent.md#upgrade-both-ends-of-a-worker-connection) uses the same nine-sample configuration. Both implementation checks produced checksum `4224`. Each includes the graph walk, all reachable concrete prefixes, five negative controls and per-transition setup and teardown.

| Host | Median (ms) | p95 (ms) | Allocations | Cumulative heap bytes |
| --- | ---: | ---: | ---: | ---: |
| Direct | 75.222 | 251.864 | 283,091 | 118,136,329 |
| Cached, one slot | 69.559 | 209.831 | 256,918 | 128,387,513 |

Rebuilding a cache for each transition used 26,173 fewer allocations and 10,251,184 more cumulative heap bytes across the proof. Timing ranges overlap. The [dispatcher workload](dispatch-cache.md#check-the-behavior-and-measure-it) measures a longer-lived host.
