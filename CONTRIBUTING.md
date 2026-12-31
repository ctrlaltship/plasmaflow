# Contributing to plasmaflow

Start with the [architecture](docs/architecture.md), the [package policy](tools/boundaries/policy.blood) and the [verification ledger](docs/proofs/index.md). Each transition has a single owner and each package has explicit dependencies.

## Make one behavior reviewable

- Put orchestration in the workflow, external effects in operations and commit decisions in the engine. Keep provider code, host capabilities and database selection at the edge.
- Name the invariant before changing the implementation. Show successful, refused, duplicate, interrupted and cancelled paths where applicable.
- Keep functions focused. Prefer owned values at handoff and bounded borrows while reading. Avoid speculative abstractions, unbounded allocations and silent fallbacks.
- Declare only dependencies used directly. A new edge must respect the topological order, including tests. Explain why any capability grant is necessary.
- Change a model and its implementation correspondence check together. Keep negative controls. Update proof claims only to the scope established by the evidence.
- Include before and after measurements for hot paths. Report input size, compiler, host, timing spread, allocation behavior and the correctness checks used.

## Validate

Run the [test matrix](docs/testing.md), exercise both stores for persistence changes and keep [the executable example](examples/onboarding/workflow.blood) synchronized with the README. For a new public API, document which component owns it, how it fails and how callers release its resources.

[SDK contract](docs/sdk.md) · [Storage](docs/storage.md) · [Benchmarks](docs/performance.md) · [MIT license](LICENSE)
