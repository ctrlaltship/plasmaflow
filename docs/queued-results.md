# The cost of handing calls to one owner

[Listener ownership](concurrent-ingress.md) · [Benchmark](../integration/networkbench/queued.blood) · [Queue](../packages/server/queue.blood)

Two clients sent authenticated 4 KiB worker requests to the same two-lane listener configuration. Direct dispatch ran the echo on each lane. Queued dispatch handed the same work to one owner through a queue with two slots. Across 30 pairs per profile, the median queued rate was **92.9% of direct throughput on loopback** and **99.2% over TLS**, calculated within each pair.

A single owner lets the listener keep a journal connection or cache confined to one task. This experiment isolates the handoff. The owner held a local counter and processed the same echo as the direct route. There was no journal I/O, workflow execution or external provider.

## Reproduce

```sh
BLOOD_THREADS=4 blood run networkbench.main --release --frozen -- queued
```

The command emits 24 JSON records. Each record identifies the route and queue capacity, counts verified replies, and includes the [two-client measurements](../integration/networkbench/concurrent.blood). The queued records also include owner totals. The [single-client](performance.md#authenticated-network-calls) and [serial versus concurrent](concurrent-ingress.md#two-client-measurement) commands keep their existing output formats.

Each process runs six pairs for each profile, alternating the first route. Both routes run their listener and two clients in a child scope. With queued dispatch the parent runs `Owner.run()` and joins the listener before releasing its sending endpoint. A fresh socket carries each RPC. TLS includes a new handshake and certificate check each time.

Each client sends ten warmups and waits at a barrier. Both then send 100 timed requests with distinct payloads. The benchmark checks the entire reply. A failed echo, an interrupted or rejected call, disjoint client intervals, a wrong listener count or a queued owner count other than 220 invalidates the run.

## Results

Five fresh release processes ran on a shared Apple M4 Pro with 14 logical cores and 48 GiB RAM, macOS 26.7.5 arm64, Blood 0.0.28 (`43475fb3`) and four pool threads. All **26,400 replies** matched, including 2,400 warmups. The owner handled all 13,200 queued calls.

| Profile | Dispatch | Calls/s, median | Calls/s, range | p50, µs | p95, µs |
| --- | --- | ---: | ---: | ---: | ---: |
| Loopback | Direct | 17,669 | 8,964–21,946 | 105.6 | 150.7 |
| Loopback | Queued | 17,078.5 | 5,871–21,894 | 109.7 | 156.7 |
| TLS | Direct | 6,671 | 3,261–7,116 | 294.8 | 349.5 |
| TLS | Queued | 6,495 | 3,752–7,459 | 303.2 | 355.8 |

Each trial measures 200 calls from the first client's start to the last client's finish, including response checks. The latency columns show the median of 60 client percentiles per row. Each client times a single call before checking the reply. The median of paired rate ratios uses elapsed times directly and can differ from the ratio of the two rate medians.

The one-minute host load ranged from 42.98 to 44.59 at process boundaries. Queued dispatch led in 10 of 30 loopback pairs and 14 of 30 TLS pairs. The queued-to-direct rate ratio ranged from 0.586 to 2.329 on loopback and 0.733 to 1.412 on TLS. Contention makes these timings unsuitable for a fixed performance threshold.

## Allocation scope

Client medians held across all trials on both routes. Loopback used 14 allocations and 17,333 bytes per call. TLS used 24 allocations and 38,414 bytes. Median client buffer copies were zero.

The queued path also measures cumulative allocation on the owner thread during `Owner.run()`, including all 220 calls and shutdown. These totals include runtime activity on that thread and exclude work measured on other threads. Direct dispatch has no separate owner. The counters cannot establish the additional memory cost of the queue or peak process memory.

| Profile | Owner allocations, median | Range | Owner bytes, median | Range |
| --- | ---: | ---: | ---: | ---: |
| Loopback | 317 | 248–417 | 928,488 | 910,272–954,888 |
| TLS | 334.5 | 259–431 | 933,108 | 913,176–958,584 |

<details>
<summary>All paired rates in calls per second</summary>

| Process | Pair | First route | Loopback direct | Loopback queued | TLS direct | TLS queued |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 1 | 0 | Direct | 8,964 | 20,878 | 6,849 | 6,760 |
| 1 | 1 | Queued | 21,102 | 20,518 | 6,635 | 7,134 |
| 1 | 2 | Direct | 17,603 | 16,435 | 7,116 | 6,850 |
| 1 | 3 | Queued | 17,072 | 14,951 | 5,313 | 6,256 |
| 1 | 4 | Direct | 21,117 | 21,612 | 6,480 | 7,016 |
| 1 | 5 | Queued | 21,682 | 19,827 | 6,663 | 7,459 |
| 2 | 0 | Direct | 9,486 | 18,314 | 5,738 | 4,209 |
| 2 | 1 | Queued | 15,103 | 11,942 | 6,685 | 6,502 |
| 2 | 2 | Direct | 19,836 | 16,883 | 4,999 | 6,588 |
| 2 | 3 | Queued | 17,544 | 15,357 | 6,963 | 6,462 |
| 2 | 4 | Direct | 21,946 | 18,534 | 6,935 | 6,747 |
| 2 | 5 | Queued | 20,373 | 16,382 | 6,679 | 6,349 |
| 3 | 0 | Direct | 20,048 | 16,463 | 6,888 | 6,167 |
| 3 | 1 | Queued | 19,869 | 18,372 | 5,410 | 6,845 |
| 3 | 2 | Direct | 21,603 | 20,308 | 7,086 | 6,522 |
| 3 | 3 | Queued | 18,445 | 19,915 | 7,058 | 6,549 |
| 3 | 4 | Direct | 17,234 | 17,728 | 6,187 | 6,162 |
| 3 | 5 | Queued | 15,697 | 17,778 | 5,525 | 6,160 |
| 4 | 0 | Direct | 14,995 | 14,757 | 6,789 | 7,072 |
| 4 | 1 | Queued | 17,735 | 17,274 | 6,788 | 7,204 |
| 4 | 2 | Direct | 17,987 | 20,750 | 6,693 | 6,488 |
| 4 | 3 | Queued | 17,363 | 15,375 | 4,497 | 6,350 |
| 4 | 4 | Direct | 10,019 | 5,871 | 3,261 | 3,752 |
| 4 | 5 | Queued | 13,030 | 8,449 | 4,330 | 5,776 |
| 5 | 0 | Direct | 16,372 | 16,443 | 6,398 | 6,855 |
| 5 | 1 | Queued | 15,254 | 17,855 | 6,888 | 6,099 |
| 5 | 2 | Direct | 17,554 | 10,515 | 6,994 | 6,305 |
| 5 | 3 | Queued | 21,609 | 21,894 | 6,142 | 6,678 |
| 5 | 4 | Direct | 19,694 | 14,414 | 6,840 | 6,409 |
| 5 | 5 | Queued | 18,690 | 14,734 | 6,568 | 6,470 |

</details>
