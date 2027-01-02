# Control frames for an authorized run

[`wire`](../packages/wire/wire.blood) encodes one `api.Request` for [`server.dispatch`](../packages/server/server.blood). The host authenticates the caller and selects the authorized in-memory run before dispatch. The [authenticated transport](transport.md) owns remote client and worker calls.

```blood
fn cancel(mut run: plasmaflow.engine.Run) -> plasmaflow.api.Status
    fails { plasmaflow.wire.Error, plasmaflow.server.Error } {
    let request = plasmaflow.client.cancel(run.fence())
    let frame = plasmaflow.wire.encode(move request)?
    plasmaflow.server.dispatch(mut run, frame)?
}
```

The encoder consumes the request, measures the complete escaped JSON envelope and returns an owned string. The maximum is 65,536 bytes inclusive. The decoder borrows those bytes and returns an owned request. Dispatch checks the supplied fence against the selected run before applying the command.

## Compatibility

Version 1 and the encoder's output bytes are unchanged. Readers now enforce the [canonical typed codec](../packages/codec/json.blood). Producers that assemble JSON by hand should migrate to `wire.encode` or emit its exact bytes. Whitespace, reordered keys, omitted defaults, extra members, duplicate keys and alternate escape spellings can cause previously accepted frames to be refused. A signal payload stays an opaque string at this boundary.

| First failing check | Dispatch result |
| --- | --- |
| Frame longer than 65,536 bytes, including malformed input | `.Frame(.TooLarge)` |
| Invalid JSON, unsupported structure, excessive nesting or noncanonical bytes | `.Frame(.Malformed)` |
| A canonical envelope with a supported request shape and a version other than 1 | `.Frame(.UnsupportedVersion)` |
| A version 1 command refused by the selected run | `.Refused(reason)` |

Frame errors precede all run changes. A version 1 request can still fail an engine check, for example when it names an older revision or the wrong signal channel.

## Choosing an encoding bound

[`codec.encode(value, limit)`](../packages/codec/encode.blood) borrows a typed value and returns an owned JSON string. The byte limit is inclusive. A value that exceeds it fails with `.TooLarge` before the encoder allocates the result. For a limit of 512 bytes or less, the standard JSON writer counts the complete value in the same fixed buffer used for canonical comparisons. A permitted result can be copied straight from that buffer. Larger limits retain the counting pass and the standard encoder.

The [version 1 command match](../packages/wire/wire.blood) selects a bound without inspecting payload bytes. Pause, resume and cancel contain only a fixed tag and a fence. Including the longest tag, the fixed JSON syntax occupies 96 bytes. Each of four fence values adds at most 20 decimal digits. The maximum is 176 bytes. A [fixture](../packages/wire/wire_tests.blood) sets every fence field to its largest possible value for all three commands. Signals and inbox messages keep the full 65,536-byte limit.

The [encoder tests](../packages/codec/encode_tests.blood) check 50 combinations of string content and encoded width, including multibyte characters and escapes across the buffer boundary. Each case must reproduce the standard encoder at the exact limit and above it. A limit one byte too small must cause a refusal without allocating.

## Verification scope

The [finite model](../tests/wire_contract_tests.blood) offers [24 frame cases](../tests/wire_frames_tests.blood) at a signal wait and again after pause. The [refinement](../tests/wire_refinement_tests.blood) compares each result with real dispatch and checks the run identity, revision, epoch, status, pause state, runnable time, signal history and inbox receipt. For a run still waiting, it checks that the original channel can accept the signal. Both graphs contain 9 states and 48 transitions at depth 2. Their terminal states mark the end of each experiment.

Cases include all five command kinds, four fence mismatches, malformed and ambiguous JSON, unsupported versions and escaped signal frames of 65,535, 65,536 and 65,537 bytes. Three negative controls require counterexamples for mutating a rejected run, reporting an unsupported version as malformed and rejecting an exact fit. The [allocation check](../packages/wire/wire_tests.blood) gives oversized encoding zero heap allocations and zero buffer copies after request construction.

This finite check covers the stated inputs and observed state. Authentication, storage and delivery are outside its scope.

```sh
BLOOD_NO_VERDICT_CACHE=1 blood test packages/codec packages/wire tests --engine vm --frozen
BLOOD_NO_VERDICT_CACHE=1 blood test packages/codec packages/wire tests --engine native --release --frozen
```

## Baseline cost of canonical framing

The [round-trip benchmark](../packages/wire/bench_tests.blood) checks a 100-byte pause frame and rejection of a signal whose payload contains 32,768 newline bytes. These measurements compare the previous implementation with the canonical reader and a counting pass for every control, before the fixed-command optimization. Both variants check every result. The signal measurement includes a copy of the input owned by each call.

| Workload | Median ns | Range ns | Allocations | Heap bytes |
| --- | ---: | ---: | ---: | ---: |
| Pause, previous | 128 | 123–1,137 | 1 | 136 |
| Pause, canonical | 416 | 343–2,106 | 2 | 656 |
| Oversized signal, previous | 67,457 | 67,340–476,413 | 2 | 98,455 |
| Oversized signal, canonical | 21,024 | 13,478–66,586 | 1 | 32,776 |

The stricter round trip adds a heap allocation. Oversized rejection avoids allocating the escaped frame. The [raw measurements](results/control-frames.json) cover 21 release samples per workload on an Apple M4 Pro running macOS arm64 with Blood 0.0.28. Other jobs shared the machine, so absolute times varied widely.

```sh
blood bench packages/wire --samples 21 --warmup-ms 100 --min-ms 500 --frozen --json
```

## Cost of selecting the encoding bound

The [paired benchmark](../packages/wire/bench_encode_tests.blood) measures encoding a prepared envelope. It compares each emitted frame with the standard encoder's bytes. Request construction and decoding are outside the timed section. Each path made one heap allocation with zero buffer copies per call.

The [raw results](results/control-encoding.json) include 101 release samples per case with Blood 0.0.28 on the same host. Times are medians, with the full range in parentheses. Other jobs shared the machine and some batches experienced long delays.

| Frame | Count first, ns | Select by bound, ns | Heap bytes |
| --- | ---: | ---: | ---: |
| Pause, 100 bytes | 70.4 (65.0–12,904.5) | 57.7 (52.1–5,762.0) | 136 |
| Cancel, 176 bytes | 79.0 (78.3–4,174.9) | 64.9 (59.8–11,974.8) | 200 |
| Signal, 512 bytes | 191.7 (185.2–16,734.7) | 189.2 (178.4–15,716.2) | 520 |
| Signal, 513 bytes | 177.2 (173.2–7,252.5) | 190.5 (187.7–33,643.0) | 521 |
| Signal, 4,096 bytes | 699.8 (688.7–67,027.5) | 701.5 (658.4–102,317.0) | 4,104 |

Both fixed commands took about 18% less time at the median. Signals use a counting pass under either policy. The 513-byte case measured 7.5% slower with bound selection, while the 512-byte and 4,096-byte medians differed by less than 2%.

```sh
blood bench packages/wire -k bench_encode_ --samples 101 --warmup-ms 100 --min-ms 100 --frozen --json
```
