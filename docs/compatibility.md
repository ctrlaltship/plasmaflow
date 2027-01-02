# Compare finite releases

Use this check before planning a [version change](protocol.md#stop-retry-and-version-change). For one concrete submission, it checks whether both workers can consume every admitted history unchanged and make the same next decision at every prefix.

The check runs offline, with no callbacks, providers, journal or clock. An equivalent result grants no execution or migration authority. A real migration still needs a separately authorized binding, a validated transformation of actual stored state, and a check of any outstanding effects, permissions and ownership.

## Compare two author files

Run these examples from the repository root.

```sh
blood run plasmaflow.cli.main --frozen -- compare examples/checks/review.json examples/checks/review-reordered.json
blood run plasmaflow.cli.main --frozen -- compare examples/checks/review.json examples/checks/review-updated-operation.json --json
```

The [reordered release](../examples/checks/review-reordered.json) moves the rejection exit ahead of the publication call. The check matches all four decision pairs and three replies. The [updated operation](../examples/checks/review-updated-operation.json) changes the publication contract’s version. Both workers still accept the approval, but they would call different operation versions. The second command intentionally reports `different` with reason `OperationContract`.

Both files follow the [workflow checker format](checks.md#declare-a-check). Each must be a regular UTF-8 file of at most 262144 bytes. Supply identical `inputs` and `task` objects in both files. Key order is immaterial. A change to a type, value or source rejects the comparison. The registry then checks both declarations under one common submission, including defaulted values and the selected subject. As with `check`, pin sizing uses run ID 1.

`compare OLD NEW [--workflow ID] [--candidate-workflow ID] [--max-pairs N] [--json]` resolves each project's default workflow independently. Use `--workflow` to select the same ID in both files and `--candidate-workflow` to override just the second choice. Supply `--max-pairs` with a decimal integer from 1 through 4096 to set the search bound. Both declarations share one registry. Identical releases may be compared against themselves. A changed immutable definition requires a new version, and a new workflow version needs a unique program ID.

| Exit | Status | How to use the result |
| --- | --- | --- |
| 0 | `equivalent` | Read `evidence` for pair, reply, prefix and terminal counts. |
| 1 | `different` | Inspect the shortest difference and both replay recipes in `counterexample`. |
| 2 | `invalid` | Correct options, files, release conflicts, mismatched submissions or declarations. |
| 3 | `inconclusive` | Check `side` and `error`. A limit, unexercised property or failed invariant prevents a comparison. |
| 4 | `unavailable` | Check file access and the output stream. |

For a script, build the executable with `blood build plasmaflow.cli.main --frozen -o plasmaflow` and invoke `./plasmaflow compare OLD NEW --json`. JSON output uses stdout and includes `format`, `status` and `exit`. A completed comparison names both resolved workflow versions and program IDs. The diagnostic only indicates the affected side when the checker can identify it.

The second example’s `counterexample.original.prefix` and `counterexample.candidate.prefix` both contain the following trace. Save each side’s own prefix as a trace file for `replay FILE --trace TRACE_FILE`. Equal history bytes can have different trace annotations.

```json
{"steps":[{"name":"gate","branch":true}]}
```

Both replays stop before `publish`. Running the comparison again checks the operation identity at that point. To exercise incomplete results, compare the first pair with `--max-pairs 3`. Comparing [review.json](../examples/checks/review.json) with [broken.json](../examples/checks/broken.json) reports `Candidate` and `Violated`. Use `check` on the broken release to inspect the failed property.

## Compare published workflows

Use a registry containing both immutable releases. In a function that can fail with `plasmaflow.catalog.Error`, choose one of these entry points.

```blood
let original = plasmaflow.catalog.Selector {
    project: .{ id: "requests", version: "2026" },
}
let candidate = plasmaflow.catalog.Selector {
    project: .{ id: "requests", version: "2027" }, workflow: .Some("review"),
}
let fresh = registry.compare(original, candidate, submission, 53)?
let existing = registry.compare_pin(start, candidate)?
```

- `compare` normalizes the submission under each declaration. It requires the same named, typed values and resolved subject. Declaration order may differ. The run ID defaults to 1 and must be valid.
- `compare_pin` revalidates the original finite `api.Start` through `Registry.restore` and uses its run ID. It supplies all previously materialized values, including defaults, through their declared input and task sources. If a candidate changes a default, an omitted field can fail the fresh comparison while an existing pin still compares under its original value.
- Both forms resolve default workflow selections. The `ReleaseComparison` includes `original` and `candidate` pins with project ID and version, workflow ID and version, and program ID. Its `result` is the compatibility verdict. Before searching for either a difference or equivalence, the catalog resolves each side’s placement requirements and prices its complete canonical start against the journal budget.
- Missing releases, invalid selectors, callback entries, invalid submissions, changed pins and placement conflicts return catalog errors. Both workflows must be finite. Conditional placement and required capabilities can differ. The host must authorize the selected candidate independently.

## Compare finite programs directly

For a standalone check, supply a `plasmaflow.certify.FiniteRelease` per side and a single vector of normalized `Argument` values. Each release contains code, a signature, limits and optional invariants. The defaults cover a finite workflow with no parameters, operations or administrative writes. This API has no catalog, start pin or placement information.

```blood
let original = plasmaflow.certify.FiniteRelease { code: [
    .Signal { name: "gate", channel: "vote", branch: .{ yes: 1, no: 1 } },
    .Return(true),
] }
let candidate = plasmaflow.certify.FiniteRelease { code: [
    .Signal { name: "gate", channel: "vote", branch: .{ yes: 2, no: 1 } },
    .Return(true), .Return(true),
] }
assert plasmaflow.certify.compare(original, candidate, []) is .Equivalent(proof)
    && proof.pairs == 3 && proof.transitions == 2

candidate.code[2] = .Return(false)
assert plasmaflow.certify.compare(original, candidate, []) is .Different(witness)
    && witness.reason == .Exit && witness.original.prefix.steps[0].branch == .Some(true)
```

The original merges the two outcomes. Splitting them into separate identical exits preserves behavior. Changing the second exit gives a one-delivery witness, `gate=true`.

The catalog uses `prepare_comparison` to separate concrete verification from the paired search. The returned `PreparedComparison` exposes read-only `original_evidence()` and `candidate_evidence()` for sizing both pins. `PreparedComparison.evaluate(move pair)` consumes the checked pair and completes the search without repeating worker verification. A preparation failure identifies the affected side and reason.

## Read the verdict

| Result | Meaning |
| --- | --- |
| `Equivalent(proof)` | Both concrete worker checks and every reachable pair of continuations passed. `pairs` counts distinct paired instruction indices. `transitions` counts matched replies including both values when branches rejoin. `original` and `candidate` contain separate admission evidence with unfolded prefix and terminal counts. |
| `Different(witness)` | The first differing observation has a shortest replayable prefix. The reason distinguishes addresses, action kinds, operation contracts, arguments, retry policy, channels, deadlines, recorded values, deliveries and exits. |
| `Inconclusive { side, error }` | One of the individual checks or the paired search could not establish equivalence. Source errors, invalid or unexercised invariants, failed invariants, resource limits and divergence all preclude equivalence. Use [the workflow checker](checks.md) for individual policy findings. |

Each side of a witness includes its zero-based instruction index, optional request name and a trace ending just before the difference. A terminal instruction has no request name. An empty trace means the releases already differ at entry. Equal-length alternatives use false before true. The checker replays both traces through the worker before returning them.

Use `registry.replay(selector, submission, location.prefix)` or `plasmaflow.certify.replay(code, signature, normalized, limits, location.prefix)` with the corresponding side and the same effective values. Each endpoint identifies a pending request or a Boolean return. Rerun the comparison to verify a mismatch such as different arguments under equal request names.

Reports omit raw inputs, record contents, operation payloads and private source text. Release identifiers, authored names, path choices, instruction indices and resource counts remain visible. These can reveal control flow. Keep sensitive data out of names and restrict report access accordingly.

## What the proof covers

1. Each side validates the entire finite declaration, including branches excluded by this input. It prices every reachable path and checks each declared safety invariant at every reachable trigger. Every trigger must be exercised.
2. The checker compares the actual worker’s decision with the reference semantics on **every unfolded prefix**. A refusal, unread suffix or missing terminal fails the check. Input-dependent decisions have one concrete outcome. Signals and Boolean calls admit both Boolean replies. Unit calls and records take `null`, and a timer takes `Elapsed`.
3. Starting from the paired entry, a breadth-first search checks exact request order, name, scope, occurrence, depth, action, channel, absolute deadline, serialized values and Boolean exits. A reachable call must also match its name, operation version, input and output types, codec, recovery, descriptor and attempt ceiling. The search pairs successors by concrete reply, preserving different diagnostic trace annotations where necessary.
4. For fixed arguments, the finite instruction and its matching reply determine the entire continuation. The two concrete checks establish this correspondence even when earlier paths differ. Each paired instruction therefore needs expansion once. Equal next decisions and equal reply sets with paired successors establish equality for every suffix by induction over the strictly forward targets. The queue retains only the first predecessor per pair. Its breadth-first order gives shortest witnesses.

The checker admits up to 128 instructions and 4096 unfolded prefixes per release. The optional final `max_pairs` argument accepts 1 through 4096 and defaults to 4096. Exceeding either search bound gives `SearchLimit`. Insufficient run or start capacity gives `Limit`. Finite workflows require an explicit administrative byte limit and disallow operator-initiated retry budgets. Sufficient unused budget may differ. No truncated search can return `Equivalent`.

This is an identity check on the finite worker history. It makes no claim about other inputs, arbitrary callbacks, implementation behavior behind a versioned operation, effects outside the history, provider retries, cancellation, wall-clock scheduling or eventual completion. An inconclusive observation or fenced absence supplies no new worker reply. Definitive provider failure payloads are outside the finite profile.

## Verification and cost

Run the [behavior and witness tests](../packages/certify/compatibility_tests.blood), [bounded refinement](../packages/certify/compatibility_refinement_tests.blood), [catalog checks](../packages/catalog/compatibility_tests.blood) and [CLI tests](../tools/plasmaflow/compare_tests.blood) together.

```sh
blood test packages/certify/compatibility_tests.blood packages/certify/compatibility_refinement_tests.blood packages/catalog/compatibility_tests.blood tools/plasmaflow/compare_tests.blood --engine vm --frozen
blood bench packages/certify -k compatibility --samples 21 --warmup-ms 100 --min-ms 200 --frozen
```

The refinement exhausts 64 actions from one model state. It crosses all four Boolean response functions on each side with two candidate layouts and two binding versions. The independent oracle checks equality, an entry mismatch or the first differing reply. Omitting a version change or ignoring a changed true result must each produce a conformance failure.

Each [benchmark](../packages/certify/bench_compatibility_tests.blood) includes validation and all 63 worker activations on each release, followed by the paired search. Five Boolean gates produce 32 terminal histories per side. The equivalent case checks seven pairs and ten transitions. The mismatch case additionally replays both five-step witnesses. The measured section excludes catalog lookup and start encoding.

| Workload | Median per comparison | p95 per comparison |
| --- | ---: | ---: |
| Equivalent releases | 62.940 µs | 478.252 µs |
| Exit mismatch with replay | 108.761 µs | 530.775 µs |

Blood 0.0.28 used an optimized native build on a heavily loaded shared Apple M4 Pro host. Peak process RSS was 1.9 MiB in both cases. These are batch statistics over 21 samples. The percentiles describe this fixture and machine load.
