# Storage contract

[SQL adapter](../adapters/sql) · [Decision rules](../packages/store) · [Shared live suite](../integration/conformance) · [Recovery protocol](protocol.md)

SQLite and PostgreSQL implement the same journal operations through Blood's [`sql.Db` interface](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/sql/README.md). Select a driver at the composition boundary. The runtime has no database dependency.

| Property | SQLite | PostgreSQL |
| :--- | :--- | :--- |
| Typical deployment | Embedded host or single-host service | Multiple service instances sharing one store |
| Driver | [`sql.sqlite`](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/sql/sqlite/README.md) with [`bsqlite`](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/bsqlite/README.md) | [`sql.pg`](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/sql/pg/README.md) with [`pg`](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/pg/README.md) |
| Write serialization | Acquire the writer before reading the head | Lock the run row with `SELECT … FOR UPDATE` |
| Test setup | Temporary file, WAL, `synchronous = FULL` on both opens | Local test database with two successive connection pools |
| Current unit of atomicity | One run | One run |

The shared adapter, decision code and test programs are Blood. A PostgreSQL deployment requires an external PostgreSQL service. The [first-party PostgreSQL client](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/pg/README.md) documents limitations of the current crypto and TLS libraries. The integration executable uses the development crypto provider and disables TLS for a disposable local database. Keep it confined to that environment.

## Journal layout

```mermaid
erDiagram
    PF_RUNS ||--o{ PF_EVENTS : owns
    PF_RUNS {
        bigint run_id PK
        bigint program
        bigint revision
        bigint epoch
    }
    PF_EVENTS {
        bigint run_id PK, FK
        bigint revision PK
        bigint epoch
        bigint command_id
        bigint prior_epoch
        text event_data
        bigint wake_at
    }
```

`(run_id, revision)` orders committed facts. `(run_id, command_id)` is also unique. The event row doubles as the receipt and stores the optional absolute wake time. The head records the only current revision and epoch. The previous revision is one less than the event revision. Head and event update together.

The current profile uses one isolated namespace per database or schema, opaque UTF-8 event text usable in both engines, and nonnegative numbers representable by signed SQL `BIGINT`. Use canonical JSON to encode application data and escape embedded zero bytes. Reject counters or deadlines that exceed the storage range. The profile does not store a live execution permission.

### Parent binding

Ordinary starts and mutations keep their `pf1:` encoding. The first remote mutation that observes an owning parent uses [`pf1p:`](../packages/durable/frames.blood) instead. Its checksum covers both the parent handle and the entire mutation. They commit in one row. An older reader refuses this prefix. Upgrade **all** journal readers and writers before enabling remote children. A worker also needs [request format 2](agent.md#upgrade-both-ends-of-a-worker-connection).

The binding survives replay and belongs to the original command's identity. Changing or removing the parent on a duplicate returns `KeyReuse`. Repeating the binding in a later row is invalid. If discovery happens during ordinary work, the extra frame bytes also count against the administrative allowance. An administrative event already consumes its full size from that allowance. The [boundary tests](../packages/durable/adoption_tests.blood) cover exact budgets, damaged frames and conflicting receipts.

## Operations

| Function | Contract |
| :--- | :--- |
| `initialize` | Create both journal tables in a dedicated empty database or schema. Reopening does not erase state. Schema upgrades require a separate migration protocol. |
| `create` | Reserve a unique run ID at revision and epoch zero. A duplicate cannot overwrite a version pin. |
| `load` | Read the current fence, or return no run. |
| `commit` | Compare identity, revision and lease epoch. Append an event, save its receipt and optionally advance the lease epoch. |
| `read_after` | Read an ordered, limited suffix, strictly after the supplied revision. |

## Conditional append

1. Start a write transaction. SQLite uses an immediate write transaction. PostgreSQL locks the run head. Missing runs return `UnknownRun`.
2. Look up the command under that run. An identical prior request returns `Duplicate` with its original fence, even after later commits. Changed bytes, wake time, pin, revision or transfer intent under that key return `KeyReuse`.
3. For a fresh command, validate the fence and advance the counters with checked arithmetic. A refusal leaves the journal unchanged.
4. Update exactly one matching head and append exactly one corresponding event. Any SQL error invalidates the batch. Report a fresh result only after the outer commit succeeds.
5. On an uncertain acknowledgment, discard any transient authorization and resolve the same command key through a healthy connection. If the event committed, its prior receipt supplies the result. A duplicate cannot trigger a new dispatch.

A host may compose this operation inside a larger transaction. An inner success remains tentative until the owner commits the outer transaction. The common suite explicitly aborts an outer transaction after a nested append and checks both tables.

[SQLite isolation](https://sqlite.org/isolation.html) and [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html) differ. Row serialization is sufficient for the current single-run preconditions. Cross-run lock queues, subject uniqueness, capacity and parent-child arbitration need additional transactional constraints, deterministic lock order or serializable transactions with retry of the entire decision. Never retry a provider call inside a transaction retry loop.

## Run the contracts

```sh
blood pkg fetch
blood run sqlitecheck.main --release --frozen
blood run replicas.main --release --frozen
```

The SQLite executable owns and deletes its temporary directory. For PostgreSQL, supply the URL of a **disposable local database** in `PLASMAFLOW_TEST_POSTGRES`. The executable creates tables and inserts test data. It never drops an existing database or rewrites an existing run. This example starts a short-lived local PostgreSQL container on a dynamically assigned loopback port.

```sh
(
  set -eu
  export POSTGRES_PASSWORD="$(openssl rand -hex 18)"
  database="$(docker run --rm -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:16-alpine)"
  trap 'docker stop "$database" >/dev/null' EXIT
  until docker exec "$database" pg_isready -h 127.0.0.1 -U postgres >/dev/null
  do
    sleep 1
  done
  port="$(docker port "$database" 5432/tcp | cut -d: -f2)"
  export PLASMAFLOW_TEST_POSTGRES="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres?sslmode=disable"
  blood run pgcheck.main --release --frozen
  blood run replicas.main --release --frozen -- postgres
)
```

`sqlitecheck` and `pgcheck` use [one contract suite](../integration/conformance/contracts.blood). They exercise duplicate starts, duplicate writes, changed request identity, wrong program, stale revision, worker transfer, stale epoch, rollback, paged reads, receipt recovery and close/reopen. They also [measure committed writes](performance.md). Close/reopen tests do not establish power-loss safety, database failover behavior or arbitrary concurrent histories.

### Two active hosts

Use a dedicated database or schema for this exercise. Repeating a completed exercise is safe. If a run is interrupted, use a fresh namespace. Each listener checks for pending intents and lock deadlines at startup. Each supervisor verifies the expected work before dispatch. The checks assume no other writers.

The [replica exercise](../integration/replicas) starts two listeners in separate processes with distinct TLS identities, worker credentials, dispatch caches and database connections. The first clock stays fixed at the later of 1,000 ms and the last durable coordinator time. The second sees a 100 ms lease expire at its exact deadline. Both listeners remain up. Up to two network lanes on each host send authenticated calls to [one database owner](concurrent-ingress.md#keep-one-journal-owner).

Two transfers change the owner on either side of the final authorization check. A fresh worker reads the pending operation without a send grant.

| Replacement claims the run | First worker | Replacement worker |
| --- | --- | --- |
| Before the confirmation request | The old host refreshes its cached fence and refuses the stale send. | A definitive absence permits attempt two. |
| After the host accepts confirmation, before its reply reaches the worker | The worker sends once. Its later report is stale. | A lookup recovers the first receipt. |

The [provider](../integration/replicas/workflow.blood) counts each invocation. It reports absence only after the original worker has stopped and no asynchronous delivery remains. Each run must have one lookup, one effect, the expected attempt number, output `42` and no remaining queue entry. Both hosts must return the same terminal view for the second run.

Each backend runs three independent [parent and child](../integration/replicas/family.blood) scenarios. Each repeats the provider handoffs above. Each pair of hosts must produce exactly three provider effects across its four runs, even with the rejected stale attempts.

| Host policy | Point of takeover | Required outcome | TLS replies |
| --- | --- | --- | ---: |
| [Separate supervisors](../integration/replicas/supervisor.blood) | The first worker has claimed both runs. | Fresh processes launch the child, observe without launch grants and replay the result. Both runs finish at epoch 2. | 54 |
| [Attached driver](../integration/replicas/service.blood) | The first worker has saved the parent's request but has yet to launch the child. | The second listener discovers the intent, launches and observes the child between ordinary worker calls. The parent finishes at epoch 2, the child at epoch 1. | 52 |
| [Interrupted supervisors](../integration/replicas/interrupt.blood) | Four supervisor processes exit at exact commit boundaries. The first worker then loses both leases. | The replacement verifies the saved launch and recovers the completed result. Both runs finish at epoch 2. | 54 |

In the attached exercise the second driver waits for its first authenticated call, the takeover poll. The first worker has already saved its join. This barrier prevents the two fixed test clocks from advancing the same coordinator concurrently.

The interrupted exercise exits after authorization, admission, recovery of the launch acknowledgment and observation of the completed child. The first restart has no grant or child row. It must leave the launch pending. A new process restores permission to start the child and exits as soon as the start commits. Recovery then reads the immutable admission with no grant. A [journal fault](../integration/journalfaults/interrupt.blood) would reject even a duplicate child write. The next reader must see revision 1 at epoch 0. After the final interruption, another reader must find the terminal result before the parent resumes.

A fresh process verifies both terminal leases are clear, the original parent binding remains intact, the coordinator drained the parent's resources and no child intent remains. Both listeners stay online through each takeover. The fixture stops using the first worker and advances the supplied lease clock. The [process interruption checks](#process-interruptions) exercise actual process exits.

A fourth exercise runs 20 independent [two-part uploads](../integration/replicas/task_workflow.blood). The original worker sends both parts and loses both direct results. The replacement recovers the original execution identities and joins the replies in handle order. The race must name the part with the first committed completion, even if the worker has to fetch its history again.

| [Transfer point](../integration/replicas/task_cut.blood) | Schedules | What must survive |
| --- | ---: | --- |
| Before either lookup | 8 | Both orders and all four combinations of lost observation replies |
| After fetching the task body | 2 | Refusal before the old worker can consult the provider |
| After a provider lookup | 2 | Refusal of the old observation and one fresh lookup of that receipt |
| After deciding a parked race | 8 | The original winner and one live sibling, in both orders with all reply losses |

Each adapter must account for 672 authenticated replies, 40 distinct writes and 42 lookups across those uploads. A lost observation reply can require another read of the history. It cannot authorize another write. The replacement must release its lease and leave no work on the due queue.

The checks run on a single machine with controlled clocks and an in-process provider. The [handoff model](remote-recovery.md) explores delayed packets separately. A remote provider must fence an absent execution before authorizing a replacement.

### Process interruptions

The [store refinement](store-refinement.md) runs 18 histories through the same memory, SQLite and PostgreSQL contract. Each schedule fixes the order of two contenders and interrupts a start, a winning update or a close. Across 198 observations per adapter, it checks the returned receipt, journal and due queue, including the first read after reopen. These schedules complement the [live contention checks](../integration/contention) with deterministic losing fences.

The [restart harness](../integration/crash) runs **62 separate interruptions on each backend**. Each test child exits without unwinding its database connections, host cache or worker session. A second process reopens the store. A separate provider table accepts duplicate writes so the final count can expose an accidental resend.

The embedded path interrupts both sides of eight appends and the independent provider write. The leased path runs the [agent and dispatch host](../integration/crash/leased.blood) over the worker message codec in one process. Its replacement uses a different worker ID at the exact expiry of the old lease.

| Last boundary in the leased process | Behavior on reopen | Total provider writes per run |
| --- | --- | ---: |
| Lease acknowledgment or immediately before claim | The task has no execution. A fresh claim can send once. | 1 |
| Claim acknowledgment, task body or final confirmation | The execution exists. A lookup establishes fenced absence. A single-attempt task records the failure. | 0 |
| Provider write | A lookup supplies the durable result. | 1 |
| Observation, join or workflow completion | Replay the saved result and finish any remaining decisions. | 1 |

The [inbox workflow](../integration/crash/review.blood) adds 36 interruptions per backend. The test stops just before a write or just after commit, before the caller can see the reply.

| Scenario | Cuts | Required outcome |
| --- | ---: | --- |
| Scheduled upload | 16 | Consume the keyed signal once, record the approval and observe one publication. |
| Upload at the deadline | 18 | Time out the first wait and keep the upload for a second wait. |
| Cancellation during approval | 2 | Close the run with one recorded step, no decision and no remaining wake. |

The [replacement](../integration/crash/review_recovery.blood) checks the stored revision, retries committed client commands at a later time and verifies the original receipts. A second worker can claim due work at lease expiry. The previous owner must then lose access.

A missing row is conclusive here only because the previous synchronous process has exited and no delayed writes can arrive. An external provider must independently enforce that guarantee. The [handoff proof](remote-recovery.md) explores delayed packets and the [distributed example](distributed-example.md) exercises the network and process roles separately.

## Connecting full workflow recovery

[Durable sessions](../packages/durable) store an immutable start as command zero and append one checked mutation per revision. The start includes the program ID, workflow, version, typed input bytes and limits. A versioned frame carries a CRC32C checksum for accidental corruption. A strict decode must reproduce the original bytes. Database permissions and infrastructure are trusted to prevent unauthorized changes.

A session captures a head and restores the ordered prefix through it in pages of 32 records. The engine reconstructs the pending request, operation identity, attempts, cancellation status, timer or signal wait, history and result. It checks the prior and committed fences, command key and projected wake time against the decision before advancing. An invalid, truncated or unsupported record stops recovery. A concurrent append can make the session stale. The next commit must still compare the whole fence.

The [checked review contract](../integration/catalog/review_recovery.blood) loads a document with a task-owned input. A negative decision closes without dispatch. On a positive decision the [journal fault layer](../integration/journalfaults/interrupt.blood) withholds an actual commit reply. The original owner must reject its duplicate. After reopening, the replacement owner sees a pending attempt without a grant. Fenced absence permits exactly one retry on an active run and none after cancellation.

The [same workflow contract](../integration/recovery) runs against memory and both databases. A replacement owner recovers a pending upload, records its outcome, waits until the original millisecond deadline, receives a signal and returns a typed result. The contract also tests two competing owners, a lost reply and a changed start key. A restart cannot create a fresh send permission.

The required persistent state extends beyond the current schema. It includes immutable input, definition and codec identities, step outcomes, attempts, pending effect requests, receipts, wait registrations, ordered deliveries, reservations, child links, lock owners, cancellations and a transactional outbox. A materialized view is rebuildable. A pending effect and its authorization evidence are authoritative. Validate replay after every crash cut before enabling automatic external dispatch from a reopened run.

[Verification obligations](proofs/index.md) · [Delivery plan](roadmap.md)
