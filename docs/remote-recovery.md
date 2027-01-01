# Remote recovery

Only a fresh dispatch grant can authorize a send. A replacement process reads the outstanding operation, asks its provider for evidence and reports that evidence to the host. A claim, a read and a restart each confer **zero sends**.

[Agent contract](agent.md) · [Protocol](protocol.md) · [Executable proof](../integration/handoffproof)

## The last read

The [agent](../packages/agent/operations.blood) rechecks its grant immediately before calling the provider. Consider a worker holding revision 3 of a run after the first operation was scheduled. The next worker claims revision 4 at the exact expiry of the old lease. The old worker and its host still observe the earlier time.

| Moment of takeover | What the first worker sees | What the replacement must do |
| --- | --- | --- |
| Before the last read | The host refuses the read. The grant is discarded. | Reconcile the pending execution. A retry requires evidence that the earlier execution can no longer take effect. |
| After the host answers the last read | The operation can take effect. The host refuses the old worker's report. | Recover the provider's recorded result for that execution and resume from history. |

The same two orderings apply to cancellation. An outstanding operation keeps the run in `.Cancelling` until its outcome is known. Cancellation after a successful operation preserves its reply in history. Definitive absence during cancellation cannot grant a retry.

## What runs

The [model](../integration/handoffproof/model.blood) follows one serial operation with two possible attempts, one transfer between two registered workers and independent provider state. A delayed request can arrive after ownership changes, after cancellation or after the provider fences an execution. The checker requires evidence before retry and completion. At most one attempt takes effect. No delayed request can still take effect after closure.

The [native refinement](../integration/handoffproof/refinement.blood) restores the committed rows into an empty memory journal for each transition. It uses the SDK workflow, agent, task encoding, both dispatch hosts, lease and queue machinery, durable replay and an independent two-slot provider. The snapshot retains journal rows and provider facts. Sessions, permissions and call counts belong to one transition. A fresh durable session supplies the observed revision, owner, expiry, pending identity, history and final result.

The first pass uses `dispatch.Host`. The second uses `dispatch.CachedHost` with a single slot. The cache survives across all requests within one transition, including a repeated request after reply loss. A transfer runs through a separate host. The old host must refresh its prefix before allowing a send. No cache entry survives into another graph branch.

| Interruption or competing action | Required observation |
| --- | --- |
| Append fails before the write | The worker sees `.Unavailable`. The provider may already have excluded an old execution. |
| Append commits but its outcome is lost | The worker sees `.UnknownCommit` and a replacement reads the committed revision. |
| A claim, grant, evidence report or completion reply disappears | The committed transition survives. Recovery cannot reissue an earlier grant. |
| A rival knows the latest fence | Polling hides the leased run. Claim, read, renewal and a competing result report are refused. |
| The provider cannot settle an execution | The obligation remains pending. A restart cannot execute it. |
| A delayed packet arrives after definitive absence | The provider keeps the old execution fenced, including after closure. |

The wire probe checks each send against the original grant and a later `Confirm` by the same worker at that exact revision. When a committed reply disappears, the transport delivers the identical request bytes again. The host must refuse the stale request. After an interrupted mutation the same session must refuse both another drive and a renewal locally, without another RPC. The probe counts returned grants, lookups and sends separately. The model and fixture share the list of possible interruption points. The actual host decides whether to accept competing calls.

The [two-host check](storage.md#two-active-hosts) repeats both sides of confirmation through live TLS calls to different processes on SQLite and PostgreSQL. The older host retains its cached prefix and its original clock during transfer.

## Evidence and limits

| Gate | States or concrete prefixes | Transitions | Search depth |
| --- | ---: | ---: | ---: |
| Safety model | 134 | 978 | 8 |
| Direct host and provider | 231 | 1,408 | 7 |
| Cached host and provider | 231 | 1,408 | 7 |

The model must exhaust its reachable graph. The refinement checks distinct committed histories even when their abstract states agree. Each gate requires the recorded counts. On each host, five negative controls must fail on the intended action and failure class. They send twice, execute a request recovered by a read, spend an obsolete grant after transfer, interpret uncertainty as absence or apply a fenced packet.

[Eventual closure](../integration/handoffproof/progress.blood) has two weak fairness assumptions. A worker must eventually succeed if its action stays enabled. A conclusive evidence report must eventually commit if it stays enabled. Removing either assumption must produce a reachable cycle that can run forever without closing. Closure includes cancellation and exhaustion.

This finite proof assumes an authenticated worker identity, a trusted clock at each host decision and truthful provider fencing and receipts. The provider used here implements those rules in memory. Socket authentication, arbitrary thread scheduling, process termination, database durability, additional transfers and longer workflows require separate evidence.

## Reproduce

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test integration/handoffproof --frozen --engine vm
BLOOD_NO_VERDICT_CACHE=1 blood test integration/handoffproof --frozen --engine native --release
blood run handoffproof.main --release --frozen
blood bench integration/handoffproof --frozen --warmup-ms 100 --min-ms 100 --samples 9 --json
```

The tests run the model and targeted histories. The native executable runs the full implementation refinement, fairness checks and negative controls for each host. The package requests no host capabilities.

## Cost of a proof run

[Raw batch times and allocation counts](results/remote-recovery.json) come from nine release samples on a shared Apple M4 Pro running macOS 26.7.5 and Blood 0.0.28. Each iteration rebuilds the graph. The full workload also reopens the journal for each concrete transition and runs all five mutations. Compilation and startup are outside the timed interval.

| Workload | Median (ms) | p95 (ms) | Allocations | Cumulative heap bytes |
| --- | ---: | ---: | ---: | ---: |
| Model, progress and fairness controls | 0.272 | 0.442 | 781 | 257,534 |
| Full proof with cloned rows | 92.149 | 117.366 | 331,754 | 131,095,890 |
| Full proof with transferred rows | 96.725 | 164.657 | 319,831 | 126,327,802 |

The [snapshot helper](../integration/journalfaults/replay.blood) now takes ownership of the first page and moves subsequent rows. The same proof checksums required **11,923 fewer allocations** and **4,768,088 fewer cumulative heap bytes**. The unchanged model varied from 0.103 to 0.272 ms across the two runs. These samples establish no speedup. They measure verification work separately from production latency.

### Both dispatch hosts

A separate run of the same benchmark with [worker format 2](agent.md#upgrade-both-ends-of-a-worker-connection) uses the same nine-sample configuration. Both implementation checks produced checksum `4224`. Each includes the graph walk, all reachable concrete prefixes, five negative controls and per-transition setup and teardown.

| Host | Median (ms) | p95 (ms) | Allocations | Cumulative heap bytes |
| --- | ---: | ---: | ---: | ---: |
| Direct | 75.222 | 251.864 | 283,091 | 118,136,329 |
| Cached, one slot | 69.559 | 209.831 | 256,918 | 128,387,513 |

Rebuilding a cache for each transition used 26,173 fewer allocations and 10,251,184 more cumulative heap bytes across the proof. Timing ranges overlap. The [dispatcher workload](dispatch-cache.md#check-the-behavior-and-measure-it) measures a longer-lived host.
