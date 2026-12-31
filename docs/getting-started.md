# Get started

Rehearse a week of customer onboarding with a virtual clock. The example uses a local workflow, a simulated account service and an in-memory mailbox. It needs no credentials, database or network service.

## Install

Use [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) and a native toolchain compatible with that release. The repository pins the compiler in [workspace.blood](../workspace.blood) and first-party packages in [package.lock](../package.lock). Run these commands in the repository root.

```sh
blood --version
blood pkg fetch
blood run onboarding.main --frozen
```

```text
Trial · 5 steps · 604800 virtual seconds
  mail.welcome to ada@example.com
  mail.reminder to ada@example.com
Upgraded · 4 steps · 604800 virtual seconds
  mail.welcome to sam@example.com
```

The first fetch resolves the locked dependencies, including the verification and database packages. The example itself gets only standard output. [See the package boundaries](packages.md).

## Read the workflow

1. [`workflow.blood`](../examples/onboarding/workflow.blood) contains the entire decision function. It uses ordinary Blood control flow and propagates context exits with `?`.
2. [`operations.blood`](../examples/onboarding/operations.blood) defines the typed requests and recovery policies. Building a request performs no I/O.
3. [`simulation.blood`](../examples/onboarding/simulation.blood) supplies the handlers and an in-memory mailbox. The rehearsal driver advances virtual time to the due instant.
4. [`workflow_tests.blood`](../examples/onboarding/workflow_tests.blood) checks the observable work. Both branches create the account once. The second branch never sends a reminder.

Try changing the sleep to `.Hours(12)` and run the example again. Each branch will then report 43,200 virtual seconds. The tests deliberately pin the original seven-day policy.

## Use it in an application

Start with the [SDK](../packages/sdk) for the function and [testing](../packages/testing) for a rehearsal. Within this workspace, declare direct dependencies by package name.

```blood
Package {
    name: "myworkflow"
    caps: []
    test_caps: []
    deps: [Dep { name: "plasmaflow" }]
}
```

Use `plasmaflow.operation` for a typed result and `plasmaflow.command` for a successful response with no value. Wrap provider access in a separate handler. The [SDK guide](sdk.md) explains the contract for deterministic code and interrupted operations.

## What runs today

| Path | Scope |
| :--- | :--- |
| Local execution | Serial steps, typed JSON results, waits for registered signals, absolute timers, replay checks, cancellation and scoped operation recovery |
| Storage | SQLite and PostgreSQL use the same event journal and receipt rules. Both have live [contract checks](storage.md#run-the-contracts). |
| Remote control | Bounded control frames for cancellation and signals, dispatched in-process |
| Formal checks | [Three protocol models and one implementation refinement](proofs/index.md), with explicit limits |

The executable example keeps the run in memory. Remote worker transport, concurrent workflow primitives and admission proofs are [delivery milestones](roadmap.md). The [recovery test](../integration/recovery) resumes a workflow through a pending operation, a timer and a signal on both databases. Use the current code for development and evaluation.

[Architecture](architecture.md) · [Run all checks](testing.md) · [Performance](performance.md) · [MIT license](../LICENSE)
