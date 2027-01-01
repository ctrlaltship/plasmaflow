# Publish after editorial review

[Workflow](workflow.blood) · [Operations](operations.blood) · [Scenarios](scenarios.blood) · [Tests](workflow_tests.blood)

An editor reviews *The winter issue*. Submitting the draft returns an immutable revision and a preview link. The workflow offers the editor two choices, `Approve` and `Reject`. Approval publishes exactly the revision the editor saw. Rejection returns the editor's note to the author.

Run all four scenarios from the repository root. They use a virtual clock and scripted replies, so no publishing service or real waiting is involved.

```sh
blood pkg fetch
blood run publication.main --frozen
blood test examples/publication --engine vm --frozen
```

| Scenario | Virtual elapsed time | Steps | Sends | Result |
| :--- | ---: | ---: | ---: | :--- |
| Editor approves | 12 min 0.2 s | 3 | 2 | Published at `/journal/winter-issue` |
| Editor rejects | 12 min | 2 | 1 | “Add a photo credit.” |
| No decision | 24 h | 2 | 1 | Review expired |
| Publish reply lost | 12 min 30.2 s | 3 | 2 | The original receipt confirms publication |

## Follow the decisions

The `review` step opens an [approval](../../docs/inbox.md#approvals-and-participants) for `winter-issue-r3`. Only `editor` can decide. The deadline comes from the workflow input as an absolute timestamp. Here the clock starts at zero and the review expires at 86,400,000 ms. A decision at that instant is already too late.

Both writes use `.Reconcile`. In the last scenario the publish reply is inconclusive. Thirty seconds later, evidence for the same attempt confirms the article URL. Removing that evidence leaves the run pending with two sends. A real provider adapter must be able to [resolve an interrupted write](../../docs/protocol.md#interrupted-operations).

Every run [replays its transcript](../../docs/authoring.md#rehearse-a-typed-workflow) and checks each proposed decision without sending either write again. The last test changes only the return value. Replay detects the mismatch at the final decision.
