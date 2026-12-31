# plasmaflow

[Workflow example](../../examples/onboarding/workflow.blood) · [SDK contract](../../docs/sdk.md) · [Package map](../../docs/packages.md)

The SDK is the `plasmaflow` workspace package. It depends on the pure definition and replay libraries. It has no database, process or network capabilities.

- [`operation.blood`](operation.blood) defines typed requests and commands. An operation returns a JSON-decodable value. A command returns unit and checks for a `null` result. Constructing either value performs no external work.
- [`context.blood`](context.blood) exposes `step`, `sleep` and `signal`. Use `?` to return control to the worker. A context is valid only for the current activation.

The [worker](../worker/worker.blood) owns context creation and finalization. A workflow receives an exclusive borrow. The [runtime](../runtime/runtime.blood) checks the consumed prefix before returning a proposal.

Use [rehearsal](../testing/testing.blood) to supply a handler and advance virtual time. The [client](../client/client.blood) constructs commands for an existing run.
