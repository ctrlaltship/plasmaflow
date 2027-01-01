# Incremental dispatch host

[Remote worker](agent.md) · [Transport](transport.md) · [Implementation](../packages/dispatch/cache.blood) · [Executable checks](../integration/dispatchcache)

Use `plasmaflow.dispatch.Host` for direct journal replay. Use `plasmaflow.dispatch.CachedHost(.{})` when repeated reads or decisions justify retaining recently used prefixes. Both layers serve the same worker RPC. Each request still obtains the current journal head and checks permission, ownership and any expected fence.

## Bind a cache to one journal

Create the host once within the lifetime of a single journal instance and namespace. Reuse it for successive requests. This fragment assumes the enclosing application has provided the journal, queue, server clock, API gateway and socket services.

```blood
provide {
    plasmaflow.dispatch.Registered(programs),
    plasmaflow.dispatch.CachedHost(.{ slots: 16, bytes: 67108864 })
} {
    let listener = plasmaflow.loopback.listen(.{ port })?
    listener.serve(registry, stop)?
}
```

The cache closes every retained linear session when the block exits, including on failure. Give a replaced journal or restored database a new host scope. The incremental reader relies on an append-only journal with an immutable prefix. It checks revision monotonicity and the resulting full fence. It cannot detect storage that silently rewrites old events while preserving the same head.

The default run budget is 16 slots and 64 MiB. The maximum is 256 slots and 512 MiB across all retained state. Each slot receives the total divided by the slot count, rounded down. Zero slots, a budget smaller than the slot count and values above either maximum fail with `.Limit` at initialization. The charge is the sum of canonical journal event bytes, including reserved cleanup and recovery writes, and the canonical byte count of the completed history. Container overhead, allocator rounding and active calls contribute additional process memory.

For workloads with child runs or locks, `coordinator_bytes` reserves a separate allowance for [one coordinator projection](remote-coordination.md#bound-the-coordinator-cache). It defaults to zero. A 64 MiB run budget plus `coordinator_bytes: 1048576` permits at most 65 MiB of retained canonical data. The host checks for parent ownership even when a run began independently. A peer can register a child after the first lease. Every applicable work and confirmation check refreshes the projection from the journal head, and a busy or oversized projection falls back to fresh replay.

## Ownership and validation

The worker, run and program select one slot. A hit transfers a linear session out of that slot. A nonblocking per-slot lock protects only the ownership transfer. A busy slot falls back to opening a fresh session. Journal access, policy checks, command processing and disposal happen outside the locks.

1. Check program access. On a hit, refresh from the current journal head, folding only unseen records. A miss restores from the first record.
2. Check the immutable workflow pin and any pending operation against the current access policy. Validate worker ownership and compare the caller's full fence where required.
3. Apply a request through the regular journal compare-and-swap path. Only the acknowledgment of a freshly authorized dispatch can grant execution. Before sending, the worker confirms its exact revision, current lease and authority with the host.
4. After successful encoding, retain the session only under a live matching lease, within its byte allocation and outside a pause. A collision can evict an older prefix. A failed operation closes the checked-out session.

The cache retains no authenticated credentials, access approvals, standalone permits or RPC responses. A later owner can recover a pending obligation without gaining the previous worker's dispatch authority. A read or page after release, expiry or completion fails with `.Stale`. The final mutation acknowledgment still carries the terminal status and any output.

## Check the behavior and measure it

```sh
blood run dispatchcachecheck.main --release --frozen
```

The [lifecycle checks](../integration/dispatchcache/contracts.blood) exercise both hosts against the memory journal. They cover pause and resume from another writer, release, ownership transfer, reuse of a worker ID, an outstanding provider call, stale evidence and closure. A [traced journal](../integration/dispatchcache/probe.blood) exposes stored records at controlled heads. The [retention checks](../integration/dispatchcache/retention.blood) verify every head read and admission, a suffix-only refresh, grant revocation, storage failure, epoch mismatch, rollback, expiry, collisions, exact byte limits and cache teardown.

The [timed batches](../integration/dispatchcache/batch.blood) use identically seeded instances of `plasmaflow.memory.Journal` with the same worker, run, program, lease, clock and request bytes. A batch starts with four or 256 completed steps. Each pair alternates which variant runs first. Both variants perform one untimed read before 16 measured calls. The executable verifies every reply byte and reopens the journal to check the final step count and revision.

The read workload returns the immutable start and current state. The page workload returns the last four completed entries. The append workload commits 16 successive decisions with increasing exact fences. Timing covers direct worker dispatch, decoding, policy evaluation, journal access, encoding and output collection. It excludes seeding, the warm-up read, sockets, authentication, provider execution and database I/O.

The program prints JSON with medians and nearest-rank p95 values over 21 batches per variant, plus median allocation counts and allocated bytes. Times describe per-call averages within batches. These [original measurements](results/dispatch-cache.json) came from a shared host running Blood 0.0.28 before worker format 2. See [the paired comparison](performance.md#worker-dispatch) for current allocation costs. Scheduling noise affected the upper tail.

| Initial steps | Call | Direct median / p95 (ns) | Cached median / p95 (ns) | Allocations per call, direct / cached |
| ---: | --- | ---: | ---: | ---: |
| 4 | Read | 8,838 / 9,018 | 1,622 / 1,645 | 34 / 3 |
| 4 | Page | 9,343 / 9,973 | 2,145 / 2,190 | 35 / 4 |
| 4 | Append | 20,544 / 21,106 | 3,213 / 3,237 | 80 / 8 |
| 256 | Read | 371,768 / 4,069,614 | 1,791 / 1,966 | 1,314 / 3 |
| 256 | Page | 369,572 / 5,506,078 | 2,335 / 2,414 | 1,315 / 4 |
| 256 | Append | 487,476 / 6,148,072 | 3,434 / 8,778 | 1,358 / 8 |

These results support warm reuse on the tested in-memory workloads. Cold opens, collisions, large suffixes and storage latency can dominate other deployments. Wall-clock values are observations. The checks enforce correctness and bounded retention independently of timing.
