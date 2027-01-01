# Encrypted client and worker calls

[Process example](distributed-example.md) · [Wire protocol](transport.md) · [Worker contract](agent.md) · [Adapter](../adapters/tls)

The `plasmaflow.tls` adapter carries one authenticated RPC over one TLS 1.3 connection. A client or worker needs a socket address, a certificate name, trusted roots and its own application credential. Only the host needs a journal. The [shipping example](distributed-example.md) restarts a SQLite host between two workers.

**Use isolated test networks and synthetic data.** The pinned [Blood TLS library](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/tls/README.md) is early and unaudited. The example uses its `tls.Unaudited` layer. The engine's formal results assume the transport primitives behave as specified. They establish no production security guarantee.

```mermaid
flowchart LR
    Client["Client or worker"] -->|"TLS 1.3 · plasmaflow/1"| Listener["TLS listener"]
    Listener --> Session["One authenticated RPC"]
    Session -->|"Client role"| Gateway["Control gateway"]
    Session -->|"Worker role"| Host["Lease and task dispatcher"]
    Gateway --> Journal["Journal"]
    Host --> Journal
    Local["Local development"] -->|"Loopback TCP"| Session
```

## Client ownership

Configure routing and identity independently. Dial an explicit IP and port. Supply the expected DNS name or IP literal separately for certificate validation. The adapter rejects port zero, an empty trust store and malformed names. Both ends require the `plasmaflow/1` application protocol. TLS failures close the connection without a plaintext retry.

```blood
let roots = tls.TrustStore.from_pem(ca_pem)?
let endpoint = plasmaflow.tls.Endpoint.open(address, "shipments.test", move roots, .{})?
defer endpoint.close()
let key = plasmaflow.transport.Credential.new(worker_id, move key_bytes)?
defer key.close()
provide { plasmaflow.tls.Workers(endpoint, key) } {
    let page = plasmaflow.agent.poll(config, 16)?
}
```

The enclosing application supplies the host services, TLS provider, agent clock and halt policy. The [worker entry](../examples/distributed/client.blood) shows the full composition. Supply `plasmaflow.tls.Gateway(endpoint, key)` to use the normal [client API](../examples/distributed/client.blood) with a client credential. Both layers borrow the endpoint and key. Close them after all calls have joined. The endpoint retains trusted roots. Every call performs a fresh handshake, checks the certificate at the current wall time and uses fresh application nonces.

## Server ownership

```blood
let identity = tls.ServerIdentity.from_pem(chain_pem, key_pem, [])?
let listener = plasmaflow.tls.listen(address, move identity, .{ backlog: 16 })?
let stats = listener.serve(registry, stop)?
```

The [host](../examples/distributed/host.blood) supplies the registry, clock, journal, control gateway, worker policy and TLS layer. An explicit bind address is required. Port zero requests a kernel-selected port, available from `listener.port()`. The listener consumes the private key even on a failed bind. Protect and wipe any source key material separately. Call `listener.close()?` if it never starts. Otherwise `serve` consumes it, prepares one server identity for the lifetime of the listener and releases it on exit. An invalid identity fails before the first admission.

This profile authenticates the server with a certificate. It authenticates the caller with the [existing per-principal challenge](transport.md#trust-boundary) inside that connection. There are no client certificates. The registry assigns the role, allowed runs and inbox routes. The dispatcher independently checks the exact program, lease, execution and operation grants. Keep a separate key for each principal. The example grants the replacement worker no authority to request another quote.

## Deadlines and failure

| Boundary | Result |
| --- | --- |
| Local configuration or payload validation | Reject before connecting. |
| Connect, TLS handshake or challenge fails | No application request is sent. Certificate rejection gives `.Denied`. A missing required application protocol closes the connection. |
| Request write attempted, reply lost or invalid | `.UnknownCommit` for mutations and worker calls, `.Unavailable` for inspection. Reconcile under the original durable identities. |
| Authenticated reply received | Its outcome stands even if the peer disconnects during shutdown. |

A monotonic budget covers connection, handshake, challenge, reads and writes. Network readiness waits check for cancellation at intervals of at most 20 ms. A synchronous application call must enforce its own deadline. A stop request prevents new admissions and gives each admitted reply the remainder of its existing budget. Each side drains application ciphertext before returning success. It attempts TLS write shutdown once without extending the deadline.

By default `serve` handles one connection at a time. The kernel backlog bounds waiting peers. A slow peer can delay other callers until its deadline. A host with shareable application state can use [bounded concurrent listeners](concurrent-ingress.md) to let other callers make progress. Size the worker's lease and its independent renewal policy for queueing and handshake costs. Payloads remain bounded by the [wire contract](transport.md#message-exchange). The receiver validates a complete prefix, grows incrementally and reserves the remaining body only after receiving at least 64 KiB.

## Run the checks

```sh
blood run tlscheck.main --release --frozen
blood run distribution.main --release --frozen -- check
BLOOD_THREADS=2 blood run networkbench.main --release --frozen
```

The [TLS exercise](../integration/tls) checks a wrong server name, an unrelated trust root, a wrong application key, role separation, incompatible application versions, cancellation, a silent peer, multi-record input and shutdown. The [process check](../examples/distributed/check.blood) runs real roles on loopback. The [benchmark](../integration/networkbench) validates every reply before reporting [timing and client allocations](performance.md#authenticated-network-calls). These measurements include connection setup and exclude storage and provider work.
