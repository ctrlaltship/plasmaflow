# Testing and review

Run commands from the workspace root with [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28). The [CI workflow](../.github/workflows/ci.yml) verifies the pinned archive, fetches locked packages and rejects lockfile drift.

## Fast development checks

```sh
blood pkg fetch
blood check --frozen
blood lint --frozen
blood run boundaries.main --frozen
blood run onboarding.main --frozen
```

The dependency check runs the same `blood` executable found on `PATH`. It rejects unlisted packages, unexpected edges, missing edges, cycles and additional ambient capability grants. See the [policy and limits](packages.md#enforcement).

## Full test matrix

```sh
export BLOOD_NO_VERDICT_CACHE=1
blood test --engine vm --frozen
blood test --engine native --frozen
blood test --engine native --release --frozen
```

Run these commands sequentially in a workspace. An overlapping compiler operation can supersede an active test selection. Refusals, missing tests, broken builds, runtime traps and unproved obligations are failures.

| Scope | Checks |
| :--- | :--- |
| [Example](../examples/onboarding/workflow_tests.blood) | Both branches, exact mailbox contents, single account creation and activation budget |
| [Protocol](../tests/protocol_tests.blood) | Timer replacement, overflow, replay divergence, malformed remote frames, duplicate and cancelled proposals, stale writes and late receipts |
| [Proofs](proofs/index.md) | Exhaustion, fairness, counterexamples, output refinement and implementation boundaries |
| [Package rules](../tools/boundaries/rules_tests.blood) | Strict topological order, self-cycles, longer cycles, test edges and exact dependency sets |
| [Performance checks](../benchmarks/replay_tests.blood) | Complete consumption and a zero-allocation budget around replay of prepared histories |

Run the proof package on its own when changing a transition.

```sh
blood test verification --engine vm --frozen
blood test verification --engine native --release --frozen
```

## Live databases

```sh
blood run memorycheck.main --release --frozen
blood run sqlitecheck.main --release --frozen
blood run pgcheck.main --release --frozen
```

The PostgreSQL command requires `PLASMAFLOW_TEST_POSTGRES` pointing to a dedicated local test database. [Create a disposable instance](storage.md#run-the-contracts). Both executables close and reopen their connections, run the common contract and then measure acknowledged writes. These are explicit integration programs. Unit and proof tests require no running database.

## Performance

```sh
blood bench benchmarks --frozen --samples 21 --warmup-ms 100 --min-ms 200
BLOOD_NO_VERDICT_CACHE=1 blood run measure.main --frozen
```

[Workload definitions and measured results](performance.md) describe what is timed. Recheck regressions on an idle host before drawing conclusions from elapsed time.

## Reviewing changes

1. Trace the new behavior from request through validation, ownership transfer, committed facts, replay and cleanup. Write the refusal and duplicate paths alongside the successful one.
2. Keep the affected package's dependencies minimal. Update the policy only when the ownership change justifies a new edge. Never add a reverse dependency for a test.
3. For a state transition, extend the model and prove its connection to the observable implementation. Add a negative control that fails for the intended reason.
4. For a storage change, exercise both drivers including rollback and reopen. Preserve version compatibility or add a fail-closed migration.
5. Update the [delivery plan](roadmap.md), [proof ledger](proofs/index.md) and benchmark workloads when the claimed scope changes. CI compares the README function with [the executable example](../examples/onboarding/workflow.blood).
