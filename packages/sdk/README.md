# plasmaflow

[Workflow example](../../examples/onboarding/workflow.blood) · [SDK contract](../../docs/sdk.md) · [Package map](../../docs/packages.md)

The SDK is the `plasmaflow` workspace package. It depends on the pure definition and replay libraries. It has no database, process or network capabilities.

- [`operation.blood`](operation.blood) defines typed requests and commands. An operation returns a JSON-decodable value. A command returns unit and checks for a `null` result. Constructing either value performs no external work.
- [`context.blood`](context.blood) exposes `step`, `settle`, `sleep` and `signal`. Use `?` to return control to the worker. A context is valid only for the current activation.

The [worker](../worker/worker.blood) owns context creation and finalization. A workflow receives an exclusive borrow. The [runtime](../runtime/runtime.blood) checks the consumed prefix before returning a proposal.

Use [rehearsal](../testing/testing.blood) to supply a handler and advance virtual time. The [client](../client/client.blood) constructs commands for an existing run.

## Handling a failed step

Use `ctx.step(name, call)?` to propagate a recorded failure. The worker proposes `.Fail` with the original zero-based ordinal, scoped address, disposition, reason and optional partial JSON. The runtime verifies that the callback exited and consumed the entire history. Catching the exit to finish normally or continue with another call causes a replay refusal.

Use `ctx.settle` to handle the same result as `Result<T, plasmaflow.definition.Failure>`. The outer `?` still propagates a suspension or refusal. The following workflow chooses a fallback after a definitive failure.

```blood
pub fn price(mut ctx: plasmaflow.Context, item: u64, fallback: u64) -> u64 fails { plasmaflow.Exit } {
    let request: plasmaflow.Call<u64> = plasmaflow.operation("quote", .Repeatable, item)
    let policy = plasmaflow.definition.Retry { attempts: 3, initial_ms: 100, maximum_ms: 500 }
    let quote = ctx.settle("get-price", move request, .Some(policy))?
    match quote {
        .Ok(value) => value,
        .Err(_) => fallback,
    }
}
```

The optional third argument of either method pins the attempt limit and backoff. The first execution counts as one attempt. Omitting the policy retains the run defaults. Changing the policy or switching between `step` and `settle` changes the recorded request and refuses replay. An interrupted or inconclusive operation has no settled failure to consume. Run cancellation remains under the engine's control.

See the [settlement tests](settlement_tests.blood), [finite replay checks](settlement_refinement_tests.blood) and [worker tests](../worker/failure_tests.blood).
