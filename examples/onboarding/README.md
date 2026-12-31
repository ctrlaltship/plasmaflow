# Customer onboarding

[Read the workflow](workflow.blood) · [Operation declarations](operations.blood) · [Simulated services](simulation.blood) · [Tests](workflow_tests.blood)

From the repository root, run

```sh
blood pkg fetch
blood run onboarding.main --frozen
```

Both customers start a trial. One upgrades before the end of the first week. The examples share one workflow function, with different plan lookup results.

| Virtual time | Trial | Upgraded |
| :--- | :--- | :--- |
| Day 0 | Create account, send welcome, record timer | Create account, send welcome, record timer |
| Day 7 | Check plan, send reminder | Check plan and finish |
| Mailbox | Two messages | One message |

Every activation begins with a fresh context. Recorded results satisfy completed steps during replay. The successful trial run takes six activations, including the final return. Its five recorded steps include the timer. No external accounts are created and no email leaves the process.

The example's operation handlers are local test doubles. A live handler for a non-repeatable operation must also implement [recovery from an uncertain send](../../docs/protocol.md#interrupted-operations).
