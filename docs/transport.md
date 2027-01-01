# Authenticated loopback transport

[Protocol](protocol.md) · [Encrypted connections](tls.md) · [SDK](sdk.md) · [Remote worker](agent.md) · [Live contract](../integration/transport)

The [transport package](../packages/transport) implements one authenticated RPC over a pair of finite byte streams. The [network package](../adapters/network) owns connection deadlines, readiness, admission and the exchange of authenticated messages. The [loopback adapter](../adapters/transport) restricts TCP to a local address and owns the byte stream. A remote control call enters the same `plasmaflow.api.Gateway` service as a local call. A worker enters `plasmaflow.transport.Workers.dispatch` with an authenticated numeric identity and an opaque UTF-8 payload.

## Run the checks

```sh
blood test packages/transport adapters/network adapters/transport --engine vm --frozen
blood test packages/transport adapters/network adapters/transport --engine native --release --frozen
blood run transportcheck.main --release --frozen
blood bench integration/transport --frozen --samples 21 --warmup-ms 100 --min-ms 200
```

The [failure tests](../adapters/network/exchange_tests.blood) check all four methods at each of the four I/O boundaries with three errors. They count attempted operations and check that loss after a request write cannot cause a retry. The [frame tests](../adapters/network/packet_tests.blood) split fixed messages and prefixes at every byte and include a header coalesced with the body.

The executable binds a kernel-assigned port on IPv4 loopback. Scoped client tasks receive fresh credentials through a bounded channel. The server owns the listener, memory journal, timed gateway and a worker probe. The exercise covers duplicate start and cancellation, pause and resume, an out-of-scope program, unauthorized inbox writes, forged reviewer and author names, a valid publication, stale commands, a stalled peer, incompatible versions, a wrong secret, a 256 KiB worker message, oversized requests and replies, a pre-cancelled listener, shutdown while reading a request and graceful drain of an admitted call. An unresolved provider operation survives the listener lifetime and completes under the [recovery contract](../integration/recovery).

## Trust boundary

**Use this profile on a trusted local machine for development and testing.** The adapter exposes no address parameter. Both listen and connect use `127.0.0.1`. HMAC authenticates integrity and possession of a shared secret. Payloads, identities, frame sizes and timing remain visible. For an isolated cross-host test, use the [TLS adapter](tls.md) with an explicit reference name and trust store. The loopback adapter always stays local.

The implementation uses Blood's `std.crypto.HmacSha256`, `std.crypto.ct_eq_fixed`, `std.crypto.Secret` and the operating system random source. The toolchain marks its cryptography as early and unaudited. The protocol and these primitives have no production security certification. The finite proofs assume the authentication primitive and fresh nonces work as specified.

One listener serves one application namespace. Provision a distinct, uniformly random 32-byte key for each nonzero principal ID and endpoint. The registry rejects an all-zero key, duplicate IDs, duplicate keys and more than 256 principals. Provision secrets outside the wire protocol. Store them in an access-controlled secret store. Close each linear credential or transfer it to a registry, then close the registry after all borrowers finish. Its keys are wiped on close. The caller owns cleanup of any source copies used for provisioning. The code emits no key, authentication tag or payload in diagnostics. Rotate credentials by replacing the registry and draining the previous listener.

| Role | Authority at this listener |
| --- | --- |
| `.Reader(scope)` | Inspect runs in scope. |
| `.Client(scope)` | Launch, inspect, pause, resume, cancel and send legacy signals in scope. Each inbox write also needs an explicit route. |
| `.Messenger` | Only the granted inbox writes. A nonempty policy is required. |
| `.Worker` | Only the worker method. The registered ID becomes the worker identity. |

Choose `.Run(handle)` for a single run and program pair or `.Program(id)` for every run of a specified program. Neither option authorizes another program. The admission host must bind each numeric program ID to the exact permitted code, version and manifest. A client cannot acquire a lease or report a worker result. Its expected lease epoch is a write precondition.

An inbox grant names one exact run and program. A signal names a channel and optional key, with absence matching only absence. A vote names an approval. A publication names a news key. Ask, answer, post and end each name a session and generation. An answer also names the question. The configured actor must equal the supplied decision actor or post author byte for byte. The inbox still checks the offered reviewers, choices, schema, deadlines, session validity and duplicate identity. A policy permits up to 64 distinct grants. Activate a new generation by installing a corresponding new grant.

## Wiring

The [credential fixture](../integration/transport/principals.blood) shows key transfer and teardown. Create a client key from its own secret bytes. A layer borrows it for the duration of a call or a group of calls.

```blood
let credential = plasmaflow.transport.Credential.new(client_id, move key_bytes)?
defer credential.close()
provide { plasmaflow.loopback.Gateway(.{ port }, credential) } {
    let run = plasmaflow.client.launch(request)?
    let view = plasmaflow.client.inspect(run)?
}
```

On the server, each registered credential is consumed, including on rejected registration. The following grant permits only votes on one approval.

```blood
let registry = plasmaflow.transport.Registry.new()
defer registry.close()
let key = plasmaflow.transport.Credential.new(reviewer_id, move reviewer_bytes)?
registry.add(.Messenger, move key, .Some(.{
    actor: "Ada",
    grants: [.{ target: handle, route: .Decide("review") }],
}))?
```

A listener is a linear resource. Calling `listener.serve(registry, stop)?` spends it and closes the socket on exit. Use `listener.close()?` to release one that never starts. The host can share a `std.tasks.CancelSource` with its control task. The [live host](../integration/transport/main.blood) shows the enclosing service layers and scoped task join.

Use `plasmaflow.loopback.Clock` with `plasmaflow.durable.TimedGateway` on remote ingress. The server assigns the control time in Unix milliseconds. A repeated key with an identical request recovers the first receipt even when the client supplies another timestamp. The journal and worker implementation remain host-provided. A worker client provides `plasmaflow.loopback.Workers(.{ port }, credential)`. It calls `plasmaflow.transport.Workers.dispatch(worker, payload)` with its own ID. The worker service owns bounded schema decoding, program matching, lease and session checks, command deduplication and one-time execution authority. Authentication alone grants no permission to invoke a provider.

## Message exchange

Each connection carries one request. Integer fields are unsigned and big-endian.

| Leg | Bytes |
| --- | --- |
| Client greeting | Principal ID (8), minimum and maximum versions (2 each), client nonce (32). |
| Server challenge | Selected version (2), server nonce (32), HMAC-SHA-256 (32). |
| Request | Total length (4), method (1), UTF-8 payload, HMAC-SHA-256 (32). |
| Reply | Total length (4), outcome (1), UTF-8 payload, HMAC-SHA-256 (32). |

Version 1 is the only supported version. The selected version is 1 when offered and 0 on incompatibility. Each side generates its own 32-byte nonce per connection. The challenge authenticates the complete greeting and its own selection and nonce. The client verifies it before sending application data. Requests and replies each authenticate the preceding tag and their own complete length, code and payload. The domain strings are `plasmaflow/challenge`, `plasmaflow/request` and `plasmaflow/reply` respectively. The signed input is the domain, then the fixed-length context, then the current bytes preceding their tag.

Method codes 1 through 4 select launch, inspection, control and worker dispatch. Successful replies have code 0. Code 1 carries a canonical API error. The gateway uses exact typed Blood JSON encodings. Unrecognized fields, duplicate object keys and alternate encodings cannot change a decoded request. A worker payload passes through unchanged. The application must enforce its own schema before mutating worker state.

The size limit is 4 MiB per application payload in either direction, plus 37 bytes of framing. The receiver checks the length prefix before accumulating the body. An oversized local request returns `.Limit` before connecting. An oversized service result produces a signed `.Limit` after the service ran. Handle such a result as potentially committed. A malformed or unauthenticated frame never reaches the service. An unverified or lost reply after transmission gives `.UnknownCommit` for a write or worker call and `.Unavailable` for an inspection. Resolve uncertain writes using their original durable identities. No transport path retries a call or reconstructs a send permission.

## Lifecycle and pressure

The default `serve` method handles one accepted connection at a time. The only waiting queue is the operating system's TCP backlog. The default requested backlog is 16, configurable from 1 to 128. The kernel determines exact queue behavior. There is no unbounded task creation or in-process request queue. A slow peer on a serial listener can delay all callers until its deadline.

Use [`serve_concurrent`](concurrent-ingress.md) with an explicitly shareable application to process up to 64 calls at a time. Keep a database connection with its owner. A lane can open a fresh connection, lease from a compatible pool or route a sealed request to [one journal owner](concurrent-ingress.md#keep-one-journal-owner). The listener checks the reply against the original request before signing it.

The default I/O budget is five seconds, configurable from 1 to 60,000 milliseconds. Connect, negotiation, partial reads and partial writes share one monotonic budget. A stalled peer cannot refresh it with partial frames. Both clients and listeners poll for cancellation at intervals of at most 20 ms while waiting for socket readiness, including connection establishment. A `std.tasks.CancelSource` requests graceful stop. The owner checks it after authentication and before entering a service. An admitted synchronous call may finish and send its reply within the remaining budget. The listener, accepted descriptors and poll queues are released on structured exits. A disconnected caller never cancels a workflow.

Host-supplied gateway and worker calls must bound their own I/O and cooperate with shutdown. The listener cannot preempt arbitrary synchronous application code. A supervisor that hard-stops a process must use durable reconciliation on restart. The transport carries neither durable lease authority nor a worker's outstanding provider obligations.

## Measuring framing and authentication

The [native workloads](../integration/transport/benchmarks.blood) exercise both sides of version selection, request and reply authentication, the worker probe and exact reply comparison for 32-byte and 4,096-byte bodies. They use fixed synthetic keys and nonces on in-memory buffers. No socket, entropy acquisition, journal I/O or worker scheduling is timed. Each successful iteration contributes the reply length to a checksum.

## Verification scope

The [RPC refinement](../packages/transport/refinement_tests.blood) exhausts 144 edges from one initial state at depth 1. It crosses four roles, four methods and nine delivery classes, including forwarding, refusal before dispatch and a lost reply after transfer. It compares both the admitted typed invocation and the returned bytes or failure with direct local calls. An elevated reader key, dispatch after refusal and false certainty after transfer must each violate the specification. Channel scheduling and socket delivery are tested separately.

The [inbox refinement](../packages/transport/access_tests.blood) exhausts 85 edges from one initial state at depth 1. It covers every grant and command pair, missing grants, changed runs, programs, routes, authors, generations, question IDs and absent signal keys. A policy that trusts a submitted author must fail. [Scope tests](../packages/transport/scope_tests.blood) exercise run and program equality classes for both client and reader scopes. [Separate regression tests](../packages/transport/replay_tests.blood) exercise request and response replay between connections, truncated messages, a changed version offer and teardown before dispatch.

These are finite checks over explicit representatives. Socket behavior, arbitrary byte strings, real entropy, cryptographic assumptions, durable multi-host scheduling and application-specific worker semantics are outside the proved domains.
