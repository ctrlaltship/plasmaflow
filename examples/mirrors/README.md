# Publish to two mirrors

[Workflow](workflow.blood) · [Operations](operations.blood) · [Scenario](scenario.blood) · [Tests](workflow_tests.blood)

Upload `atlas.zip` to two regions. Prefer the mirror that finishes first, but publish a download manifest only when both paths are available.

## Run both orders

From the repository root, run

```sh
blood pkg fetch
blood run mirrors.main --frozen
```

The example runs the same workflow twice with a virtual clock. Only the completion times and expected manifest change. Each run checks the exact upload and publication requests, then replays its recorded decisions without contacting a storage provider.

| Virtual time | East first | West first |
| --- | --- | --- |
| 0 ms | Start both uploads | Start both uploads |
| 120 ms | East finishes. West is still uploading. | West finishes. East is still uploading. |
| 310 ms | West finishes. Publish with east preferred. | East finishes. Publish with west preferred. |
| 340 ms | Manifest confirmed | Manifest confirmed |

`ctx.race` records the first completion. The other upload keeps running. `ctx.join("both-copies", [east, west])` returns the results in handle order, so `copies[0]` always describes east. Both manifests contain `east/atlas.zip` and `west/atlas.zip`. Only the preferred mirror changes.

## When a copy fails

A failure can win the race. The workflow waits for both outcomes and returns `Withheld` for the first unsuccessful region in join order. It sends no publication request. If the publication itself is refused, the workflow fails with the provider's recorded reason.

Both uploads and publication use [reconciliation](../../docs/protocol.md#interrupted-operations). If a publication reply is lost, the workflow waits for evidence about that attempt. The recovery test adds a confirmation at 420 ms. The run finishes with three dispatches and four observations.

```sh
blood test examples/mirrors --engine vm --frozen
blood test examples/mirrors --engine native --release --frozen
```
