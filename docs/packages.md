# Package boundaries

The SDK is named `plasmaflow`. The other library packages use the prefix `plasmaflow.`. Package names below link directly to each manifest. The tables list **direct** dependencies. The compiler resolves transitive dependencies.

[Architecture](architecture.md) · [Policy](../tools/boundaries/policy.blood) · [Enforcement](#enforcement)

## Application and worker

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`plasmaflow`](../packages/sdk/package.blood) | Typed operation declarations, result codecs and the workflow context | definition, runtime |
| [`client`](../packages/client/package.blood) | Constructing control requests | api, types |
| [`api`](../packages/api/package.blood) | Public control messages and status | types |
| [`activation`](../packages/activation/package.blood) | Worker snapshot, proposal, linear permit and observation | definition, history, types |
| [`runtime`](../packages/runtime/package.blood) | Cursor over one borrowed history, first undecided step, replay refusal | definition, history |
| [`worker`](../packages/worker/package.blood) | Calling a workflow and consuming a fresh execution permission | activation, plasmaflow, runtime |

The SDK uses the pure replay library. The client can be used without the SDK, worker, engine, journal or SQL. A runner owns worker lifetimes and operation services at the application boundary. It is a deployment role, so there is no second execution implementation in a runner package.

## Decision and persistence

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`codec`](../packages/codec/package.blood) | Bounded JSON documents, exact typed encodings and duplicate key checks | None |
| [`types`](../packages/types/package.blood) | Run, program, revision and lease identity | None |
| [`definition`](../packages/definition/package.blood) | Step identity, delay units, policy, replies and decisions | None |
| [`history`](../packages/history/package.blood) | Append-only result prefix and borrowed entries | definition |
| [`effects`](../packages/effects/package.blood) | Resolution from evidence, cancellation intent and retry eligibility | None |
| [`scheduler`](../packages/scheduler/package.blood) | Deadline arithmetic and due checks | None |
| [`store`](../packages/store/package.blood) | Conditional write, commit outcomes and counter overflow | types |
| [`engine`](../packages/engine/package.blood) | Run lifecycle and validation of proposed transitions | activation, api, definition, effects, history, scheduler, store, types |
| [`durable`](../packages/durable/package.blood) | Versioned frames, admission, conditional journal writes and checked state reconstruction | activation, api, codec, definition, engine, store, types |
| [`memory`](../packages/memory/package.blood) | Atomic in-process implementation of the journal port | store, types |
| [`plasmaflow.sql`](../adapters/sql/package.blood) | Transactional event journal and immutable receipts | store, types, first-party `sql` |

The engine and SQL adapter both consume the store contract. The SQL implementation does not need workflow types. Only a host that opens an actual database selects `sql.sqlite` or `sql.pg`.

## Hosting

| Package | Owns | Direct dependencies |
| :--- | :--- | :--- |
| [`local`](../packages/local/package.blood) | One in-process activation, dispatch and response loop | activation, engine, plasmaflow, worker |
| [`wire`](../packages/wire/package.blood) | Versioned control envelopes and byte limit | api |
| [`server`](../packages/server/package.blood) | Control ingress, distinct frame and engine errors | api, engine, wire |
| [`testing`](../packages/testing/package.blood) | Repeatable rehearsals, activation budget and virtual time | activation, api, engine, local, plasmaflow |

The hosting packages currently have no ambient host permissions. A future listener, real clock or supervisor will receive capabilities at a separate executable boundary. A worker does not need a connection string.

## Verification, benchmarks and fixtures

| Member | Job | Authority |
| :--- | :--- | :--- |
| [`plasmaflow.proofs`](../verification/package.blood) | Models and implementation checks using the first-party `verify` test dependency | None |
| [`suites`](../tests/package.blood) | Cross-package lifecycle and protocol tests | None |
| [`performance`](../benchmarks/package.blood) | Native decision and replay workloads | None |
| [`onboarding`](../examples/onboarding/package.blood) | Runnable SDK example | Standard I/O |
| [`boundaries`](../tools/boundaries/package.blood) | Inspect resolved manifests and compiler edges | Filesystem, processes and standard I/O |
| [`measure`](../tools/measure/package.blood) | Time checks, proof runs and full tests with cached verdicts disabled | Environment, processes and standard I/O |
| [`recovery`](../integration/recovery/package.blood) | Workflow ownership replacement contract on a supplied journal | None |
| [`memorycheck`](../integration/memory/package.blood) | Run the recovery contract against memory | None |
| [`conformance`](../integration/conformance/package.blood) | Common contract and benchmark operating on a provided `sql.Db` | Clock, as required by `sql` |
| [`sqlitecheck`](../integration/sqlite/package.blood) | Own and reopen a temporary SQLite file | Clock, environment, filesystem, randomness and standard I/O |
| [`pgcheck`](../integration/postgres/package.blood) | Own and reopen a PostgreSQL connection pool for the test database | Same as SQLite, plus network |

## Enforcement

```sh
blood run boundaries.main --frozen
```

1. The workspace resolver rejects dependency cycles. [The policy](../tools/boundaries/policy.blood) lists packages in topological order, with locked external leaves. Every internal dependency, including a test dependency, must appear earlier. A cycle would require an index strictly smaller than itself.
2. The checker enumerates package manifests in the checkout and compares their locations, names, normal and test dependencies, direct host capabilities and FFI flag against the policy. Unlisted packages fail.
3. `blood map --deps --json` supplies the actual compiled module edges. The checker rejects truncated reports and requires all ordinary dependencies to be used. The compiler omits test-only batches from this report. Their declarations are checked separately, and test builds check that they resolve.
4. [Negative tests](../tools/boundaries/rules_tests.blood) cover cycles, self-dependencies and undeclared authority. Changes to package boundaries require reviewing the policy alongside the manifest.

The policy covers this workspace and direct locked dependency roots. First-party packages may have internal module cycles. Those are outside the workspace package graph. Capability declarations restrict available host layers. They do not prove that arbitrary application code is deterministic.
