# Check a workflow before admission

The checker evaluates one finite workflow for one concrete submission. It compares the worker’s actual requests and returns against the finite program’s reference semantics at every reachable history prefix. It also checks each declared invariant at each reachable trigger. Signals and Boolean operation results explore both values. Input-dependent choices follow the supplied values and defaults.

The command runs offline. It grants no execution authority, calls no external operation, and writes no journal. It makes no claim that a real signal arrives, an operation eventually succeeds, a worker stays available, or a scheduler is fair.

## Try a passing and a failing declaration

From the repository root, run

```sh
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json
blood run plasmaflow.cli.main --frozen -- check examples/checks/broken.json --json
blood run plasmaflow.cli.main --frozen -- replay examples/checks/broken.json
```

The first workflow allows publication only after a positive review. It checks three properties over four reachable prefixes and two terminal paths. The second command intentionally exits 1. Its rejection branch also leads to publication. The shortest violation consists of a single `gate=false` observation, with the worker stopped before `publish`. The third command reproduces that endpoint and exits 0.

The [approval proof](proofs/index.md#approval-and-dispatch) follows the passing review through a lost commit reply, restart, retry and cancellation. It checks which transitions may issue a permission to publish. Run that bounded example with `blood test verification --engine vm --frozen -k "review approval"`.

Select a different failure, replay an indexed coverage path, or supply a saved prefix with

```sh
blood run plasmaflow.cli.main --frozen -- replay examples/checks/broken.json --property reject-stops-success
blood run plasmaflow.cli.main --frozen -- replay examples/checks/review.json --path 3 --json
blood run plasmaflow.cli.main --frozen -- replay examples/checks/review.json --trace examples/checks/denied.trace.json
```

For the selected property, the worker completes `publish` after rejection and returns `true`. The submitted trace in the last command instead reaches `Return(false)` in the passing workflow.

## Check a proposed change

[Compare two releases](compatibility.md) on the same submission. Reordering the exits in the example preserves its four decisions. Changing the operation version changes what the worker would call after a positive review.

```sh
blood run plasmaflow.cli.main --frozen -- compare examples/checks/review.json examples/checks/review-reordered.json
blood run plasmaflow.cli.main --frozen -- compare examples/checks/review.json examples/checks/review-updated-operation.json --json
```

The second command exits 1 with a shortest difference. Each side includes its own replay trace. The comparison never changes an existing run.

## Check progress independently

The default `check` exit code follows the safety rules and worker correspondence. The report also answers two questions about the selected input.

| Question | Meaning |
| :--- | :--- |
| `can_finish_from_every_state` | From each reachable state, some sequence of legal replies lets the program return. Either Boolean return counts as completion. |
| `every_fair_execution_finishes` | Every execution allowed by the stated scheduling and delivery assumptions returns. A repeating wait disproves the claim. |

Workers and timers are assumed to make progress by default. Progress covers only the finite decision model. It excludes administrative pauses, cancellation, lease changes and faults. For example, an operator can pause an otherwise ready run forever. The scheduling assumption cannot force a resume. A signal may never arrive. An operation may remain unanswered. `--assume-signals` and `--assume-operations` promise eventual delivery of a legal response for **each** continuously pending request of that kind. A delivery for a different request cannot satisfy the promise. These flags describe assumptions, never new timeouts or guarantees from a provider.

```sh
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json --require-progress
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json --require-progress --assume-signals
blood run plasmaflow.cli.main --frozen -- check examples/checks/review.json --require-progress --assume-signals --assume-operations
```

1. The first command exits 1. The safety rules hold, but a review can wait forever.
2. The second exits 1. A positive review can leave publication waiting for the operation reply.
3. The third exits 0. Under both delivery promises the finite workflow must return. A rejected review can still return `false`.

Use `--require-progress` to include eventual return in the exit status. `safety` and `progress` remain separate in the JSON report. A stall contains a redacted prefix, the worker endpoint reached by replaying it, and the condition the run can keep waiting for. The Blood API accepts `report.progress(.{ worker: true, timer: true, operation: false, signal: false })`, including changes to the worker or timer assumptions.

The [progress checker](../packages/certify/waits.blood) uses forward-only control flow. Every non-waiting transition increases the instruction index. The only possible infinite paths repeat a pending wait. This argument covers the finite submission and legal typed replies. Real delivery, provider truth, recovery behavior and lease scheduling have separate [verification obligations](proofs/index.md#workflow-verification-for-authors).

## Declare a check

Use [review.json](../examples/checks/review.json) as a complete template. The format is a UTF-8 JSON object with four supported fields.

| Field | Meaning |
| --- | --- |
| `format` | Required integer `1` |
| `project` | Required `plasmaflow.catalog.Project` with an immutable release, default workflow ID, and finite workflow declarations |
| `inputs` | Optional object of primitive values for workflow inputs |
| `task` | Optional object for fields whose origin is `Task` |

Each file must be a regular file of at most 262144 bytes. Whitespace, object field order and omitted schema defaults are accepted. Duplicate keys, unknown fields, excessive nesting and numbers that change representation during typed decoding fail validation. Each normalized project and admission pin must also fit its encoded size limit. The CLI uses representative run ID 1. For the size of an actual launch, pass the target run ID to `registry.inspect(selector, submission, run)`. Checked admission always prices the exact run.

Use Boolean, unsigned integer or string values in `inputs` and `task`. The catalog matches fields by their declared source, applies typed defaults, and rejects missing, extra or mistyped values. Use `--workflow ID` to replace the project’s default selection. The complete project goes through publication validation first, including unselected workflows. Callback entries need a registered implementation and cannot be checked offline.

An entry uses `{"Finite":{"0":[...]}}`. Instruction indices start at zero. Every destination is strictly forward. `Signal` and Boolean `Call` select `yes` or `no`. `Choose` compares a normalized input with a typed constant. `Record`, `Until` and unit `Call` have one continuation. `Return` carries a Boolean result. The `"0"` key encodes a positional variant field. A workflow with explicit `limits` must include `administrative_bytes`, usually `0` for a local finite run.

A declaration such as the following requires an earlier positive review whenever the worker is about to publish.

```json
{
  "name": "approval-first",
  "when": { "Before": { "0": "publish" } },
  "rule": { "Require": { "0": { "step": "gate", "branch": true } } }
}
```

Use `"Success"` for a trigger on `Return(true)` and `Forbid` for an earlier fact that must be absent. Omitting `branch` means the named step completed with any outcome. A Boolean branch may be named only for a branching instruction. The trigger itself has yet to complete, so its request cannot establish a prior fact. Property names must be distinct.

## Read the result

`check FILE [--workflow ID] [--paths N] [--require-progress] [--assume-signals] [--assume-operations] [--json]` prints an ordered result for each property. The JSON report has `format: 1` and carries the same status and exit code as the program.

| Exit | Status | Interpretation |
| --- | --- | --- |
| 0 | `proved` or `replayed` | The finite check completed and every declared property was exercised and held, or the selected replay reached a worker endpoint. |
| 1 | `violated` | A safety rule failed, or required progress failed. Inspect `counterexample` for safety and `progress.stall` for a repeating wait. |
| 2 | `invalid` | Correct the invocation, declaration, input or trace. The diagnostic includes a machine-readable error and a suggested correction. |
| 3 | `inconclusive` | A trigger was unreachable, a bound prevented a complete check, or the worker and reference disagreed. |
| 4 | `unavailable` | Reading a requested file or writing output failed. A failed output stream may prevent delivery of the diagnostic. |

For a script that needs the program’s precise exit status, build the executable with `blood build plasmaflow.cli.main --frozen -o plasmaflow` and invoke `./plasmaflow check FILE --json`. JSON output uses stdout for both results and diagnostics.

- `target` identifies the release, workflow revision and program. `scope` binds the check to finite worker decisions for this submission. An empty `properties` array means only the built-in checks ran.
- `limits` includes 128 instructions, 64 author properties, 4096 unfolded prefixes, and the selected run’s budgets. `evidence.maximum` reports upper bounds, including the total attempt budget along a path. `attempts_per_call` is a per-operation policy.
- `exhausted` means the finite search completed. A stopped search publishes no partial evidence. `error` distinguishes a prefix cap (`SearchLimit`), a resource or pin budget (`Limit`), and disagreement (`Divergence`). The checker never treats an unvisited trigger as proved. The admission pin must fit before the CLI can report a violation, replay an explicit trace or export a negative regression case.
- `stopped` locates an interrupted check. It includes a phase, a zero-based instruction when available, the number of prefixes counted during planning and the number actually matched by the worker. Counting can stop before the worker runs. An `AdmissionPin` failure happens after all prefixes match. Neither result carries partial evidence, edge exclusions or a witness. An unreachable trigger after a complete search has no stop position.
- `evidence.edges` counts declared control edges. `coverage.total` counts distinct edges reached under this submission. `evidence.transitions` counts traversals with multiplicity across the unfolded histories. `evidence.unreachable` lists zero-based instruction indices excluded by this input. A statically disconnected instruction is a declaration error with its index.
- `coverage.excluded` identifies each missing edge by zero-based instruction, step, branch, target and reason. `Input` means the submitted values selected the other arm. `UnreachableStep` means no path reached that step. Two outcomes sharing a destination still count separately. A stopped search reports no exclusions. The display limit applies only to paths.
- `coverage.paths` contains one shortest representative prefix for each displayed edge, in instruction order with false before true. `--paths N` accepts 0 through 64 and defaults to 8. `shown`, `omitted` and `truncated` describe display only. Any available index can still be replayed. A workflow returning immediately can have one terminal and no edges.
- `properties` preserves declaration order. Each entry carries a name, verdict, trigger count and optional reason. A concrete violation takes precedence over unreachable properties. The shortest failing prefix wins, with declaration order breaking ties across properties.

Try `check examples/checks/unreached.json`. The concrete input excludes the handoff branch. The checker identifies the unused `eligible=true` edge and the unreachable `submit` step, even with `--paths 0`. The search completes and the property remains inconclusive with zero checks. Changing `inputs.ready` to `true` exercises the trigger.

## Replay a witness

`replay FILE [--workflow ID] [--property NAME | --path N | --trace FILE] [--json]` uses the real worker and reconstructs its history from the same source and submission. No selector means the shortest failing property. `--path` uses one-based coverage indices. An explicit `--trace` takes the object stored in `counterexample.trace` or an element of `coverage.paths`.

```json
{ "steps": [{ "name": "gate", "branch": false }] }
```

The worker must request each named step in order with the matching branch kind. For a single continuation omit `branch` or use `null`. An empty array starts at entry. The final endpoint is either the next requested step or the Boolean return. A supplied prefix checks reachability. To establish a named violation, replay with `--property` against the corresponding declaration.

Reports exclude input and task values, request payloads, operation replies and source file paths. Treat identifiers, branch choices, coverage, return bits, and size bounds as observable. They can reveal information about sensitive submissions. Keep secrets out of names, and protect the source files and reports accordingly.

## Load a declaration from Blood

Pass the text of [review.json](../examples/checks/review.json) to [`Declaration.from_json`](../packages/catalog/declaration.blood). The catalog accepts the same document as the CLI. This example checks the default workflow without granting permission to run it.

```blood
pub fn inspect_review(text: str, run: u64) -> plasmaflow.certify.Inspection
    fails { plasmaflow.catalog.DeclarationError, plasmaflow.catalog.Error } {
    let source = plasmaflow.catalog.Declaration.from_json(text)?
    let selector = plasmaflow.catalog.Selector { project: source.project.release.clone() }
    let registry = plasmaflow.catalog.Registry.new()
    registry.publish(move source.project)?
    registry.inspect_with_replay(selector, source.submission, run)?
}
```

The caller owns file access. The parser accepts whitespace, reordered keys and omitted defaults. It rejects duplicate or unknown keys and checks the byte limit again after expanding defaults. The parser returns the project and submission. Publishing validates the release. [Checked admission](admission.md) still requires a proof for the chosen workflow, submission and run ID.

Treat the document as an authoring input. A live host must choose a trusted release and supply trusted task fields. A `task` member in a file records test data and cannot authenticate a caller. The [ownership check](proofs/index.md#workflow-verification-for-authors) covers both sources through worker activation.

## Reuse a check from Blood

Call [`Registry.inspect_with_replay`](../packages/catalog/diagnostics.blood) when several traces refer to the same workflow and submission. For example, with a registered workflow, a selected run ID and a submission, an application can replay its coverage paths.

```blood
let inspection = registry.inspect_with_replay(selector, submission, run)?
let report = inspection.report()
if report.proved() && !report.coverage.is_empty() {
    let endpoints = inspection.replay_all(report.coverage)?
    assert endpoints.len() == report.coverage.len()
}
```

`report()` borrows the diagnostic data. `into_report()` consumes the inspection and returns the serializable report. Keep the inspection itself local. Its private worker instructions include normalized input and request values.

- `inspection.replay(trace)` checks one legal prefix, including the empty prefix. A complete search with a violated property can replay its witness.
- `inspection.replay_all(traces)` checks 1 through 256 recipes in order. Each starts at the root with an empty history. The first invalid recipe fails the entire batch. An earlier error cannot affect another call.
- A stopped search, including one that exceeds the final pin budget, supplies no replay capability. Both methods return the underlying check error. The registry reports selection and input failures as `plasmaflow.catalog.Error`. Replay on a prepared inspection uses `plasmaflow.certify.Error`.

Replaying a trace checks the worker’s decisions for that trace. To confirm the status of an author property, also inspect its verdict and witness. The inspection cannot grant execution authority. The [replay proof](proofs/index.md#workflow-verification-for-authors) and [benchmarks](performance.md#finite-workflow-checks) cover independent starts, refusal and resource use.

## Save and replay regression cases

Export a passing workflow’s complete set of representative edge paths. Keep the fixture separate from the source and preserve a previous baseline until export succeeds.

```sh
blood run plasmaflow.cli.main --frozen -- cases examples/checks/review.json --json > review.cases.json
blood run plasmaflow.cli.main --frozen -- test examples/checks/review.json --cases review.cases.json --json
```

`cases` always writes a JSON fixture on success. `test` accepts the fixture through `--cases FILE`. Both commands accept `--workflow ID`. The ordinary export requires a complete check with all declared properties proved. It ignores the display limit of `check` and emits one shortest trace per reachable edge, together with the endpoint observed by the worker. A workflow that immediately returns has zero edges and one case with an empty trace.

`edges.declared` and `edges.reachable` expose input-dependent omissions. An input may exclude a `Choose` arm. Distinct outcomes of a Boolean operation or signal still require two ordered cases even when both lead to the same endpoint. An incomplete search or unvisited trigger prevents ordinary export. The checker must account for every edge reachable in this submission.

The suite carries a format version, release and workflow identifiers, program number, expectation, and a BLAKE3 fingerprint of the entire canonical project declaration. This detects a modified contract or program using the same identifiers. It also detects metadata-only edits. The fingerprint is public and grants no authenticity. Keep secrets in the separate submission and keep literals in the declaration suitable for a public fingerprint.

Supply the original source and submission to `test`. It validates metadata, recomputes the expected ordered traces, checks every step and branch, replays each case through the worker, and compares its final endpoint. The fixture contains no supplied input or task values or hashes of them. A different submission with identical behavior can pass. Keep the original inputs separately if their exact identity matters.

### Reproduce a known failure

Export and run a single negative regression by naming the same invariant in both commands.

```sh
blood run plasmaflow.cli.main --frozen -- cases examples/checks/broken.json --expect-violation approval-first --json > rejected.cases.json
blood run plasmaflow.cli.main --frozen -- test examples/checks/broken.json --cases rejected.cases.json --expect-violation approval-first --json
```

The checker must observe the named violation again. The saved case must match its shortest deterministic witness and the worker endpoint. A successful negative test reports `reproduced`. Its one case exercises that specific failure and makes no wider coverage claim.

| Exit | Regression command result |
| --- | --- |
| 0 | A fixture was exported, all ordinary cases `passed`, or an explicitly requested violation was `reproduced`. |
| 1 | An ordinary check found a violation, or the requested invariant held. |
| 2 | The request, release pin, expectation, case shape, trace order, endpoint or size was invalid. |
| 3 | The check was incomplete, a required trigger was unreachable, or reachable coverage could not be established. |
| 4 | File or output I/O failed. |

The file must contain all required fields. Empty, missing, reordered, duplicate or extra cases fail validation. Export is bounded by 256 cases and 262144 bytes including the trailing newline. Oversized suites fail as a whole. A failed command may still write a diagnostic to stdout. Only use redirected output as a fixture after exit 0.
