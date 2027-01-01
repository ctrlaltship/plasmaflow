# Store refinement

[Oracle](../integration/profiles/store_oracle.blood) · [Refinement](../integration/profiles/store_refinement_tests.blood) · [Live histories](../integration/profiles/store_histories.blood) · [Proof ledger](proofs/index.md)

The check asks whether a retry returns the original receipt and whether the journal and queue agree after a rejected command or a lost acknowledgment. One finite transition table supplies the expected result for the in-memory refinement and the live memory, SQLite and PostgreSQL contracts.

## Finite domain

One run has one program pin, four command keys and at most three committed rows. Both contenders read revision one at epoch zero. Each history tries both writes in a chosen serial order. The losing writer keeps its original fence.

| Committed prefix | Revision | Epoch | Wake | Required behavior |
| --- | ---: | ---: | ---: | --- |
| Missing | — | — | — | An append without creation returns `UnknownRun` |
| Open | 1 | 0 | 20 ms | Either contender can win |
| Deferred | 2 | 0 | 30 ms | `StaleRevision` |
| Transferred | 2 | 1 | 20 ms | `StaleEpoch` |
| Closed after deferral | 3 | 0 | — | An exact retry returns the saved fence |
| Closed after transfer | 3 | 1 | — | An exact retry returns the saved fence |

A transfer must update the queue fence even though the wake time stays fixed. A wrong program at revision two must leave the close key available. Changing the original wake under its existing key must return `KeyReuse`. A historical duplicate after close must preserve the newer head and leave the queue empty.

The oracle declares the expected fences, journal rows and wake times directly. It shares the input constants and public types with the driver. It does not call any adapter, the fence advancement code or receipt replay.

## Exhaustive refinement

The model has **6 reachable states and 37 legal edges**. The test requires an exhausted graph at depth 4, including self-loops such as retrying after close. Blood's `try_refine_out` checks the same 37 edges against six concrete snapshots. The last distinct snapshot appears at depth 3.

Each snapshot contains only the records read from the real memory journal. Each step restores those records into a fresh in-memory store through ordinary appends, applies the operation and checks the resulting observations. The projection uses the record count and the second command key to identify the prefix. The output check compares the actual record fields separately.

The test harness excludes calls outside the finite profile before dispatch. Store refusals in the profile go through the real journal. An incomplete graph, an unexpected graph size or an inconclusive verdict fails the check. Generated cases vary the run ID near the low and high ends of the signed storage range.

Six negative controls change one observation at a time. Dropping committed rows after a lost reply must cause state drift. Reporting a duplicate as fresh, accepting a stale epoch, losing an opening receipt on reopen, keeping the previous queue epoch or accepting a changed key must each cause an output mismatch.

## Live correspondence

The [shared profile](../integration/profiles/profiles.blood) runs **18 isolated histories per adapter**. It crosses both winners with the three durable writes and three delivery outcomes. Each history pauses after observing one selected write attempt. The first observation on the second connection precedes the retry.

| Delivery at the selected write | First reply | Expected prefix after reopen | Exact retry |
| --- | --- | --- | --- |
| Normal | `Fresh` | Includes the write | `Duplicate` |
| Interrupted before append | `Unavailable` | Excludes the write | `Fresh` |
| Reply lost after commit | `AmbiguousCommit` | Includes the write | `Duplicate` |

The [interruption layer](../integration/journalfaults) either skips the append or suppresses the successful reply. The oracle reconstructs the expected prefix from the script without carrying read results across the boundary. SQLite opens a new connection to the same file. PostgreSQL closes the writer pool and opens another. The live memory check keeps its provider alive across the two phases.

Each history has ten attempts and one reopen observation. After each of the 198 steps per adapter, the [comparison](../integration/profiles/store_observation.blood) checks the reply, head, full ordered page, lookups for all four keys and visible queue rows. A registered run must be absent one millisecond early, visible with its current fence at the exact deadline and absent after its own exclusive cursor. A separate test checks that the histories cover every legal model edge.

## Tied deadlines

The [queue model](../integration/profiles/store_queue_oracle.blood) starts three runs at the same deadline. Two writers keep their original cursors. The first loses its reply, the store reopens and the second commits. Retrying the first key must recover its own receipt or reject a changed request.

The [shared checks](../integration/profiles/store_queue.blood) add 32 histories and 224 observations per adapter. They check all 176 model edges, including updates that move a run past its old cursor or remove it from the queue. These histories exercise fixed write orders. They leave concurrent transaction isolation to the database.

## Reproduce

Run from the workspace root with the pinned Blood toolchain. Set `PLASMAFLOW_TEST_POSTGRES` to a [disposable local database](storage.md#run-the-contracts) for the PostgreSQL command.

```sh
export BLOOD_NO_VERDICT_CACHE=1
blood test integration/profiles --engine vm --frozen
blood test integration/profiles --engine native --release --frozen
blood run memorycheck.main --release --frozen
blood run sqlitecheck.main --release --frozen
blood run pgcheck.main --release --frozen
```

The exhaustive claim applies to the reconstructed memory prefixes in this domain. The SQL results are executable correspondence checks on the listed histories. Commands outside the finite profile, overlapping transactions, arbitrary payloads, multiple eligible rows, internal database failures and power loss remain outside this claim. Separate checks cover [contention and process interruption](storage.md) and [simulated SQLite power loss](powercut.md).
