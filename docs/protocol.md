# Execution protocol

[Architecture](architecture.md) · [Storage](storage.md) · [SDK contract](sdk.md) · [Proofs](proofs/index.md)

This specification defines the target behavior of local and remote hosts. The [delivery plan](roadmap.md) tracks which parts have executable implementations. The first implementation runs one serial activation at a time. The concurrency rules below define the acceptance tests for later extensions.

## Identities

| Identity | Scope and lifetime |
| :--- | :--- |
| Namespace | Isolation boundary for definitions, runs, queues and request keys |
| Program | Immutable workflow code, declaration manifest, operation versions, schema IDs and determinism policy |
| Start key | Caller-supplied identity for deduplicating the same start request within a namespace |
| Run | One immutable input and program identity, with one active history lineage |
| Address | Full scope path, item keys, local name and same-name occurrence, allocated in deterministic issue order |
| Operation key | Stable logical effect at one run address, retained across attempts |
| Attempt | Budget unit. A retry consumes a new attempt. A deferral resumes the same attempt. |
| Execution | One authorized interaction within an attempt. A deferral keeps its identity. An interrupted attempt can require a replacement execution. |
| Command | Unique within a run. Reuse requires the exact same request and preconditions. |
| Revision | Increasing sequence of committed transitions. A rejected request leaves it unchanged. |
| Lease epoch | Fences prior owners after a claim or handoff. Independent of revision in the general protocol. |
| Completion ordinal | Immutable order assigned when an outcome becomes observable, independent of issue order |

The single-run implementation uses numeric IDs, a prefix index and exact step equality. Numeric IDs in that profile assume an external registry supplies the binding between a program ID and code. They do not authenticate the code. The distributed profile needs canonical, versioned identities and an authenticated registry. Never compare a truncated digest as the sole source of identity.

## States and authority

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Waiting
    Waiting --> Ready: wake
    Ready --> Executing: authorize
    Executing --> Ready: result
    Executing --> Resolving: reply lost
    Resolving --> Executing: safe retry
    Resolving --> Ready: receipt
    Resolving --> Failed: exhausted
    Ready --> Complete: return
    Ready --> Failed: mismatch
```

Cancellation has its own admission gate.

| State at cancellation | Next state | Release condition |
| :--- | :--- | :--- |
| Ready | Cancelled | Revoke uncommitted proposals |
| Waiting | Cancelled | Return deliveries and release holds |
| Executing or resolving | Cancelling | Settle live effects and resources before entering Cancelled |
| Terminal | Unchanged | Return the existing outcome |

The diagram projects one outstanding activity. The concurrent profile tracks a set of activities, ownership of held resources, a run-level admission flag and a stop intent. A run can be waiting on one activity while another remains live. The first implementation represents an inconclusive observation by leaving the call outstanding.

| Caller | Command | Preconditions | Committed effect |
| :--- | :--- | :--- | :--- |
| Client | Start | Unique or matching start key, valid input, pinned version and admission policy | Run, first wake and receipt |
| Runner | Claim or renew | Eligible worker, matching program, unexpired lease for renewals | Epoch and capacity reservation |
| Worker | Propose | Exact fence, replay prefix consumed, valid limits, dependencies and capabilities | One validated decision batch |
| Operation host | Report | Matching pending execution and current authority | Receipt, immutable outcome and completion ordinal, or a recovery obligation |
| Scheduler | Deliver | Matching wait generation, due time, unconsumed delivery or held resource | One resolution, changed owner and wake |
| Client | Pause, resume, stop or cancel | Authorized request for a live run or child handle | Admission gate and cleanup obligations |
| Client | Retry | Causal, unhandled failure and no live conflicting effect | New lineage referencing the retained prefix |
| Reader | Query | Namespace access, optional minimum revision | No mutation |

A signal, status request or cancellation from a client has no ability to synthesize a worker receipt or a provider result. Worker identity and permission to report evidence are separate from permission to perform an operation.

## One activation

1. Read a consistent snapshot with its exact program and input. Validate the worker's loaded program against the pin. Unsupported formats or unknown event tags stop replay.
2. Start the function at entry. Allocate addresses deterministically. Match each recorded action, including its type, name, request bytes, policy, output schema and scope identity. A successful match returns a stored result or reproduces its typed failure. Replay cannot invoke a provider.
3. Before issuing new work, deliver every already committed completion that is visible at this point, in recorded completion order. If a race already has a committed winner, return that winner. A new scheduling decision cannot overtake the saved prefix.
4. Yield a proposal at a new call or wait. In the serial profile only one new request is allowed. A caught yield, missing suffix, malformed result, changed operation or invalid name refuses the activation. A refusal cannot replace recorded results.
5. The engine validates all preconditions. The store commits changes atomically. A fresh worker may now replay. The runner must discard the previous cursor, local variables and any uncommitted proposal.

All clock instants are Unix milliseconds. A timer records an absolute deadline once. A wake before that deadline is refused. When the clock jumps forward, eligible timers can be delivered late. A backward clock adjustment cannot make an earlier delivery legal. Delay conversion and additions use checked arithmetic.

## Transaction outcomes

The durable key is `(namespace, run, command)`. A committed receipt retains the original request identity and target revision. Validate the caller's authority to read a receipt before returning it.

| Observation | Result | Permission to invoke a provider |
| :--- | :--- | :--- |
| New command committed | Fresh with the committed revision | Only for a newly authorized operation, once |
| Same key and same command | Duplicate with original revision | None |
| Same key with changed request | Key reuse refusal | None |
| Wrong pin, revision or epoch | Refusal without mutation | None |
| Connection fails around commit | Unknown, resolve the receipt | None until resolved through the recovery protocol |

Receipt lookup never reissues a volatile send right. If no receipt is visible after an uncertain commit, retry the same conditional command only through the transaction protocol. Never assume that the first transaction aborted.

In a remote deployment an authorization response can be replayed by the transport. The runner must consume it at most once in the bound worker session, deduplicating by authorization identity. A restarted runner cannot reconstruct an old permission from a log. The current [linear permit](../packages/activation/activation.blood) enforces single consumption within a trusted process. Trusted issuance, authenticated transport and cross-session deduplication are separate obligations.

## Interrupted operations

A repeatable operation may run again under its policy. A non-repeatable operation uses a stable request, a retained key and explicit reconciliation. Treat a network failure, timeout, empty lookup, expired lease or missing acknowledgment as inconclusive.

```mermaid
sequenceDiagram
    participant Engine
    participant Worker
    participant Provider
    Engine-->>Worker: Fresh authorization for K
    Worker->>Provider: Send K
    Provider--xWorker: Reply lost
    Note over Engine,Worker: Lease expires or process exits
    Engine-->>Worker: Reconcile K without sending
    Worker->>Provider: Read receipt or establish a fence
    alt Applied
        Provider-->>Worker: Confirmed receipt
        Worker->>Engine: Record result for K
    else Definitely absent
        Provider-->>Worker: Absent and old senders fenced
        Worker->>Engine: Reopen only under retry policy
    else Inconclusive
        Worker->>Engine: Keep K unresolved
    end
```

**Fenced absence** means the request was never applied and no old sender, delayed packet, queued action or retry can apply it in the future. It requires a provider guarantee or an equally strong protocol. A token held inside the workflow database alone does not fence another system.

| Evidence | Run accepting work | Run cancelling |
| :--- | :--- | :--- |
| Confirmed | Record the original result, resume | Preserve the receipt and settle cancellation |
| Fenced absent | Retry within budget, otherwise exhaust | Cancel without a new dispatch |
| Inconclusive | Keep the call unresolved | Keep cancellation pending |

Conclusive evidence must name the exact pending request. Reject contradictory evidence and route it to explicit resolution. Never infer absence from the age of a request. A provider with no reliable reconciliation route can leave a run waiting indefinitely. The guarantee depends on the [provider assumptions](proofs/index.md#assumptions). Arbitrary external effects have no general exactly-once guarantee.

## Parallel work and durable waits

- **Start and settle.** A handle names a durable address. Every completion has a single commit ordinal. Settling again returns its existing observation. Stop is cooperative and preserves completed outcomes and partial results.
- **Race.** Register waits before choosing. Resolve a winner by earliest committed ordinal with a deterministic tie rule for a single transaction. Record the keyed winner and release each losing wait reservation once. Multiple aliases share one underlying reservation. Independently started work survives losing the race. Replay cannot prefer declaration order.
- **Bounded fan-out.** Validate all keys and the concurrency policy before starting. Track slots, results and failure separately. On the first failure stop admission, drain started items and preserve their receipts. Return values in input order.
- **Signals and approvals.** Deduplicate delivery by an immutable delivery ID. Early signals enter a keyed mailbox. A held item is consumed once or returned once. Timeout, cancel and delivery compete in the same transaction. An approval captures the offered choices, evidence and authorization. A repeated answer returns its prior disposition.
- **Locks.** Enqueue in a recorded FIFO order within a run or namespace. A hold is tied to a valid lease. Transfer, loss, unwind and cancellation revoke it. An old holder must also be fenced at any protected resource. A suspended task cannot silently regain a former lock.
- **Children.** A child is an independently admitted run linked to a parent address. Record child intent and delivery identity atomically. Limit ancestry depth and total descendants. Propagate cancellation by policy, observe every child that must join and preserve terminal outcomes.
- **Polling and deferral.** Save the deadline, cadence, poll number and news position. A deferral preserves attempt and execution, releases the slot and registers a wake. Compare the observed high-water mark with current news in the same transaction as registration. A failed poll never counts as an observed negative result.

## Stop, retry and version change

Pause gates new admission while preserving deadlines and received evidence. A stop asks a particular handler to unwind. Cancellation closes admission for the run, revokes waits, propagates to owned children and requests cleanup. A bounded grace period can end the worker process. It cannot prove the absence of an external effect. Resolve outstanding authority before terminal closure.

Retry selects the causal failure only. A handled failure remains part of history. Retain the immutable prefix and the abandoned suffix for audit. Start a new lineage with a recorded retry link. A retry may never reinterpret an already completed effect as fresh work. Program migration likewise requires an explicit new binding, a compatible history transformation and a replay equivalence check. The [release comparison](compatibility.md) checks unchanged worker histories for a single finite submission. It cannot authorize rewriting stored state.

## Scheduler and trigger admission

Placement intersects declared needs, available workers, pool labels, capacity and program version. Check again at dispatch. Missing eligibility leaves work queued and diagnosable. Changes to live worker inventory cannot affect replayed decisions.

Schedules record their timezone, occurrence identity and overlap policy. An event or webhook uses an authenticated source, a stable delivery ID, typed input mapping and a durable receipt. Overlap can allow a second run, skip it or request replacement. Single-subject admission keeps one outstanding run and retains the newest pending input. News that wakes an existing run is independent of whether the event starts a new one. Every missed tick, coalescing decision and rejection is inspectable.

[Persistence contract](storage.md) · [Coverage and delivery sequence](roadmap.md)
