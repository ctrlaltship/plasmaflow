# Get started

Rehearse a week of customer onboarding with a virtual clock. The example uses a local workflow, a simulated account service and an in-memory mailbox. It needs no credentials, database or network service.

## Install

Use [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) and a native toolchain compatible with that release. The repository pins the compiler in [workspace.blood](../workspace.blood) and first-party packages in [package.lock](../package.lock). On macOS or Linux ARM64, native builds require Apple Clang 17+ or upstream Clang 18+. Run these commands in the repository root.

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

## Try two more workflows

| Workflow | Commands after `blood pkg fetch` | What changes across runs |
| :--- | :--- | :--- |
| [Editorial review](../examples/publication) | `blood run publication.main --frozen` | The editor can approve, reject or let the deadline pass. A fourth run recovers the original publication receipt after a lost reply. |
| [Regional uploads](../examples/mirrors) | `blood run mirrors.main --frozen` | Either region can finish first. The workflow joins both results in the same order before publishing. |

## Read the workflow

1. [`workflow.blood`](../examples/onboarding/workflow.blood) contains the entire decision function. It uses ordinary Blood control flow and propagates context exits with `?`.
2. [`operations.blood`](../examples/onboarding/operations.blood) defines the typed requests and recovery policies. Building a request performs no I/O.
3. [`simulation.blood`](../examples/onboarding/simulation.blood) supplies the handlers and an in-memory mailbox. The rehearsal driver advances virtual time to the due instant.
4. [`workflow_tests.blood`](../examples/onboarding/workflow_tests.blood) checks the observable work. Both branches create the account once. The second branch never sends a reminder.

Try changing the sleep to `.Hours(12)` and run the example again. Each branch will then report 43,200 virtual seconds. The tests deliberately pin the original seven-day policy.

## Use it in an application

Run these commands from the root of your own Blood project to install the SDK. Commit `package.blood` and `package.lock` to keep the resolved revision.

```sh
blood pkg add https://github.com/ctrlaltship/plasmaflow.git --name=plasmaflow --path=packages/sdk --branch=main
blood check --frozen
```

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

## Check a rule before starting a run

An editor wants to publish a draft only after approval. Try two finite declarations for that rule.

```sh
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json
blood run plasmaflow.cli.main --frozen -- replay examples/checks/broken.json --property approval-first
```

The first command checks all four reachable prefixes for this submission. The second reproduces the shortest violation in the broken definition. The review returned `false` and the worker still requested publication. Replay stops at the request without calling the publisher.

The [author checks](checks.md) can also save regression cases, [compare releases](compatibility.md) and test progress under explicit delivery assumptions. The checker accepts a finite declaration. An arbitrary Blood callback such as `onboard` stays in the general profile.

## Run a durable host

```sh
blood run supervisiondemo.main --frozen
blood run memorycheck.main --release --frozen
```

The [reminder example](../examples/supervision) submits a workflow, parks it until a deadline and resumes it under the [local supervisor](supervision.md). The second command exercises journal recovery across owner changes. A memory journal lives only as long as its host process. Choose [SQLite or PostgreSQL](storage.md#run-the-contracts) for recovery after a process restart.

| Goal | Guide |
| :--- | :--- |
| Wait for a person or a message | [Approvals, participants, deadlines and keyed signals](inbox.md) |
| Handle a failed or uncertain provider call | [Operations](operations.md), [operator evidence](resolution.md) and [manual retries](lineage.md) |
| Run independent work at the same time | [Starts, races and joins](parallel.md) and the [native executor](executor.md) |
| Start a child or protect a shared resource | [Coordination](coordination.md) |
| Move a worker to another process on the same host | [Agent](agent.md) and [loopback transport](transport.md) |
| Inspect a retained journal | [Read-only audit](audit.md) |
| Review what is covered by proofs | [Verification ledger](proofs/index.md) and [remaining work](roadmap.md) |

[Architecture](architecture.md) · [Run all checks](testing.md) · [Performance](performance.md) · [MIT license](../LICENSE)
