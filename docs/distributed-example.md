# A workflow across processes

[Example](../examples/distributed) · [TLS ownership](tls.md) · [Worker protocol](agent.md) · [Storage](storage.md)

A shipping workflow requests a postage quote, waits for a one-second packing window and records a manifest. A second worker picks up the timer after the first worker exits. The host can restart between those workers. Only the host opens the SQLite database.

## Run the restart check

Run `blood run distribution.main --release --frozen` after fetching the packages. With no arguments the example runs the restart check in a temporary directory.

From the repository root with the pinned Blood toolchain installed, run

```sh
blood pkg fetch
demo=$(mktemp -d)
blood build distribution.main --release --frozen -o "$demo/distribution"
cd "$demo"
pwd
./distribution check
```

The [check](../examples/distributed/check.blood) creates a temporary authority, server certificate and four independent credentials. It starts a host on a kernel-assigned loopback port and passes the address to separate processes.

1. The client starts one pinned shipment. The first worker obtains a lease, dispatches one quote and commits the timer. It exits without sending a release.
2. The check stops and reaps the host process. A new host opens the same database with SQLite `synchronous = FULL`. A second start with the original identity must preserve the sleeping run.
3. A replacement worker waits for the lease and timer to expire. It claims the next epoch, replays the quote and completes the manifest with zero provider calls.
4. A read-only process verifies the typed result. Its inspection triggers graceful shutdown. The check reaps the host and removes the temporary directory.

This exercises a process interruption after a committed wait. The quote is a repeatable, local calculation. The check makes no claim about exactly-once external writes or recovery from a power loss.

## Run the roles yourself

Stay in the private directory printed above. `setup` requires a fresh destination and issues a certificate valid for one hour. In the first terminal run

```sh
./distribution setup keys shipments.test
./distribution host 127.0.0.1:7400 keys/host shipments.db
```

Wait for the host to print its bound address. Open another terminal in the printed directory and run

```sh
./distribution start  127.0.0.1:7400 shipments.test keys/start
./distribution worker 127.0.0.1:7400 shipments.test keys/worker
./distribution resume 127.0.0.1:7400 shipments.test keys/resume
./distribution result 127.0.0.1:7400 shipments.test keys/result
```

The host stops after serving the completed result or times out after two minutes. Each worker takes one bounded turn. An empty queue permits another poll for up to 20 seconds. A failed RPC ends the turn. Use a fresh database to run another shipment. Remove the demo directory when finished.

## Move a role to another machine

Use an isolated test network and synchronized clocks. Bind the host to an explicit private address. Give callers that address and the DNS name in the certificate's subject alternative names. The address routes TCP. The name is checked independently during TLS.

| Directory | Accessible files | Permission |
| --- | --- | --- |
| `host` | `server.pem`, `server.key`, all four application keys | Own the listener, dispatch policy and journal |
| `start` | `ca.pem`, `start.key` | Start and inspect the pinned run |
| `worker` | `ca.pem`, `worker.key` | Execute the registered program and request a quote |
| `resume` | `ca.pem`, `resume.key` | Resume the program with no permission to request a new quote |
| `result` | `ca.pem`, `result.key` | Inspect that run only |

Mount only the role's directory read-only. Keep the host database on writable persistent storage. For externally provisioned files use a leaf-first PEM certificate chain, its unencrypted PEM private key, the trusted CA in PEM and a distinct random 32-byte binary key per principal. Protect the keys outside the protocol. No key material belongs on the command line.

The example uses server-authenticated TLS plus application credentials. The pinned [TLS implementation](https://github.com/anomalyco/blood/blob/v0.0.30/pkg/tls/README.md) is unaudited. Keep this exercise off public networks and away from production data.
