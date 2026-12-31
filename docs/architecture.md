# Architecture

A workflow is a Blood function. A **worker** calls it, a **runtime** interprets its calls against saved results, and an **engine** decides which changes can commit. A **runner** is the process hosting a worker pool and the application's registered programs. The **server** exposes the engine to other processes.

[Package map](packages.md) · [Protocol](protocol.md) · [Workflow SDK](sdk.md) · [Proof obligations](proofs/index.md) · [Delivery plan](roadmap.md)

![An embedded host and a remote service share the same engine, API and worker boundaries. Only workers host application code. Only the engine writes run history.](assets/architecture.svg)

The diagram shows the target deployment. The [example](../examples/onboarding) exercises the in-process path with one run, recorded results and virtual time. The [package map](packages.md) distinguishes executable paths from adapter designs.

## Two ways to host the same program

| Concern | Embedded | Service |
| :--- | :--- | :--- |
| Application | Calls the client in the host process | Calls a remote endpoint through the client |
| Engine | One instance in the host | One or more instances behind the server |
| Runner | Owned by the application | Separately deployed workers with pinned programs |
| API boundary | Direct calls with owned values | Versioned frames, explicit authentication and bounded requests |
| Storage | One transactional store owned by the host | Shared transactional store with serializable decisions |
| Shutdown | Stop intake, drain workers, then release the store | Withdraw capacity, finish or relinquish leases, then close listeners and connections |

A single machine can host all roles. The application supplies the store, operation handlers, clock and resource limits at the edge. A hosted worker never receives database access through the SDK. There is no privileged local shortcut for committing a step.

## Follow one run

1. **Admit.** The client submits a workflow selector, input and request ID. The engine resolves a single immutable definition, validates limits and placement, and saves the input and program identity alongside the first wake-up.
2. **Claim.** An eligible runner polls for work. The scheduler chooses a lease. The engine persists a new epoch before returning a snapshot. The runner must have the exact version on that snapshot.
3. **Replay.** The worker calls the function from the beginning with a fresh SDK context. The runtime consumes matching results and completion ordinals. When it reaches new work, it returns a proposal. A mismatch stops the activation.
4. **Commit.** The engine checks identity, current revision, lease, cancellation, permissions and budgets. One transaction appends facts, advances the run and stores all resulting wake-ups and receipts. Only a fresh authorization can start an external effect.
5. **Observe.** The worker reports a result or submits evidence about an interrupted operation. The engine commits the outcome before making it visible to replay. Timers, signals and child completions enter through the same transaction boundary.
6. **Close.** The engine closes admission of new work, resolves live operations, releases owned resources and publishes the terminal result. A projection can lag without changing execution.

```mermaid
sequenceDiagram
    participant App as Client
    participant E as Engine
    participant S as Store
    participant W as Worker
    participant P as Provider
    App->>E: Start with request ID
    E->>S: Pin input and program
    W->>E: Claim work
    E->>S: Acquire epoch
    E-->>W: Snapshot and fence
    W->>W: Replay with SDK
    W->>E: Propose next step
    E->>S: Authorize operation
    S-->>E: Fresh commit
    E-->>W: Single permission
    W->>P: Execute with key
    P-->>W: Receipt
    W->>E: Report outcome
    E->>S: Result and wake
    App->>E: Query progress
    E-->>App: View and revision
```

If a commit reply disappears, the worker can query its receipt. A receipt proves what the engine stored. It cannot grant a second execution permission. The [interruption protocol](protocol.md#interrupted-operations) handles a lost provider reply separately.

## Ownership and isolation

| Owner | Owns until | Must never do |
| :--- | :--- | :--- |
| Definition registry | Last run and replay referencing a version are retired | Change a published version in place |
| Client | Its request finishes or the caller drops the wait | Translate a disconnected caller into run cancellation |
| Runner | All child tasks join or transfer ownership under a recorded lease change | Use an expired epoch to commit |
| Runtime | Its activation yields, completes or is rejected | Read wall time, draw randomness, call providers or mutate durable state |
| Engine | The conditional transaction resolves or becomes unknown | Call application code inside a transaction |
| Store | Commit, rollback or explicit recovery of an uncertain transaction | Infer workflow policy or reissue permission on receipt lookup |
| Operation host | A result, deferral or unresolved execution is handed back | Treat a timeout as proof of absence |
| Projection | The reader's requested revision is served | Supply authoritative data to a replay |

The **workflow context** can describe operations. The **operation context** can perform authorized work through explicitly provided services. The client context can request changes. Each uses a different interface and lifetime.

## Design choices

### Replay with typed operations

Branches, loops, concurrent starts and waits can depend on recorded values. Replaying a function keeps those decisions in application code. It costs time proportional to the consumed history. A checkpoint is admissible only after proving that restoring it and consuming the remaining suffix yields the same next observable decision as full replay. Quotas bound histories before that optimization exists.

An operation declaration builds an inert request. Reading a clock, opening a socket or sending a message in that declaration would repeat on replay. The admission policy must constrain the transitive call graph and validate codecs. Package capability declarations alone cannot establish determinism.

### One logical writer

The engine chooses transitions. The store enforces their atomic preconditions. Multiple engine processes can compete when the store provides the required isolation. Writes that span runs, queues or locks share a transaction or an explicitly proved delivery protocol. A cache, notification queue or observability exporter can always be rebuilt.

### One core, separate adapters

A local call and a decoded remote request enter the same API. The wire package owns framing. The server owns listener lifecycle, admission at the transport boundary and backpressure. Application-specific systems attach through operations, triggers and projection consumers. The engine has no dependency on a particular user interface or provider.

### Verification follows the boundary

The design separates finite control decisions, payload transformations and host assumptions. A proof for an abstract transition system earns no coverage for a codec, store or runner until a refinement check relates their observations. [Verification](proofs/index.md) lists the evidence, unproved obligations and conditions for a release claim.
