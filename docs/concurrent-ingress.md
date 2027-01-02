# Bounded concurrent listeners

[Loopback](transport.md) · [TLS](tls.md) · [Live checks](../integration/ingress) · [Workload](../integration/networkbench)

Use `listener.serve_concurrent(registry, stop, width)` when the host can process independent calls at the same time. A slow handshake occupies one lane. Another lane can keep serving workers. `listener.serve(registry, stop)` remains the default for hosts with a single journal or cache owner.

## Connect an application

Both adapters use [the same listener](../adapters/network/lanes.blood). The concurrent entry requires a task pool and one shareable [application service](../packages/transport/application.blood).

Custom listeners now implement `plasmaflow.transport.Application` in place of `plasmaflow.network.Application`. This keeps socket access out of the server package.

The [example host](../integration/ingress/host.blood) keeps shared counters in atomics and binds separate gateway and worker layers for each call. The caller owns the stop source and gives the host a share so a handler can request a graceful shutdown.

```blood
provide { Host(stop.share()) } {
    let listener = plasmaflow.loopback.listen(.{})?
    let stats = listener.serve_concurrent(registry, stop, 2)?
}
```

The service receives a zero-based lane index and an owned `plasmaflow.transport.Call`. The lane handles one call at a time. Use the index for lane-local resources. Requests for the same workflow can reach different lanes. Keep the durable journal consistent across all lanes and enforce the same lease and operation checks on each. There is no ordering or fairness guarantee between connections.

The transport authenticates the frame, checks the role and scope, and decodes the request before invoking the service. Requests refused at this boundary bypass the service. A handler provides `plasmaflow.api.Gateway` and `plasmaflow.transport.Workers` and consumes the call with `call.dispatch()`. The transport retains the credential and signs the response. A reply for another request produces `.UnknownCommit` for a mutation or worker call and `.Unavailable` for inspection. No request is automatically retried.

## Keep one journal owner

For a single connection or dispatch cache, put the [bounded queue](../packages/server/queue.blood) between the listener and the task that owns the journal. Network lanes can authenticate other clients while a peer is stalled. Only the owner calls the gateway or worker service. The [TLS host](../integration/replicas/listener.blood) uses this pattern for SQLite and PostgreSQL.

```blood
let (owner, calls) = plasmaflow.server.bind(width)?
defer calls.release()
let replies = scope {
    let listener = fork { serve_network(keys, stop, now, width, calls.share())? }
    owner.run()
    std.tasks.Task.join(move listener)?
}
```

Inside `serve_network`, install `plasmaflow.server.Queued(move calls)` around listener setup and `serve_concurrent`. Exiting that layer closes admission and wakes the owner even when setup fails. Keep one listener per binding. Run the owner on the task that provides `plasmaflow.api.Gateway` and `plasmaflow.transport.Workers`. Use a task pool that can run the network lanes and the owner concurrently.

`bind` accepts 1 through 64 waiting calls. A lane submits exactly one authenticated call and waits for its own reply. A full or closed queue returns a signed `.Unavailable` before dispatch. `owner.run()` processes accepted calls in channel order. `owner.close()` refuses calls left in an unstarted queue. Both consume the owner. Stop a running listener with `stop.cancel()` and join it before releasing its resources.

The [reply channel](../packages/server/transfer.blood) is private to one request. A lost reply after transfer makes a worker request or mutation uncertain. An inspection can be retried. The connection deadline still bounds the reply write. A client timeout cannot withdraw an admitted call, and a slow database call delays everyone waiting for the owner. Bound the service's execution time separately.

### Share the journal with scheduled work

Use [`owner.turn(wait_ms)`](../packages/server/turn.blood) to service at most one call and keep the owner. Pass `.Some(0)` for a poll, a positive number of milliseconds for a bounded wait, or `.None` to wait for input or closure. The wait applies only while the queue is empty.

| Result | Next step |
| --- | --- |
| `.Served` | One handler ran. Notify any local projection that may need refreshing. |
| `.Idle` | The wait expired. Check scheduled work again. |
| `.Closed` | The queue drained after closure or the scope was cancelled. Leave the loop. |

Use `defer owner.close()` when driving turns yourself. The [two-host example](../integration/replicas/service.blood) runs one [child driver](remote-coordination.md#drive-the-host) turn before every queue turn. It polls the queue between consecutive maintenance steps, so neither queue must drain before the other gets service. The host chooses how to handle denied intents and service errors. On error, close the owner, signal the listener and join it before returning. The listener can otherwise stay in its accept loop.

## Resource limits and shutdown

- Choose a width from 1 through `plasmaflow.network.MAX_LANES` (64). Any other value fails with `.Invalid`. A width above `std.tasks.Tasks.width()` fails with `.Unavailable`. Both failures consume the listener.
- Each lane owns at most one accepted socket and its poll registration. The kernel backlog bounds waiting clients. Size memory for simultaneous [bounded requests and replies](transport.md#message-exchange), including any TLS buffers and handler state.
- The listener serializes readiness and accept. The lane releases that lock before registering the peer, negotiating TLS or invoking the application.
- Call `stop.cancel()` to stop admission. Readiness waits check cancellation every 20 ms or sooner. An accept-loop failure signals the other lanes without cancelling the caller's stop source.
- Each admitted call may send its reply within the original connection budget. Cancelling the enclosing task scope can still interrupt that write. A synchronous handler must bound its own work.
- The listener joins all lanes before releasing its socket and prepared TLS identity. Keep the registry and stop source alive until that join returns, then close each. A peer failure contributes to the returned counters. A listener failure fails the group.

The returned counters distinguish authenticated replies, including signed refusals, from rejected frames and interrupted peers. Use `listener.close()?` to release a listener that never starts.

### Implementing an adapter

`plasmaflow.network.Lanes.open(move listener, width)?` transfers ownership of the low-level listener. Start exactly one `lanes.run(index, stop, handle)` per index in a scoped task group. The handler takes sole ownership of each connection. A duplicate index fails with `.Conflict` and an invalid index with `.Invalid`. Both signal the other lanes. Join all tasks before passing the complete result vector to `lanes.finish(results)?`. That call aggregates counts and releases the pool, including on failure. Use `lanes.close()?` to release an unused pool.

[Loopback](../adapters/transport/server.blood) and [TLS](../adapters/tls/server.blood) pass their stream operations to `plasmaflow.network.answer_with`. This helper owns authentication and deadline checks. It borrows the registry and stream while `Authenticated.dispatch_with` consumes the authenticated request. The adapter closes the stream on every exit. The [TLS trust assumptions](tls.md) still apply.

## Verification

```sh
blood test adapters/network packages/transport packages/server packages/dispatch integration/networkbench --engine vm --frozen
blood test adapters/network packages/transport packages/server packages/dispatch integration/networkbench --engine native --release --frozen
BLOOD_THREADS=4 blood run ingresscheck.main --release --frozen
BLOOD_THREADS=2 blood bench integration/transport --frozen --samples 9 --warmup-ms 100 --min-ms 100 --json
BLOOD_THREADS=4 blood run networkbench.main --release --frozen -- concurrent
```

The [finite check](../adapters/network/lane_tests.blood) compares the lane claim operation to an independent arithmetic model for every occupied set at widths 1 through 8. It covers 510 sets and 4,096 transitions, including duplicate and out-of-range claims. Separate tests reach lane 63, reject partial groups and [return a different call's reply](../packages/transport/dispatch_tests.blood) deliberately. These checks cover lane assignment and reply routing. They do not prove scheduler fairness, network progress or handler safety.

The [live check](../integration/ingress) holds one silent socket open with a 30-second budget on each adapter. Another peer disconnects immediately. The next client must receive a signed refusal and two worker replies with five-second client budgets. The final handler requests shutdown before sending its reply. A separate pair must enter both handlers before either can finish. Other checks cover invalid width, a pre-cancelled listener, a repeated lane index and cancelling the task scope during socket waits.

The [single-owner check](../integration/ingress/queued.blood) repeats the stalled-peer case using a task-local counter. In the [pressure test](../integration/ingress/pressure.blood), two authenticated clients compete for a queue of one before the owner can start. One must receive a signed refusal. Draining the queue must invoke the handler once. Closing it instead must refuse the remaining call. A separate [wait check](../integration/ingress/queued.blood) exercises polling, timeouts, closure and cancellation while the queue is empty.

For the cost of serializing dispatch while keeping both lanes active, see the [paired single-owner results](queued-results.md).

## Two-client measurement

The `concurrent` argument selects the paired run. The benchmark uses the `Env` grant for argument parsing and requires at least two task workers for this mode. With no arguments the [single-client workload](performance.md#authenticated-network-calls) stays unchanged.

Each of six pairs alternates which listener mode runs first. Both clients use fresh local connections for every authenticated 4 KiB request and matching reply. TLS performs a fresh handshake. After ten warmups per client, both wait at a barrier and make 100 timed calls each. Stale, malformed or missing replies, unexpected server counts and disjoint client intervals invalidate a trial.

Throughput counts 200 verified calls from the earlier start until the later finish, including reply comparisons. The per-client p50 and p95 exclude those comparisons. Allocation counters measure the client thread only. No journal or external operation runs in this workload.

### Recorded results

Across three release processes, each profile ran 18 alternating pairs on a shared Apple M4 Pro with Blood 0.0.28 and four pool threads. All 15,840 replies matched, including 1,440 warmups. The [measurement record](results/concurrent-ingress.json) gives the individual paired rates and timing ranges. Each latency is the median of 36 per-client percentiles.

| Profile | Lanes | Median calls/s | Range, calls/s | p50, µs | p95, µs | Client allocations | Client bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Loopback | 1 | 2,117.0 | 543–10,509 | 463 | 2,907 | 14 | 17,333 |
| Loopback | 2 | 2,052.5 | 363–10,875 | 567 | 2,652 | 14 | 17,333 |
| TLS | 1 | 980.0 | 313–3,656 | 1,320 | 5,495 | 24 | 38,414 |
| TLS | 2 | 1,255.5 | 397–2,316 | 862 | 4,681 | 24 | 38,414 |

Two lanes delivered higher throughput in 11 of 18 pairs for each profile. The wide ranges under contention preclude a general speedup claim. The live check establishes that a worker can finish while another connection stalls. Measure throughput under the intended load before choosing a width.

The [serial in-memory benchmark](../integration/transport/benchmarks.blood) covers the full authenticated worker exchange without sockets. The original implementation and the default dispatch path both used seven allocations per call, 568 bytes at 32 B and 28,957 bytes at 4 KiB, with zero buffer copies. Their response checksums matched. The default socket run also preserved all six [client allocation medians](performance.md#authenticated-network-calls).
