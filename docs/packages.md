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

The tables link to the manifests. Library names omit the `plasmaflow.` prefix except for the SDK and the SQL adapter. The dependency columns show ordinary direct dependencies. The [policy](../tools/boundaries/policy.blood) also lists test edges and capability grants.

The SQL adapter depends on the first-party `sql` package. Only a host that opens a database selects `sql.sqlite` or `sql.pg`. The client and the remote agent do not need a database connection. Both network adapters take socket, clock and randomness services from the host. The TLS adapter also accepts a TLS provider. Blood requires the Fs and Net grants on the pinned TLS dependencies, even when the caller provides explicit trust roots in memory.

## Authoring and replay

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow`](../packages/sdk/package.blood) | Typed requests, scoped workflow context and decoding of recorded replies | api, codec, definition, inbox, interrun, parallel, reports, runtime |
| [`definition`](../packages/definition/package.blood) | Named actions, recovery policies, failure identities, replies and decisions | codec, inbox, reports |
| [`history`](../packages/history/package.blood) | Ordered replay entries, active prefixes, failure evidence and projection | codec, definition, reports |
| [`runtime`](../packages/runtime/package.blood) | A borrowed replay cursor that refuses divergent or unread history | definition, history |
| [`activation`](../packages/activation/package.blood) | A worker snapshot, proposal, linear execution permit and observation | definition, types, history |
| [`worker`](../packages/worker/package.blood) | Activating code against a snapshot, dispatching a fresh permit and reconciling uncertainty | plasmaflow, activation, runtime |
| [`reports`](../packages/reports/package.blood) | Scoped report revisions, explanations and immutable artifact references | None |
| [`extensions`](../packages/extensions/package.blood) | Host interfaces for participants, workspaces, jobs and work items | reports |
| [`testing`](../packages/testing/package.blood) | Virtual time and a bounded local rehearsal | plasmaflow, activation, api, local, engine |
| [`scenarios`](../packages/scenarios/package.blood) | Scripted outcomes, replay and comparison of observed decisions | plasmaflow, activation, api, codec, definition, durable, engine, history, inbox, interrun, parallel, reports, worker |

## Control and admission

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`types`](../packages/types/package.blood) | Run identity and the program, epoch and revision fence | None |
| [`api`](../packages/api/package.blood) | Start, inspection and control messages, limits, clock and gateway interfaces | definition, inbox, types |
| [`client`](../packages/client/package.blood) | Launch, lookup and creation of commands bound to an expected revision | api, inbox, types |
| [`certify`](../packages/certify/package.blood) | Reachable worker decisions, finite resource bounds, safety rules, progress and witnesses | plasmaflow, api, definition, durable, engine, history, store, worker |
| [`catalog`](../packages/catalog/package.blood) | Author documents, immutable releases, input normalization, checked admission and pin reconstruction | plasmaflow, activation, api, certify, codec, durable, runner, store, triggers, worker |
| [`placement`](../packages/placement/package.blood) | Live worker authorization for the selected release and its requirements | activation, api, catalog, definition, dispatch, runner |
| [`triggers`](../packages/triggers/package.blood) | Event and schedule evaluation, input mapping and overlap decisions | api, codec |

## Engine and recovery

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`codec`](../packages/codec/package.blood) | Bounded JSON, authored defaults, canonical frames and duplicate key checks | None |
| [`effects`](../packages/effects/package.blood) | Classifying operation evidence under retry and cancellation policy | None |
| [`scheduler`](../packages/scheduler/package.blood) | Deadline arithmetic and due checks | None |
| [`leases`](../packages/leases/package.blood) | Worker claim, renewal, expiry and release | None |
| [`inbox`](../packages/inbox/package.blood) | Signals, approvals, participant sessions, messages and news | codec |
| [`operations`](../packages/operations/package.blood) | Execution-local state, decisions, receipts, retained requests, polls and waits | activation, codec, definition, history, scheduler, types |
| [`parallel`](../packages/parallel/package.blood) | Task handles, reservations, races, bounded starts, ordered joins and cancellation | codec, definition |
| [`interrun`](../packages/interrun/package.blood) | Typed lock, subject and child requests and replies | api |
| [`engine`](../packages/engine/package.blood) | Prepare one legal transition, then install the committed state | activation, api, codec, definition, effects, history, inbox, interrun, leases, operations, parallel, scheduler, store, types |
| [`store`](../packages/store/package.blood) | Conditional journal, receipt and ordered due-queue contracts | types |
| [`durable`](../packages/durable/package.blood) | Canonical event frames, session lifetime, recovery, deduplication and commit outcomes | activation, api, codec, definition, engine, history, inbox, leases, operations, parallel, store, types |
| [`memory`](../packages/memory/package.blood) | Atomic process-local journal and queue | store, types |
| [`plasmaflow.sql`](../adapters/sql/package.blood) | Transactional journal, paged reads, immutable receipts and due index | store, types, external `sql` |
| [`audit`](../packages/audit/package.blood) | Pinned read-only checkpoints, suffix verification and lineage-aware inspection | api, codec, definition, durable, history, reports, store, types |

## Shared execution and embedded hosts

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`local`](../packages/local/package.blood) | One in-process activation and its immediate operation responses | plasmaflow, activation, engine, worker |
| [`coordination`](../packages/coordination/package.blood) | Coordinator stream, FIFO locks, child ownership, subjects and launch intents | api, codec, durable, store, triggers, types |
| [`bridge`](../packages/bridge/package.blood) | Idempotent handoff between a run and the coordinator stream | api, codec, coordination, durable, engine, interrun, store, types |
| [`operationhost`](../packages/operationhost/package.blood) | Binding operation context access to the authorized durable execution | activation, api, durable, operations, store |
| [`runner`](../packages/runner/package.blood) | Bounded durable activations, dispatch, recovery, coordination and claim reporting | plasmaflow, activation, api, bridge, codec, coordination, durable, engine, operations, parallel, store, worker |
| [`callbacks`](../packages/callbacks/package.blood) | Bounded native callbacks, linear permits, completion tickets and scoped shutdown | activation, api, worker |
| [`executor`](../packages/executor/package.blood) | Scoped native tasks with one journal writer and bounded callback concurrency | plasmaflow, activation, api, callbacks, coordination, durable, runner, store, worker |
| [`supervisor`](../packages/supervisor/package.blood) | Fair selection of due work, expired locks and outstanding coordinator intents | plasmaflow, api, catalog, codec, coordination, durable, placement, runner, store, worker |
| [`resolution`](../packages/resolution/package.blood) | Authenticated resolution of an uncertain send using external evidence | activation, api, durable, engine, store, types |
| [`lineage`](../packages/lineage/package.blood) | An independently authorized retry of a causally failed operation | api, durable, engine, store |

## Service hosts

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`wire`](../packages/wire/package.blood) | [Canonical, size-limited control frames](control-frames.md) for a selected in-process run | api, codec |
| [`server`](../packages/server/package.blood) | Route authenticated calls to one journal owner and decode control frames for an authorized run | api, engine, network, transport, wire |
| [`transport`](../packages/transport/package.blood) | Authenticated client and worker calls over finite byte streams | api, codec, inbox |
| [`network`](../adapters/network/package.blood) | Listener lifetime, socket readiness, shared deadlines and authenticated RPC admission | api, transport |
| [`loopback`](../adapters/transport/package.blood) | Loopback-only TCP client, worker and listener | api, network, transport |
| [`plasmaflow.tls`](../adapters/tls/package.blood) | Encrypted channels, trusted peer identity and TLS stream lifetime | api, network, transport, external `tls` and `tls.io` |
| [`tasks`](../packages/tasks/package.blood) | Worker protocol, execution references, pages and lease requests | activation, api, codec, definition, history, leases, store, transport, types |
| [`dispatch`](../packages/dispatch/package.blood) | Authorize worker messages, check operation policies and commit against the journal | activation, api, bridge, codec, coordination, definition, durable, engine, history, interrun, operations, parallel, store, tasks, transport, types |
| [`agent`](../packages/agent/package.blood) | Lease, replay, submit decisions, execute fresh operations and reconcile after a lost reply | plasmaflow, activation, api, callbacks, codec, definition, history, leases, store, tasks, transport, types, worker |
| [`checkedagent`](../packages/checkedagent/package.blood) | Restore a finite admission and check the allowed branch before remote dispatch or lookup | activation, agent, api, catalog, placement, store, tasks, transport, worker |

## Tools, checks and examples

The linked manifests separate build and test dependencies. Only the executable host grants ambient capabilities to its layers. The shared recovery contracts run on a journal supplied by their caller.

| Package | Purpose | Direct capabilities |
| :--- | :--- | :--- |
| [`plasmaflow.cli`](../tools/plasmaflow/package.blood) | Check author properties, replay traces, compare releases and export regression cases | Env, Fs, Stdio |
| [`onboarding`](../examples/onboarding/package.blood) | Rehearse the onboarding workflow | Stdio |
| [`supervisiondemo`](../examples/supervision/package.blood) | Drive a durable callback through an absolute deadline | Stdio |
| [`testidentity`](../examples/testidentity/package.blood) | Generate one-hour certificates for isolated examples and checks | Fs |
| [`distribution`](../examples/distributed/package.blood) | Run a SQLite host, client and two workers in separate processes | Clock, Env, Fs, Net, Process, Random, Scheduler, Stdio |
| [`plasmaflow.proofs`](../verification/package.blood) | Protocol models and implementation refinements | None |
| [`suites`](../tests/package.blood) | Cross-package lifecycle and protocol tests | None |
| [`performance`](../benchmarks/package.blood) | Decision, allocation and replay workloads | None |
| [`boundaries`](../tools/boundaries/package.blood) | Compare package manifests and compiler edges with the reviewed policy | Process, Fs, Stdio |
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
| [`coordinationcheck`](../integration/coordination/package.blood) | Recover coordinator state, leases, capacity and delivery intents | None |
| [`relationscheck`](../integration/relations/package.blood) | Recover real child runs and lock obligations across journals | None |
| [`supervisioncheck`](../integration/supervision/package.blood) | Schedule checked and callback workflows across restarts | None |
| [`dispatchcheck`](../integration/dispatch/package.blood) | Reject stale, incompatible or unauthorized worker commands | None |
| [`auditcheck`](../integration/audit/package.blood) | Recover checkpoints and isolate report ownership across retries | None |
| [`memorycheck`](../integration/memory/package.blood) | Reopen the shared suite against the in-memory journal | Stdio |
| [`conformance`](../integration/conformance/package.blood) | Common SQL contract and acknowledged-write benchmark | Clock |
| [`crash`](../integration/crash/package.blood) | Interrupt a process at write and provider boundaries | Clock, Env, Process, Stdio |
| [`sqlitecheck`](../integration/sqlite/package.blood) | Reopen a temporary SQLite file and run the interruption matrix | Process, Clock, Fs, Random, Stdio, Env |
| [`replicas`](../integration/replicas/package.blood) | Recover calls and children across TLS hosts with separate, attached and interrupted supervisors | Clock, Env, Fs, Net, Process, Random, Scheduler, Stdio |
| [`pgcheck`](../integration/postgres/package.blood) | Reconnect PostgreSQL pools and run the interruption matrix | Process, Clock, Fs, Random, Stdio, Net, Env |
| [`powercut`](../integration/powercut/package.blood) | Simulate persistent writes, interrupted transactions and queue migration | Clock, Env, Fs, Random, Stdio |
| [`contention`](../integration/contention/package.blood) | Compete across writer processes and page the resulting queue | Clock, Env, Fs, Net, Process, Random, Stdio |
| [`historybench`](../integration/historybench/package.blood) | Measure replay, storage growth, reopen and indexed scans | Clock, Env, Fs, Net, Random, Stdio |
| [`authorproof`](../integration/authorproof/package.blood) | Compare author diagnostics and worker replay with an independent breadth-first search | None |
| [`handoffproof`](../integration/handoffproof/package.blood) | Compare handoff, restart and delayed provider effects with the leased worker model | None |
| [`relationsproof`](../integration/relationsproof/package.blood) | Check child ownership against a live memory journal | None |
| [`executorcheck`](../integration/executor/package.blood) | Exercise concurrent native callbacks, cancellation and ownership changes | Scheduler |
| [`transportcheck`](../integration/transport/package.blood) | Exercise loopback authentication, framing, deadlines and shutdown | Clock, Net, Random, Scheduler, Stdio |
| [`tlscheck`](../integration/tls/package.blood) | Check TLS admission, cancellation, certificate identity, worker roles and bounded shutdown | Clock, Fs, Net, Random, Scheduler, Stdio |
| [`ingresscheck`](../integration/ingress/package.blood) | Exercise simultaneous clients, stalled peers and shutdown on both listeners | Clock, Fs, Net, Random, Scheduler, Stdio |
| [`networkbench`](../integration/networkbench/package.blood) | Measure single and paired authenticated worker calls on both adapters | Clock, Env, Fs, Net, Random, Scheduler, Stdio |
| [`agentcheck`](../integration/agent/package.blood) | Recover remote calls and retry wakes over authenticated connections | Clock, Net, Random, Scheduler, Stdio |
| [`remotecoordinationcheck`](../integration/remotecoordination/package.blood) | Exercise lock and child authority across live worker replacement and cancellation | Clock, Stdio |
| [`checkedagentcheck`](../integration/checkedagent/package.blood) | Check finite admission and recovery on authenticated connections | Clock, Net, Random, Scheduler, Stdio |
| [`remoteturncheck`](../integration/remoteturns/package.blood) | Check [fair remote scheduling](remote-scheduling.md), recovery and queue page costs | Clock, Stdio |
| [`remoteparallel`](../integration/remoteparallel/package.blood) | Check claimed callbacks, overlap, ordered joins, recovery and handoff | Scheduler, Stdio |
| [`dispatchcachecheck`](../integration/dispatchcache/package.blood) | Check output equality and measure cached and cold dispatch | Clock, Stdio |

## Enforcement

```sh
blood run boundaries.main --frozen
```

1. The workspace resolver rejects dependency cycles. [The policy](../tools/boundaries/policy.blood) lists packages in topological order, with locked external leaves. Every internal dependency, including a test dependency, must appear earlier. A cycle would require an index strictly smaller than itself.
2. The checker enumerates package manifests in the checkout and compares their locations, names, normal and test dependencies, direct host capabilities and FFI flag against the policy. Unlisted packages fail.
3. `blood map --deps --json` supplies the actual compiled module edges. Each module counts toward its nearest declared package root, including subdirectories of locked dependencies. The checker rejects truncated reports, unknown workspace modules and unused ordinary dependencies. The compiler omits test-only batches from this report. Their declarations are checked separately, and test builds check that they resolve.
4. [Negative tests](../tools/boundaries/rules_tests.blood) cover cycles, self-dependencies and undeclared authority. [Compiler graph tests](../tools/boundaries/compiler_tests.blood) cover nested imports, neighboring path prefixes and unknown modules. Changes to package boundaries require reviewing the policy alongside the manifest.

The policy covers this workspace and direct locked dependency roots. First-party packages may have internal module cycles. Those are outside the workspace package graph. Capability declarations restrict available host layers. They do not prove that arbitrary application code is deterministic.
