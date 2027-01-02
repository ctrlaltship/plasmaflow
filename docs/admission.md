# Program admission

The [catalog](../packages/catalog) owns immutable releases. The [checker](../packages/certify) accepts a finite control language and tests every reachable typed reply prefix against the SDK worker before the catalog will issue a checked admission. The [placement policy](../packages/placement) applies those checks to hosted workers. These packages request no ambient host capabilities.

## Register a project

This project asks an operation whether an item is ready. A positive result requests an approval. Either decision can finish the run.

```blood
priv fn register(mut registry: plasmaflow.catalog.Registry) fails { plasmaflow.catalog.Error } {
    registry.publish(.{
        release: .{ id: "orders", version: "1" },
        default_workflow: "release",
        placement: .{ environments: ["prod"], pool: .Some("default") },
        operations: [.{
            contract: .{
                name: "ready", version: "2", recovery: .Repeatable,
                input: .Unsigned, output: .Boolean,
            },
            needs: [.{ demand: .Access(.Service("inventory")) }],
        }],
        workflows: [.{
            id: "release", version: "1", program: 8,
            inputs: [.{ name: "order", kind: .Unsigned }],
            operations: ["ready"],
            invariants: [
                .{
                    name: "ready-before-approval", when: .Before("approval"),
                    rule: .Require(.{ step: "check", branch: .Some(true) }),
                },
                .{
                    name: "accepted-before-release", when: .Success,
                    rule: .Require(.{ step: "approval", branch: .Some(true) }),
                },
            ],
            entry: .Finite([
                .Call {
                    name: "check", operation: "ready", input: .Input("order"),
                    resume: .Boolean(.{ yes: 1, no: 3 }),
                },
                .Signal { name: "approval", channel: "approve", branch: .{ yes: 2, no: 3 } },
                .Return(true), .Return(false),
            ]),
        }],
    })?
}
```

A registry belongs to one application namespace. Keep the release and its operation handlers available for the lifetime of every referencing run and replay. Publication validates the whole project before updating any index. A repeated project release fails. Reusing an operation version requires an identical contract and requirements. Reusing a workflow version requires the same program ID, entry, schema, policy, placement and referenced operations. A different workflow cannot take that numeric ID.

A development workflow uses `.Callback(release)` and a function installed with `Registry.bind`. The bound function receives an SDK context and normalized arguments and returns a Boolean result or an SDK exit. Registration rejects missing and duplicate callback versions. It cannot certify a callback. Development hosts remain responsible for deterministic replay, identity of the installed code and resource bounds.

## Check an author invariant

The release example declares two obligations. Every path to the approval must first receive a positive readiness reply. Every successful return must first receive approval. These checks cover one normalized input and every legal future reply. Submit each distinct input whose behavior matters.

| Declaration | Meaning |
| --- | --- |
| `.Before("ship")` | Check the strict prefix before requesting this step. The current request has not completed. |
| `.Success` | Check every `.Return(true)`. A negative return does not trigger the rule. |
| `.Require(.{ step: "audit" })` | A previous step with that name must have completed. A request still awaiting a reply cannot establish the fact. |
| `.Require(.{ step: "approve", branch: .Some(true) })` | The earlier decision must have taken its positive arm. |
| `.Forbid(.{ step: "revoke" })` | No prior completion of this step may appear. A branch filter can further restrict the forbidden fact. |

A branch filter is legal on a Boolean operation, a signal or a typed `Choose`. A `Record` exposes completion alone, even for a Boolean value. Publication rejects duplicate or malformed property names, missing step references, branch filters on other instructions and any invariant on a development callback. The exact ordered declarations are part of the immutable workflow and the start pin.

```blood
priv fn release_is_covered() -> bool fails { plasmaflow.catalog.Error } {
    let registry = plasmaflow.catalog.Registry.new()
    register(mut registry)?
    let selector = plasmaflow.catalog.Selector { project: .{ id: "orders", version: "1" } }
    let input = plasmaflow.catalog.Submission.from_json(r#"{"order":42}"#)?
    let report = registry.inspect(selector, input, 71)?
    if !report.proved() { return false }
    for trace in report.coverage {
        if registry.replay(selector, input, trace)? == .Return(true) { return true }
    }
    false
}
```

[Inspection](../packages/catalog/diagnostics.blood) uses the same normalization, program limits and final start charge as admission. Pass the actual run ID for byte accounting. It defaults to 1. A proved report carries no execution authority. Admission and restoration independently rebuild evidence, including the number of trigger checks per property. They require every property to be proved.

* `Proved` means at least one reachable trigger and no violating prefix. `checks` counts all triggering prefixes, including distinct histories at a merge.
* `Violated` includes the shortest violating prefix in `finding.witness`. Equal lengths retain the first false-before-true traversal. A violation before the first request has an empty trace. Pass the trace to `registry.replay(selector, input, trace)` for the reached `.Before(name)` or `.Return(value)`.
* `Inconclusive(Unreachable)` means the trigger never fired for this input. A vacuous assertion blocks admission. A statically disconnected instruction instead rejects publication with `Proof(Unreachable(pc))`, using its zero-based index.
* A failed search sets `report.error` and discards all partial proof and coverage results. [Direct checker diagnostics](../packages/certify/diagnostics.blood) distinguish invalid source, invalid policy, exhausted budget and disagreement with the worker. Registry publication and submission errors propagate as catalog errors. An oversized property set receives a single global limit error.

Each [trace](../packages/certify/invariants.blood) contains only unique step names and optional branch bits. Keep sensitive data out of names. A branch can reveal a predicate result. Inputs, operation arguments, raw replies, record values and channels never appear in a trace. Replay reconstructs exact requests and replies through the real worker without dispatching operations. A changed input can make a trace invalid. A trace describes control flow and does not authenticate a run.

The checker retains one shortest trace per reachable control edge, ordered by source index and then negative before positive. Two different replies leading to the same instruction count separately. `evidence.edges` counts every declared edge, including both arms of an input condition. `evidence.unreachable` lists indices skipped by this input. `evidence.transitions` and `evidence.terminals` count unfolded transitions and terminal histories, which can revisit the same control edges. A program that immediately returns has one terminal and no edges. Edge coverage makes no promise of eventual delivery or progress.

## Admit and execute

```blood
priv fn admit() -> plasmaflow.catalog.Admission fails { plasmaflow.catalog.Error } {
    let registry = plasmaflow.catalog.Registry.new()
    register(mut registry)?
    let selector = plasmaflow.catalog.Selector { project: .{ id: "orders", version: "1" } }
    let input = plasmaflow.catalog.Submission.from_json(r#"{"order":42}"#)?
    registry.admit(selector, input, 71, .Checked)?
}
```

1. Call `Registry.admit` with the exact release, optional workflow selector, submission, run ID and profile. An omitted selector uses the published default. Admission is pure. Inspect `admission.needs()`, `subject()`, `permits(authority)` and `evidence()` before writing anything.
2. Launch `admission.start_request()` through the gateway or durable journal. Its input contains the canonical project, selected binding, run ID, normalized values, resolved needs, profile and proof summary. Keep secrets in the provider layer. All manifest literals, inputs and capability **names** can appear in history.
3. Open a durable session and pass a fresh worker inventory to `admission.drive(mut session, authority, now_ms, budget)`. The host supplies `Journal` and `Operations`. The runner owns each fresh permit. The caller retains the session and closes it with `defer session.close()`, including on a denied or suspended activation.
4. After a restart, load the trusted releases and call `registry.restore(session.start_request())`. Restoration rebuilds the checked executable and compares the entire start. The stored proof summary and the wire profile alone have no execution authority. Use `admission.reconcile` for pending work. A malformed receipt stays inconclusive and cannot authorize a retry.

The [reopen contract](../integration/catalog) exercises these paths on a supplied journal. A trusted host routes checked runs through this adapter. A direct, lower-level runner call with an arbitrary callback bypasses this contract.

## Inputs, placement and triggers

- [`Declaration.from_json`](checks.md#load-a-declaration-from-blood) reads the complete author document into a project and submission without file access. Hosts determine the provenance of both. Keep release registration and trusted task data under host control.
- Inputs are Boolean, unsigned 64-bit integer or bounded UTF-8 string values. `Submission.from_json` reads a canonical object. A task field uses `.Task(key)` and reads only `submission.task`. Unrecognized or duplicate arguments, missing required values, shadowed task fields and wrong types fail. Defaults have the declared type. Normalized values follow schema order. Subject selection requires a nonempty string identifier.
- Each requirement can compare a declared input with a typed constant. The catalog resolves requirements after applying defaults. Checked runs include every operation reachable for these inputs, across all possible future Boolean replies. Development runs include all declared operations. Required labels and capabilities accumulate. Setting access includes its service. Environment sets intersect and conflicting pools refuse admission.
- An authority needs the exact program binding, an available or reserved slot, eligible environment and pool, all labels and capabilities, and each required versioned operation contract. The adapter checks the inventory before each slice and again before dispatch or reconciliation. The operation host must check live authority and fence the provider at use time. An inventory snapshot cannot establish that a stalled worker still holds a lease.
- Project triggers use [typed trigger declarations](../packages/triggers). Target workflow, version, program and limits must match exactly. For a finite workflow using local defaults, use `limits: plasmaflow.certify.local_limits()` on the target. A mapped field needs the matching primitive kind. A passthrough event is checked against the schema at delivery. Call `registry.trigger(release, delivery, profile)` before passing the delivery to its owner. Set `delivery.admitted = .Some(admission.start_request().to_owned())`. The registry rejects an edited declaration or a preexisting override with different bytes. The trigger owner handles delivery deduplication and overlap.

## Hosted workers

[The checked access layer](../packages/placement/access.blood) implements `plasmaflow.dispatch.Access`. Provide `plasmaflow.placement.Checked(registry)` beside `plasmaflow.dispatch.Host` and an implementation of `plasmaflow.placement.Inventory`. Each inventory lookup receives an authenticated worker ID and program ID and returns a fresh `catalog.Authority` or refuses access. A fixed per-request snapshot can use `plasmaflow.placement.Fixed(members)`, where each member pairs a nonzero worker ID with one binding and its grants. Duplicate worker/program pairs fail closed.

The host checks program membership before loading the run. It restores the exact checked admission and rechecks placement for the loaded start, each proposal, every operation and each reply. A worker reconstructs a snapshot from a revision-bound page and calls `admission.activate(snapshot, authority)`. The host independently runs the same interpreter against its own committed snapshot and compares the entire decision. A remote caller cannot replace an operation's input, skip ahead to a return or change a branch. `validate_proposal` also compares the proposal fence. `validate_request` and `validate_reply` check membership and reply type. Only a fresh committed permission can authorize execution.

The [hosted journal contract](../integration/catalog/remote.blood) supplies a clock, a worker ID and a single-run queue over the supplied journal. It drives the real worker service through claim, activation, reopen, renewal, reply and completion. It checks stale decisions, denied substitutions and revocation. The host still owns transport authentication, live revocation, provider fencing and capacity reservations. The sample policy deliberately recomputes proof evidence on access. Reuse an admission only within the lifetime of the exact immutable start and always refresh live grants.

## What the checked profile establishes

The entry is a vector of instructions starting at index zero. Every edge points to a strictly larger valid index. The rank `code.len() - pc` decreases, including on branches. Every instruction must be reachable in the source graph and every step name must be unique. This profile admits no back edges, arbitrary host calls, child runs, parallel branches or dynamic scopes.

| Instruction | Legal observation |
| --- | --- |
| `Call` | A declared operation with a typed argument returns JSON `null` for a command or a Boolean for a two-way branch. |
| `Signal` | The registered channel yields exactly `true` or `false`. |
| `Until` | An absolute Unix millisecond deadline in the signed storage range yields elapsed. |
| `Record` | A typed primitive is recorded and acknowledged with JSON `null`. |
| `Choose` | A typed equality against a normalized input is recorded and selects one arm. |
| `Return` | The worker returns a Boolean after consuming the complete prefix. |

[Validation](../packages/certify/validate.blood) checks both arms before specialization. The [reference semantics](../packages/certify/model.blood) construct exact requests and all legal replies independently of the [interpreter](../packages/certify/execute.blood). The [planner](../packages/certify/planning.blood) first computes path multiplicity and resource maxima in topological order. The [checker](../packages/certify/check.blood) then exhausts the unfolded prefix tree with the real `worker.Activator.activate_result` and `plasmaflow.Context`. Two histories that join at one instruction still receive separate replay checks. Missing or extra prefixes, a changed request or return, or any refusal invalidates the proof. Only this process constructs the private executable. The adapter also checks the exact request bytes, policy and possible ordinal of recovered calls.

**Progress depends on the environment.** Every activation terminates or yields after a finite number of context calls. Successful typed replies advance toward a return. A provider can remain inconclusive, a signal can remain absent and a deadline may never be delivered. Cancellation, exhaustion and failed commits belong to the [engine protocol](protocol.md). This checker does not prove provider behavior, journal integrity or scheduling fairness.

## Limits and accounting

| Domain | Checked boundary |
| --- | --- |
| Program | 128 instructions, 128 operations, 64 input fields, 64 author invariants, 4,096 reachable typed prefixes. A larger search is refused before history enumeration. |
| Identifiers and strings | 128 bytes per name and 2,048 bytes per primitive string. |
| Project | 64 workflows and 64 triggers. The complete start input must fit the codec's 262,144-byte payload limit. |
| Control | The longest path must fit the run's steps and signals. Calls are serial. Each can consume the full configured attempt budget. |
| Journal | The start, largest path, cancellation and administrative allowance must fit the byte limit. Each frame must fit the store's individual event limit. |

[Byte accounting](../packages/certify/bounds.blood) uses the durable encoder's maximum framing overhead, maximal identifier and clock widths, each proposal and return, the larger observation shape for every allowed attempt, one wake per timer and per possible retry, and the larger Boolean signal spelling. It reserves a cancellation even on the longest success path. `maximum.bytes` covers events after the start. The catalog separately charges the exact start with maximal frame overhead. The [durable budget](../packages/durable/budget.blood) separately bounds cleanup and owner recovery during cancellation. For a conservative storage ceiling, add `plasmaflow.durable.cleanup_limit(limits)` and one `plasmaflow.store.MAX_EVENT_BYTES` recovery allowance to the ordinary run limit.

Checked limits require an explicit `administrative_bytes` allowance. The local default is `.Some(0)`. A positive allowance is required to claim and renew a remote lease. Give distributed workers an allowance for handoffs, leases, pauses, resumptions and operation-local writes, including deferrals and retained requests. The durable owner enforces their aggregate encoded bytes. Read-only inspection consumes none. A larger reservation reduces the remaining room for program work. The budget bounds accepted writes and makes no promise that an arbitrary number of lease renewals will succeed.

## Reproduce the evidence

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/certify packages/catalog packages/placement --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/certify packages/catalog packages/placement --engine native --release --frozen
blood bench packages/certify packages/catalog --samples 21 --warmup-ms 100 --min-ms 200 --frozen
```

The [worker refinement](../packages/certify/refinement_tests.blood) exhausts 6 states and 5 edges at depth 3 for an operation, absolute timer and Boolean signal. Changing the approval result yields a checked state divergence. The [invariant refinement](../packages/certify/policy_refinement_tests.blood) exhausts 80 declarations across five checkpoints, eight facts and both rule polarities. It compares exact trigger counts, verdicts and shortest counterexamples against an independent truth table. Treating a completed approval as an accepted approval breaks the refinement. The [placement refinement](../packages/catalog/placement_tests.blood) exhausts 1 state and 512 input combinations at depth 1. Removing the required named service value yields an output violation. These independent models cover those exact domains. Each new finite admission separately runs its own exhaustive implementation correspondence check. Zero-allocation tests cover placement and the invariant predicate on prepared values. The [checker benchmarks](../packages/certify/bench_tests.blood) include a 4,095-prefix check, 160 precondition checks on a smaller graph and diagnostics with concrete replay. Use [one inspection](checks.md#reuse-a-check-from-blood) for several traces on the same submission. Run the [journal contracts](testing.md#live-databases) for the hosted checks.
