# Package boundaries

Use [`plasmaflow`](../packages/sdk) in a workflow and [`plasmaflow.client`](../packages/client) in a caller. The application chooses how to host workers, providers and storage. The SDK and client have no database dependency.

[Architecture](architecture.md) · [SDK](sdk.md) · [Dependency policy](../tools/boundaries/policy.blood) · [Enforcement](#enforcement)

## Choose a host

| Goal | Start with | Example |
| :--- | :--- | :--- |
| Test a decision against scripted results | [Rehearsal and scenarios](authoring.md) | [Onboarding](../examples/onboarding) |
| Check a rule or compare finite releases | [Author checks](checks.md) | [Review before publication](../examples/checks) |
| Keep work moving across restarts | [Supervisor](supervision.md) and a [journal](storage.md) | [Reminder](../examples/supervision) |
| Overlap operation callbacks within a run | [Concurrent executor](executor.md) | [Bounded worker pool](../integration/executor) |
| Run a checked release on a separate worker | [Finite admission](remote-admission.md) | [Checked worker](../integration/checkedagent) |
| Hold a lock or coordinate child runs remotely | [Lease scheduling](remote-scheduling.md) and [ownership](remote-coordination.md) | [Coordinated worker](../integration/remotecoordination) |
| Overlap remote tasks | [Concurrent agent](remote-parallel.md) | [Joins and races](../integration/remoteparallel) |
| Host a worker separately from the service | [Agent](agent.md), [authenticated transport](transport.md) and dispatcher | [Loopback host](../integration/agent) |
| Inspect a retained history without execution authority | [Read-only audit](audit.md) | [Checkpoint and suffix](../integration/audit) |

## Package names

The SDK owns `plasmaflow`. Every other library and adapter uses a name under `plasmaflow.`. An application can define `client` and `types` and still call `plasmaflow.client.cancel` with a `plasmaflow.types.Fence`. The short directory name, such as `packages/client`, does not determine the name your code uses.

Each row links to its manifest and uses the name to put in a `Dep` declaration. The tables show ordinary direct dependencies. The [policy](../tools/boundaries/policy.blood) also lists test dependencies and capability grants.

## Host permissions

The SDK, client and server need no host capabilities. The executor, agent, checked agent and callbacks each need `Scheduler`.

- Both network adapters require `Clock`, `Net`, `Random` and `Scheduler`. TLS also requires `Fs`, even with trust roots in memory.
- The SQL adapter needs `Clock`. Only a host that opens a database selects `sql.sqlite` or `sql.pg`.

Run `blood pkg add` with `--json` to review missing permissions. Set `Dep.caps` for direct dependencies and add a `Grant` for each transitive dependency that needs access. See the [host installation test](../.github/workflows/ci.yml).

## Authoring and replay

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow`](../packages/sdk/package.blood) | Typed requests, scoped workflow context and decoding of recorded replies | `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.inbox`, `plasmaflow.interrun`, `plasmaflow.parallel`, `plasmaflow.reports`, `plasmaflow.runtime` |
| [`plasmaflow.definition`](../packages/definition/package.blood) | Named actions, recovery policies, failure identities, replies and decisions | `plasmaflow.codec`, `plasmaflow.inbox`, `plasmaflow.reports` |
| [`plasmaflow.history`](../packages/history/package.blood) | Ordered replay entries, active prefixes, failure evidence and projection | `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.reports` |
| [`plasmaflow.runtime`](../packages/runtime/package.blood) | A borrowed replay cursor that refuses divergent or unread history | `plasmaflow.definition`, `plasmaflow.history` |
| [`plasmaflow.activation`](../packages/activation/package.blood) | A worker snapshot, proposal, linear execution permit and observation | `plasmaflow.definition`, `plasmaflow.effects`, `plasmaflow.types`, `plasmaflow.history` |
| [`plasmaflow.worker`](../packages/worker/package.blood) | Activating code against a snapshot, dispatching a fresh permit and reconciling uncertainty | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.runtime` |
| [`plasmaflow.reports`](../packages/reports/package.blood) | Scoped report revisions, explanations and immutable artifact references | None |
| [`plasmaflow.extensions`](../packages/extensions/package.blood) | Host interfaces for participants, workspaces, jobs and work items | `plasmaflow.reports` |
| [`plasmaflow.testing`](../packages/testing/package.blood) | Virtual time and a bounded local rehearsal | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.local`, `plasmaflow.engine` |
| [`plasmaflow.scenarios`](../packages/scenarios/package.blood) | Scripted outcomes, replay and comparison of observed decisions | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.history`, `plasmaflow.inbox`, `plasmaflow.interrun`, `plasmaflow.parallel`, `plasmaflow.reports`, `plasmaflow.worker` |

## Control and admission

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow.types`](../packages/types/package.blood) | Run identity and the program, epoch and revision fence | None |
| [`plasmaflow.api`](../packages/api/package.blood) | Start, inspection and control messages, limits, clock and gateway interfaces | `plasmaflow.definition`, `plasmaflow.inbox`, `plasmaflow.types` |
| [`plasmaflow.client`](../packages/client/package.blood) | Launch, lookup and creation of commands bound to an expected revision | `plasmaflow.api`, `plasmaflow.inbox`, `plasmaflow.types` |
| [`plasmaflow.certify`](../packages/certify/package.blood) | Reachable worker decisions, finite resource bounds, safety rules, progress and witnesses | `plasmaflow`, `plasmaflow.api`, `plasmaflow.definition`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.history`, `plasmaflow.store`, `plasmaflow.worker` |
| [`plasmaflow.catalog`](../packages/catalog/package.blood) | Author documents, immutable releases, input normalization, checked admission and pin reconstruction | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.certify`, `plasmaflow.codec`, `plasmaflow.durable`, `plasmaflow.runner`, `plasmaflow.store`, `plasmaflow.triggers`, `plasmaflow.worker` |
| [`plasmaflow.placement`](../packages/placement/package.blood) | Live worker authorization for the selected release and its requirements | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.catalog`, `plasmaflow.definition`, `plasmaflow.dispatch`, `plasmaflow.runner` |
| [`plasmaflow.triggers`](../packages/triggers/package.blood) | Event and schedule evaluation, input mapping and overlap decisions | `plasmaflow.api`, `plasmaflow.codec` |

## Engine and recovery

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow.codec`](../packages/codec/package.blood) | Bounded JSON, authored defaults, canonical frames and duplicate key checks | None |
| [`plasmaflow.effects`](../packages/effects/package.blood) | Classifying operation evidence under retry and cancellation policy | None |
| [`plasmaflow.scheduler`](../packages/scheduler/package.blood) | Deadline arithmetic and due checks | None |
| [`plasmaflow.leases`](../packages/leases/package.blood) | Worker claim, renewal, expiry and release | None |
| [`plasmaflow.inbox`](../packages/inbox/package.blood) | Signals, approvals, participant sessions, messages and news | `plasmaflow.codec` |
| [`plasmaflow.operations`](../packages/operations/package.blood) | Execution-local state, decisions, receipts, retained requests, polls and waits | `plasmaflow.activation`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.history`, `plasmaflow.scheduler`, `plasmaflow.types` |
| [`plasmaflow.parallel`](../packages/parallel/package.blood) | Task handles, reservations, races, bounded starts, ordered joins and cancellation | `plasmaflow.codec`, `plasmaflow.definition` |
| [`plasmaflow.interrun`](../packages/interrun/package.blood) | Typed lock, subject and child requests and replies | `plasmaflow.api` |
| [`plasmaflow.engine`](../packages/engine/package.blood) | Prepare one legal transition, then install the committed state | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.history`, `plasmaflow.inbox`, `plasmaflow.interrun`, `plasmaflow.leases`, `plasmaflow.operations`, `plasmaflow.parallel`, `plasmaflow.scheduler`, `plasmaflow.store`, `plasmaflow.types` |
| [`plasmaflow.store`](../packages/store/package.blood) | Conditional journal, receipt and ordered due-queue contracts | `plasmaflow.types` |
| [`plasmaflow.durable`](../packages/durable/package.blood) | Canonical event frames, session lifetime, recovery, deduplication and commit outcomes | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.engine`, `plasmaflow.history`, `plasmaflow.inbox`, `plasmaflow.leases`, `plasmaflow.operations`, `plasmaflow.parallel`, `plasmaflow.store`, `plasmaflow.types` |
| [`plasmaflow.memory`](../packages/memory/package.blood) | Atomic process-local journal and queue | `plasmaflow.store`, `plasmaflow.types` |
| [`plasmaflow.sql`](../adapters/sql/package.blood) | Transactional journal, paged reads, immutable receipts and due index | `plasmaflow.store`, `plasmaflow.types`, `sql` |
| [`plasmaflow.audit`](../packages/audit/package.blood) | Pinned read-only checkpoints, suffix verification and lineage-aware inspection | `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.durable`, `plasmaflow.history`, `plasmaflow.reports`, `plasmaflow.store`, `plasmaflow.types` |

## Shared execution and embedded hosts

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow.local`](../packages/local/package.blood) | One in-process activation and its immediate operation responses | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.engine`, `plasmaflow.worker` |
| [`plasmaflow.coordination`](../packages/coordination/package.blood) | Coordinator stream, FIFO locks, child ownership, subjects and launch intents | `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.durable`, `plasmaflow.store`, `plasmaflow.triggers`, `plasmaflow.types` |
| [`plasmaflow.bridge`](../packages/bridge/package.blood) | Idempotent handoff between a run and the coordinator stream | `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.coordination`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.interrun`, `plasmaflow.store`, `plasmaflow.types` |
| [`plasmaflow.operationhost`](../packages/operationhost/package.blood) | Binding operation context access to the authorized durable execution | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.durable`, `plasmaflow.operations`, `plasmaflow.store` |
| [`plasmaflow.runner`](../packages/runner/package.blood) | Bounded durable activations, dispatch, recovery, coordination and claim reporting | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.bridge`, `plasmaflow.codec`, `plasmaflow.coordination`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.operations`, `plasmaflow.parallel`, `plasmaflow.store`, `plasmaflow.worker` |
| [`plasmaflow.callbacks`](../packages/callbacks/package.blood) | Bounded native callbacks, linear permits, completion tickets and scoped shutdown | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.worker` |
| [`plasmaflow.executor`](../packages/executor/package.blood) | Scoped native tasks with one journal writer and bounded callback concurrency | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.callbacks`, `plasmaflow.coordination`, `plasmaflow.durable`, `plasmaflow.runner`, `plasmaflow.store`, `plasmaflow.worker` |
| [`plasmaflow.supervisor`](../packages/supervisor/package.blood) | Fair selection of due work, expired locks and outstanding coordinator intents | `plasmaflow`, `plasmaflow.api`, `plasmaflow.catalog`, `plasmaflow.codec`, `plasmaflow.coordination`, `plasmaflow.durable`, `plasmaflow.placement`, `plasmaflow.runner`, `plasmaflow.store`, `plasmaflow.worker` |
| [`plasmaflow.resolution`](../packages/resolution/package.blood) | Authenticated resolution of an uncertain send using external evidence | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.store`, `plasmaflow.types` |
| [`plasmaflow.lineage`](../packages/lineage/package.blood) | An independently authorized retry of a causally failed operation | `plasmaflow.api`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.store` |

## Service hosts

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow.wire`](../packages/wire/package.blood) | [Canonical, size-limited control frames](control-frames.md) for a selected in-process run | `plasmaflow.api`, `plasmaflow.codec` |
| [`plasmaflow.server`](../packages/server/package.blood) | Route authenticated calls to one journal owner and decode control frames for an authorized run | `plasmaflow.api`, `plasmaflow.engine`, `plasmaflow.transport`, `plasmaflow.wire` |
| [`plasmaflow.transport`](../packages/transport/package.blood) | Authenticated client and worker calls over finite byte streams | `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.inbox` |
| [`plasmaflow.network`](../adapters/network/package.blood) | Listener lifetime, socket readiness, shared deadlines and authenticated RPC admission | `plasmaflow.api`, `plasmaflow.transport` |
| [`plasmaflow.loopback`](../adapters/transport/package.blood) | Loopback-only TCP client, worker and listener | `plasmaflow.api`, `plasmaflow.network`, `plasmaflow.transport` |
| [`plasmaflow.tls`](../adapters/tls/package.blood) | Encrypted channels, trusted peer identity and TLS stream lifetime | `plasmaflow.api`, `plasmaflow.network`, `plasmaflow.transport`, `tls`, `tls.io` |
| [`plasmaflow.tasks`](../packages/tasks/package.blood) | Worker protocol, execution references, pages and lease requests | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.history`, `plasmaflow.leases`, `plasmaflow.store`, `plasmaflow.transport`, `plasmaflow.types` |
| [`plasmaflow.dispatch`](../packages/dispatch/package.blood) | Authorize worker messages, check operation policies and commit against the journal | `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.bridge`, `plasmaflow.codec`, `plasmaflow.coordination`, `plasmaflow.definition`, `plasmaflow.durable`, `plasmaflow.engine`, `plasmaflow.history`, `plasmaflow.interrun`, `plasmaflow.operations`, `plasmaflow.parallel`, `plasmaflow.store`, `plasmaflow.tasks`, `plasmaflow.transport`, `plasmaflow.types` |
| [`plasmaflow.agent`](../packages/agent/package.blood) | Lease, replay, submit decisions, execute fresh operations and reconcile after a lost reply | `plasmaflow`, `plasmaflow.activation`, `plasmaflow.api`, `plasmaflow.callbacks`, `plasmaflow.codec`, `plasmaflow.definition`, `plasmaflow.history`, `plasmaflow.inbox`, `plasmaflow.leases`, `plasmaflow.store`, `plasmaflow.tasks`, `plasmaflow.transport`, `plasmaflow.types`, `plasmaflow.worker` |
| [`plasmaflow.checkedagent`](../packages/checkedagent/package.blood) | Restore a finite admission and check the allowed branch before remote dispatch or lookup | `plasmaflow.activation`, `plasmaflow.agent`, `plasmaflow.api`, `plasmaflow.catalog`, `plasmaflow.placement`, `plasmaflow.store`, `plasmaflow.tasks`, `plasmaflow.transport`, `plasmaflow.worker` |

## Tools, checks and examples

The linked manifests separate build and test dependencies. Only the executable host grants ambient capabilities to its layers. The shared recovery contracts run on a journal supplied by their caller.

| Package | Purpose | Direct capabilities |
| :--- | :--- | :--- |
| [`plasmaflow.cli`](../tools/plasmaflow/package.blood) | Check author properties, replay traces, compare releases and export regression cases | Env, Fs, Stdio |
| [`onboarding`](../examples/onboarding/package.blood) | Rehearse the onboarding workflow | Stdio |
| [`publication`](../examples/publication/package.blood) | Pin a draft revision, wait for a reviewer and recover a lost publication reply | Stdio |
| [`mirrors`](../examples/mirrors/package.blood) | Race two uploads, join the results and publish a complete manifest | Stdio |
| [`supervisiondemo`](../examples/supervision/package.blood) | Drive a durable callback through an absolute deadline | Stdio |
| [`testidentity`](../integration/testidentity/package.blood) | Generate one-hour certificates for isolated examples and checks | Fs |
| [`distribution`](../examples/distributed/package.blood) | Run a SQLite host, client and two workers in separate processes | Clock, Env, Fs, Net, Process, Random, Scheduler, Stdio |
| [`plasmaflow.proofs`](../verification/package.blood) | Protocol models and implementation refinements | None |
| [`suites`](../tests/package.blood) | Cross-package lifecycle and protocol tests | None |
| [`performance`](../benchmarks/package.blood) | Decision, allocation and replay workloads | None |
| [`boundaries`](../tools/boundaries/package.blood) | Compare package manifests and compiler edges with the reviewed policy | Process, Fs, Stdio |
| [`costs`](../tools/costs/package.blood) | Check benchmark allocations, heap bytes and buffer copies | Env, Fs, Stdio |
| [`measure`](../tools/measure/package.blood) | Time checks, proofs and tests with cached verdicts disabled | Env, Process, Stdio |
| [`profiles`](../integration/profiles/package.blood) | Run the shared behavior suite and [store refinement](store-refinement.md) in disjoint journal namespaces | None |
| [`recovery`](../integration/recovery/package.blood) | Replace an owner during a call, timer and signal | None |
| [`journalfaults`](../integration/journalfaults/package.blood) | Interrupt a journal, exit a test process at a selected revision or race a competing writer | None |
| [`catalogcheck`](../integration/catalog/package.blood) | Restore admission pins, recover approved requests and enforce hosted grants | None |
| [`operationcheck`](../integration/operationcheck/package.blood) | Resume durable operations, receipts and deferrals | None |
| [`settlementcheck`](../integration/settlement/package.blood) | Distinguish typed failure, exhaustion, backoff and cancellation | None |
| [`resolutioncheck`](../integration/resolution/package.blood) | Require exact evidence and preserve a sibling’s deferred wake | None |
| [`lineagecheck`](../integration/lineage/package.blood) | Reopen an eligible failure and retain its earlier results | None |
| [`fanoutcheck`](../integration/fanout/package.blood) | Race, join and reconcile independent claims | None |
| [`fanoutproof`](../integration/fanoutproof/package.blood) | Check batch recovery and progress across a pause or handoff | None |
| [`coordinationcheck`](../integration/coordination/package.blood) | Recover coordinator state, leases, capacity and delivery intents | None |
| [`relationscheck`](../integration/relations/package.blood) | Recover real child runs and lock obligations across journals | None |
| [`supervisioncheck`](../integration/supervision/package.blood) | Schedule checked and callback workflows across restarts | None |
| [`dispatchcheck`](../integration/dispatch/package.blood) | Reject stale, incompatible or unauthorized worker commands | None |
| [`auditcheck`](../integration/audit/package.blood) | Recover checkpoints and isolate report ownership across retries | None |
| [`memorycheck`](../integration/memory/package.blood) | Reopen the shared suite against the in-memory journal | Stdio |
| [`conformance`](../integration/conformance/package.blood) | Common SQL contract and acknowledged-write benchmark | Clock |
| [`crash`](../integration/crash/package.blood) | Interrupt a process at write and provider boundaries | Clock, Env, Process, Scheduler, Stdio |
| [`sqlitecheck`](../integration/sqlite/package.blood) | Reopen a temporary SQLite file and run the interruption matrix | Clock, Env, Fs, Process, Random, Scheduler, Stdio |
| [`replicas`](../integration/replicas/package.blood) | Recover calls, parallel races and owned children across two live TLS hosts | Clock, Env, Fs, Net, Process, Random, Scheduler, Stdio |
| [`pgcheck`](../integration/postgres/package.blood) | Reconnect PostgreSQL pools and run the interruption matrix | Clock, Env, Fs, Net, Process, Random, Scheduler, Stdio |
| [`powercut`](../integration/powercut/package.blood) | Simulate persistent writes, interrupted transactions and queue migration | Clock, Env, Fs, Random, Stdio |
| [`contention`](../integration/contention/package.blood) | Compete across writer processes and page the resulting queue | Clock, Env, Fs, Net, Process, Random, Stdio |
| [`historybench`](../integration/historybench/package.blood) | Measure replay, storage growth, reopen and indexed scans | Clock, Env, Fs, Net, Random, Stdio |
| [`authorproof`](../integration/authorproof/package.blood) | Compare author diagnostics and worker replay with an independent breadth-first search | None |
| [`handoffproof`](../integration/handoffproof/package.blood) | Compare handoff, restart and delayed provider effects with the leased worker model | Scheduler |
| [`relationsproof`](../integration/relationsproof/package.blood) | Check child ownership against a live memory journal | None |
| [`executorcheck`](../integration/executor/package.blood) | Exercise concurrent native callbacks, cancellation and ownership changes | Scheduler |
| [`transportcheck`](../integration/transport/package.blood) | Exercise loopback authentication, framing, deadlines and shutdown | Clock, Net, Random, Scheduler, Stdio |
| [`tlscheck`](../integration/tls/package.blood) | Check TLS admission, cancellation, certificate identity, worker roles and bounded shutdown | Clock, Fs, Net, Random, Scheduler, Stdio |
| [`ingresscheck`](../integration/ingress/package.blood) | Exercise simultaneous clients, stalled peers and shutdown on both listeners | Clock, Fs, Net, Random, Scheduler, Stdio |
| [`networkbench`](../integration/networkbench/package.blood) | Measure single and paired authenticated worker calls on both adapters | Clock, Env, Fs, Net, Random, Scheduler, Stdio |
| [`agentcheck`](../integration/agent/package.blood) | Recover remote calls and retry wakes over authenticated connections | Clock, Net, Random, Scheduler, Stdio |
| [`remotecoordinationcheck`](../integration/remotecoordination/package.blood) | Exercise lock and child authority across live worker replacement and cancellation | Clock, Scheduler, Stdio |
| [`checkedagentcheck`](../integration/checkedagent/package.blood) | Check finite admission and recovery on authenticated connections | Clock, Net, Random, Scheduler, Stdio |
| [`remoteturncheck`](../integration/remoteturns/package.blood) | Check [fair remote scheduling](remote-scheduling.md), recovery and queue page costs | Clock, Scheduler, Stdio |
| [`remoteparallel`](../integration/remoteparallel/package.blood) | Check claimed callbacks, overlap, ordered joins, recovery and handoff | Scheduler, Stdio |
| [`dispatchcachecheck`](../integration/dispatchcache/package.blood) | Check output equality and measure cached and cold dispatch | Clock, Stdio |

## Enforcement

Only the repository root owns `workspace.blood`. Use a descriptive filename for package code so tools can distinguish it from a workspace manifest.

```sh
blood run boundaries.main --frozen
```

1. The workspace resolver rejects dependency cycles. [The policy](../tools/boundaries/policy.blood) lists packages in topological order, with locked external leaves. Every internal dependency, including a test dependency, must appear earlier. A cycle would require an index strictly smaller than itself.
2. The checker enumerates package manifests in the checkout and compares their locations, names, normal and test dependencies, direct host capabilities and FFI flag against the policy. Unlisted packages fail.
3. `blood map --deps --json` supplies the actual compiled module edges. Each module counts toward its nearest declared package root, including subdirectories of locked dependencies. The checker rejects truncated reports, unknown workspace modules and unused ordinary dependencies. The compiler omits test-only batches from this report. Their declarations are checked separately, and test builds check that they resolve.
4. [Negative tests](../tools/boundaries/rules_tests.blood) cover missing library prefixes, cycles, self-dependencies and undeclared authority. [Compiler graph tests](../tools/boundaries/compiler_tests.blood) cover nested imports, neighboring path prefixes and unknown modules. Changes to package boundaries require reviewing the policy alongside the manifest.

Every workspace package declares `caps` explicitly, even when the list is empty. Tests get no extra host permissions. The [source check](../tools/boundaries/grants.blood) uses Blood’s `syntax` lexer to distinguish these fields from comments and grants inside dependencies.

The policy covers this workspace and direct locked dependency roots. First-party packages may have internal module cycles. Those are outside the workspace package graph. Capability declarations restrict available host layers. They do not prove that arbitrary application code is deterministic.
