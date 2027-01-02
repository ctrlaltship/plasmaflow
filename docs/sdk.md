# Workflow SDK

[Working example](../examples/onboarding) · [SDK source](../packages/sdk) · [Protocol](protocol.md) · [Delivery plan](roadmap.md)

## A function and its operations

Define a workflow as an ordinary Blood function. The caller supplies a fresh `plasmaflow.Context` at each activation. A request describes what to run. The handler executes later, outside workflow code.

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

An operation declaration chooses the result type, stable operation name and recovery policy. Commands that return no value have an explicit unit codec.

```blood
priv fn get_plan(account: Account) -> plasmaflow.Call<Plan> {
    plasmaflow.operation(PLAN, .Repeatable, account.id)
}

priv fn send_reminder(account: Account) -> plasmaflow.Command {
    plasmaflow.command(REMINDER, .Reconcile, account.email)
}
```

A handler can be a database read, a provider request or an in-memory stand-in. The [example handlers](../examples/onboarding/simulation.blood) are ordinary Blood functions. The current rehearsal encodes JSON, matches input bytes and decodes the recorded response through a typed request. A successful command encodes its result as `null`.

**Propagate every context exit with `?`.** The first unresolved call yields control to the worker. Continuing after the yield or returning before consuming recorded history causes a replay refusal. A value from a completed step is safe to use in a branch. A direct host read inside the workflow would be evaluated again on replay.

## Surface available in the workspace

| Function | Contract |
| :--- | :--- |
| `plasmaflow.operation` | Construct an inert request for a typed value with a stable operation name. |
| `plasmaflow.command` | Construct an inert request with unit output. |
| `ctx.step` | Match the recorded call, propose new work or propagate the exact recorded failure. The optional retry policy is part of the call identity. |
| `ctx.settle` | Consume success or a definitive failure as a typed result. Suspension and replay refusal still exit the activation. [Example](../packages/sdk#handling-a-failed-step). |
| `ctx.sleep` | Record a relative delay as one absolute deadline. Milliseconds, seconds, minutes, hours and days use fixed units. |
| `ctx.sleep_until` | Wait for a Unix timestamp in milliseconds. An instant at or before the engine clock completes in the current scheduling decision. |
| `ctx.now` | Observe the engine clock once at this position and reuse the saved timestamp during replay. |
| `ctx.record` | Save a typed JSON value. A changed value at that position refuses replay. |
| `ctx.signal<T>`, `ctx.wait_signal<T>` | Wait for a typed value. Use the [inbox](inbox.md) for early delivery, keys and timeouts. |
| `ctx.approval`, `ctx.participant`, `ctx.resume_participant` | Request a decision or establish a session with a versioned participant handle. |
| `ctx.asks`, `ctx.answer`, `ctx.messages`, `ctx.post`, `ctx.end_participant` | Read or answer questions, exchange ordered messages and close a session. |
| `ctx.news_position`, `ctx.wait_news` | Observe a monotone position and wait for an advance without losing an intervening publication. |
| `ctx.start`, `ctx.stop`, `ctx.join`, `ctx.race`, `ctx.each` | [Manage independent calls](parallel.md) and their outcomes. Use the [native executor](executor.md) to overlap callbacks. |
| `ctx.lock`, `ctx.acquire`, `ctx.renew_lock`, `ctx.write_locked`, `ctx.release` | Use a [coordinator](coordination.md) to protect a shared resource. |
| `ctx.start_child`, `ctx.join_child`, `ctx.cancel_child`, `ctx.latest` | Launch and follow child runs or resolve the latest run for a subject. |
| `ctx.scope`, `ctx.scope_id`, `ctx.stage`, `ctx.recorded_steps`, `ctx.recorded_bytes` | Scope step identities and read the counters for the replayed prefix. |
| `ctx.explain`, `ctx.report`, `ctx.report_scope`, `ctx.artifact` | Record [explanations, reports and artifact references](authoring.md) for later inspection. |
| `plasmaflow.client.signal` and `cancel` | Build commands bound to an expected run, program, lease epoch and revision. |
| `plasmaflow.local.tick` | Drive one activation and its immediate operation responses. |
| `plasmaflow.testing.rehearse` | Advance a virtual clock across deadlines and report steps, progress and elapsed time. Stop on unresolved work or activation budget. |

A non-repeatable write requires evidence that distinguishes a completed operation from a definitively absent one. [Read the recovery rules](protocol.md#interrupted-operations) before introducing an external handler. Both recovery policies park an inconclusive operation pending evidence. See [operation contexts](operations.md), [operator resolution](resolution.md) and [manual retry eligibility](lineage.md).

### Worker activation

Use `plasmaflow.worker.activate` or `activate_result` for one snapshot. For a sequence of snapshots, create a local [`plasmaflow.worker.Activator`](../packages/worker/activator.blood) with `Activator.new()` and call its corresponding methods. Give each concurrent worker its own instance. Drop it at the end of a bounded slice to release the retained capacity.

Each call uses the supplied history and fence, starts its own replay cursor, and returns a fresh proposal. Each scope counts steps and child scopes separately. The worker clears both counters after a return, suspension, rejection or recorded failure. The activator has no operation permit and never commits the proposal.

## Absolute deadlines

```blood
let requested_at = ctx.now()?
let release_at = ctx.record("release-at", input.release_at_ms)?
if release_at > requested_at {
    ctx.sleep_until("publish", release_at)?
}
```

A timer holds no worker slot and consumes no operation attempt. Waiting directly with `ctx.sleep_until` also handles a missed deadline. The conditional above is useful when the workflow wants to distinguish an already late request. Never read a host clock from the workflow.

Engine clock arguments, stored wake times, rehearsal `start_ms` and `elapsed_ms` use **Unix milliseconds** or elapsed milliseconds. Before absolute timers were introduced, bare engine timestamps used seconds. Multiply those values by 1,000 when updating a caller. The meaning of `.Days(7)` is unchanged.

`Delay.milliseconds()` converts any supported delay to a `u64` count. This pure conversion cannot fail and allocates nothing. The engine checks the deadline when it adds the delay to the host time.

A wake must fit in a nonnegative signed 64-bit timestamp. If it exceeds that range, the engine reports `DeadlineOverflow` before committing the step. [Rehearsal](../packages/testing/timers_tests.blood) applies the same limit.

## Complete SDK contract

The following tables specify the behavior required of each profile and its host. The [catalog](admission.md) supports general workflows and a smaller [checked language](checks.md). A [local supervisor](supervision.md) can host both. [Remote workers](agent.md) use the serial profile. Operation and extension services depend on the capabilities the host supplies. The [roadmap](roadmap.md) and [verification ledger](proofs/index.md) track outstanding requirements.

### Definitions and admission

| Declaration | Required semantics |
| :--- | :--- |
| Project | Stable ID, default workflow, named workflows, trigger declarations and placement defaults. Validate uniqueness and all references before publication. |
| Workflow | Stable ID, typed input schema and defaults, task-derived inputs, display metadata, form visibility, subject selection, needs, stages, reports, scenarios and entry function. |
| Operation | Typed input and output, versioned codecs, recovery policy, required capabilities, conditional requirements, execution, reconciliation and a rehearsal stand-in. |
| Needs | Service identities and named values, participant profiles, allowed environments, placement labels and pool. Resolve conditional needs from validated input and pin that decision. Recheck live authority at dispatch. |
| Trigger | Event, webhook or schedule, typed picks and input mapping, condition, delivery key, title, description, workflow selector and overlap policy. |
| Admission | Validate definitions, resolve selectors, normalize the manifest and verify the admitted control profile. Persist decision evidence with the exact code and policy version. |

A workflow can use loops, typed values, ordinary branches and dynamically chosen scopes. A statically enumerated graph is unnecessary. The verified profile requires a demonstrable invariant or finite bound on every admitted control path. An unrestricted callback cannot grant itself that status.

### Workflow context

| Capability | Behavioral contract |
| :--- | :--- |
| `step` | Return a typed result with artifact references, or raise a typed step failure carrying ID, address, cause and disposition. Distinguish exhaustion, final failure, refusal and child failure. |
| `settle` | Return a success or failure as data. Handling a failure preserves its original cause and history. |
| `start`, `stop` | Start independently and return a stable handle. Stopping is cooperative. Preserve ended outcomes and any partial reply. |
| `race` | Choose a keyed result in recorded completion order. Release losing wait reservations once, including aliases. Started losing work stays owned. |
| `each` | Validate unique keys, cardinality and concurrency before admission. Preserve input order. Drain started work and stop admitting after a failure. |
| `scope`, `scope_id` | Derive stable nested identities, with same-name occurrence counters local to each scope. |
| `stage` | Give a named phase a scoped identity and display metadata. Restore the parent scope on every return path. |
| `participant` | Declare an automated or human participant with a profile. Support fresh sessions and explicit resume by durable handle. |
| `asks`, `answer`, `messages` | Observe pending questions and ordered messages. Answer once, reporting delivered, already answered or ended. |
| `approval` | Persist an authorized decision, choices, expected output schema, detail, evidence and linked report. Handle timeout, cancellation and repeated delivery. |
| `signal`, `wait_signal` | Wait by channel and optional key, with a durable deadline and early-delivery mailbox. Distinguish timeout from an empty payload. |
| `sleep`, `sleep_until` | Wait until an absolute deadline without holding a worker slot. Reuse the deadline across retries and replacement. |
| `lock` | Acquire FIFO ownership in a run or shared namespace. Release on unwind, revocation or cancellation. Revalidate the lease on protected writes. |
| `record` | Record a deterministic JSON value at an address. Compare canonical values on replay. A mismatch refuses execution. |
| `now` | Return the recorded logical time for this occurrence. A fresh clock read requires a recorded decision. |
| `recorded_steps`, `recorded_bytes` | Read deterministic prefix counters at the current cursor. Include failures and retained payloads under the pinned accounting policy. |
| `explain` | Attach scoped explanatory text to a decision without changing scheduling. |
| `report`, `report_scope` | Replace a report by stable ID inside its scope. Retain revision and source references, and unwind scope on failure. |
| `artifact` | Capture bytes or an authorized path once per occurrence. Persist exact immutable references on success and failure, or a structured reason for unavailability. |

Each observation influencing control flow is journaled. Display-only metadata lives in projections and cannot introduce a branch on a late update.

### Operation context

The workflow chooses **what** work is requested. The operation host chooses **how** to perform it using a scoped capability set. No operation receives unrestricted journal access.

| Capability | Ownership and persistence |
| :--- | :--- |
| `run_id`, `step_id`, `identity` | The run owns the step address. The stable operation key survives interruption, deferral and retry. |
| `execution_id`, `attempt`, `attempt_id` | Track execution and budget separately. A deferral keeps both IDs. A replacement execution can continue the same attempt. An admitted retry consumes a new attempt. |
| `results_page` | Read bounded recorded results with a revision-bound page cursor. Reject cursors from another run or history lineage. |
| `cancellation`, `assert_active` | Propagate interruption cooperatively. Recheck authority before dispatch and while waiting. Provider fencing must cover a process stalled after the last check. |
| `defer` | Register a wake deadline or news key, release capacity and preserve attempt, execution and continuation state. |
| `choose` | Persist an operation-local decision once, with its stable key and type. Return the retained choice on continuation. |
| `retain_request` | Preserve exact request bytes and provider identity before sending. A retry or reconciliation cannot substitute a different request. |
| `read_receipt`, `write_receipt` | Store evidence for an execution under its original operation key. Equal duplicates succeed. Incompatible evidence is an explicit conflict. |
| `read_kept`, `keep_value` | Persist typed, step-local state across attempts under an address and schema. |
| `read_run_kept`, `keep_run_value` | Share typed state across steps under a run-owned key and conditional revision. |
| `service` | Resolve a declared connection, bound values, requests and uploads. Redact secrets from projections. |
| `read_workspace_file` | Read only a permitted path in a pinned workspace through a supplied capability. |
| `news` | Observe a monotone position. Atomically recheck it when registering a waiter to prevent a lost wake. |

### Operation policies

- **Repeatable.** Declare why retransmission is safe. Retry inside the budget using recorded backoff and provider keys. A request timeout alone is insufficient authority for a non-repeatable retry.
- **Reconcile.** Durably retain a pending send before exposing it. An explicit pre-send refusal, a confirmed receipt and a fenced negative have distinct meanings. Completion, authorized retry, terminal failure and uncertainty are distinct reconciliation results. An inconclusive reply can park indefinitely.
- **Polling.** Record the first observation, deadline, poll ordinal, interval, backoff and high-water mark. Preserve them on deferral. Sleep until a deadline or relevant news. A maximum interval still requires a successful observation before concluding that a condition is false.
- **Failure.** An operation can return an immediate final failure, a retryable failure, an explicit refusal or an inconclusive outcome. Preserve the causal step and any partial output. A user retry targets a causal, unhandled failure and creates a new lineage.

### Extension ports

These are application-supplied operations. The core stays independent of domain APIs and model providers.

| Port | Capabilities the SDK must be able to express |
| :--- | :--- |
| Participants | Declare profiles, run or resume sessions, observe progress, receive questions, send answers or follow-ups and read ordered messages. Pin tools, fixed inputs, budgets and permissions. Compose teams as workflows. |
| Versioned workspaces | Describe, allocate scratch space, check out, snapshot, materialize, copy, take, restore, merge and compare revisions. Make branch and reference publication conditional on an expected revision. Read and update local references through the same checks. |
| Jobs and checks | Run a command in an authorized environment, evaluate a check, retain evidence, attach artifacts and record rerun policy for intermittent failures. |
| Work items | List open items, select pending work and ensure a draft exists under a stable key. |
| Coordination | Spawn and join child runs, forward signals, use scoped locks and share immutable references across run boundaries. |

### Rehearsal and introspection

A scenario selects stand-ins by operation, address, item key and occurrence. It can supply results, answers, early or late signals, child outcomes, ordered completions, participant questions, messages and failures. Rehearsal must expose the same proposed decisions and observable projections as execution on the same recorded inputs. Provide pure trigger evaluation and needs inspection so a user can preview placement and admission without starting work.

### Limits

Use one immutable policy per admitted run. It bounds steps, retained bytes, nesting, item count, fan-out width, attempts, child depth and count, signal retention, and repeated interruption. Check counts and byte arithmetic before allocation. Reserve cleanup capacity independently of the work budget. Waiting for people cannot consume execution attempts or count as repeated interruption.

The [start policy](../packages/api/runs.blood) pins step, byte, attempt, nesting, item, parallelism and signal limits. The [coordinator](coordination.md) owns child limits. The [runner](../packages/runner) and [rehearsal](../packages/testing) bound activations separately. A [manual retry](lineage.md) requires its own opt-in budget on an independent embedded run. Read the [checked admission limits](admission.md) before choosing a profile.
