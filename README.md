<p align="center">
  <img src="docs/assets/logo.svg" alt="plasmaflow" width="264" />
</p>

<p align="center">
  <strong>Durable workflows in pure Blood.</strong>
</p>

<p align="center">
  <a href="docs/getting-started.md">Get started</a> ·
  <a href="docs/sdk.md">SDK</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/proofs/index.md">Proofs</a> ·
  <a href="docs/roadmap.md">Roadmap</a>
</p>

Write a workflow as a [Blood](https://github.com/anomalyco/blood) function. Give each step a name. If a worker stops, the next one replays the function with the results already recorded.

**Onboard a customer.** Create an account, send a welcome email and check back a week later. Only customers still on a trial get a reminder.

```blood
pub fn onboard(mut ctx: plasmaflow.Context, signup: Signup) fails { plasmaflow.Exit } {
    let account = ctx.step("create-account", create_account(signup))?
    ctx.step("welcome", send_welcome(account))?

    ctx.sleep("first-week", .Days(7))?

    let plan = ctx.step("check-plan", get_plan(account))?
    if plan == .Trial {
        ctx.step("reminder", send_reminder(account))?
    }
}
```

The worker is free to take other jobs while the workflow sleeps. Restart on day six and there’s still just one day to go.

**Run the [example](examples/onboarding)** with [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28). The local run uses a virtual clock and an in-memory mailbox.

```sh
blood pkg fetch
blood run onboarding.main --frozen
```

## How it works

- **Steps** record their inputs and results. Replay checks that each call still matches its history.
- **Timers and signals** let a run wait for a deadline, an event or a human decision.
- **Recovery** lets an operation check what happened when a worker loses the reply to a request.

[Explore the workflow SDK](docs/sdk.md) · [Follow a run through the engine](docs/architecture.md)

## Choose a package

| Package | Use it to |
| :--- | :--- |
| [`plasmaflow`](packages/sdk) | Write workflows and define typed operations. |
| [`plasmaflow.client`](packages/client) | Start runs, send signals and read progress. |
| [`plasmaflow.local`](packages/local) | Run the engine and a worker inside your application. |
| [`plasmaflow.worker`](packages/worker) | Host workflow code and execute operations. |
| [`plasmaflow.server`](packages/server) | Serve remote clients and workers. |
| [`plasmaflow.testing`](packages/testing) | Rehearse a workflow with scripted events and virtual time. |

[All packages and dependencies](docs/packages.md)

## What we prove

A worker sends a request and loses the reply. Is it safe to send again?

The [recovery model](verification/effect_tests.blood) checks all 42 reachable states for one operation with at most two attempts. Even an empty lookup can hide a request still in flight. Changing the retry rule to trust that lookup produces a counterexample.

[Proofs and assumptions](docs/proofs/index.md) · [Run the checks](docs/testing.md)
