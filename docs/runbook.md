# Kabbo release runbook

## Quick operator checks

The authenticated `/ops/metrics` response includes process-lifetime `actions` counters for client requests. `accepted` counts first-time accepted outcomes, `penalties` counts the subset that dealt a penalty card, and `duplicates` counts replayed acknowledgements separately. `rejectedByReason` groups first-time rejections by server reason. Compare two samples from the same process to see recent activity. These counters exclude internal bot moves and contain no room codes, credentials or card identities.

## Build and start

Use Node 26 and npm 11. Run from the repository root (on Windows PowerShell, use `npm.cmd` / `npx.cmd`). See [README.md](../README.md), [REQUIREMENTS.md](../REQUIREMENTS.md), [ARCHITECTURE.md](../ARCHITECTURE.md), and [release-evidence.md](release-evidence.md).

```powershell
npm ci
npm run typecheck         # typecheck:app + typecheck:tests
npm run typecheck:app     # tsc -b (app workspaces only; used by build/Docker)
npm run typecheck:tests   # tsc -p tsconfig.tests.json (strict tests)
npm test
npm run build
npm run e2e
docker build -t kabbo:review .
```

Run one application process. **In-memory failure policy:** the game keeps active rooms, invite codes, and guest sessions strictly in process memory with no persistence guarantee. Restarting or crashing the process drops active rooms and invalidates previous room codes and sessions. Confirm the restart window with operators and expect active tables to be interrupted.

Start the release image with the public HTTPS origin explicitly configured. Bind its published backend port to loopback. Supply the operator token through the host's secrets mechanism. A missing token disables the metrics route.

```powershell
$env:KABBO_ALLOWED_ORIGINS = 'https://play.example.com'
docker run --name kabbo --init --stop-timeout 75 -p 127.0.0.1:3001:3001 -e KABBO_ALLOWED_ORIGINS -e KABBO_OPERATOR_TOKEN -e DRAIN_GRACE_MS=60000 kabbo:review
```

Configure the container/orchestrator stop timeout above `DRAIN_GRACE_MS` plus teardown margin (default: `DRAIN_GRACE_MS=60000` ms with `--stop-timeout 75` seconds). On the first `SIGINT`/`SIGTERM`, `server/src/cli.ts` calls `drainAndClose(drainGraceMs)` to finish active matches naturally (without waiting on idle lobbies or finished rooms) up to the grace cap, then force-closes and cleans up timers. A repeated signal forces immediate `close()`.

### Drain Admission & Health/Readiness Contract

- `GET /health` (liveness): always returns `200 { ok: true }`, including during drain.
- `GET /ready` (readiness): returns `200 { ok: true, ready: true }` normally, and `503 { ok: false, ready: false, error: 'SHUTTING_DOWN' }` while draining.
- `POST /api/rooms` and `POST /api/rooms/:code/join`: return `503 { error: 'SHUTTING_DOWN' }` during drain.
- Socket.IO handshake during drain: authenticated reconnects to **active** matches are allowed; connects to non-active/lobby rooms are rejected with `Error('SHUTTING_DOWN')`.
- Match commands during drain: post-drain `START_MATCH` and `OPT_IN_REMATCH` reject with `ReasonCode: 'INVALID_PHASE'` (wire compatible); an in-flight `START_MATCH` enqueued before drain began completes safely.
- **Routing note:** Remove a draining instance from the new-room load balancer pool using `/ready`, while preserving sticky/direct routing for existing active-match reconnects until the drain completes.

An equivalent native process uses an existing build and these settings.

```powershell
$env:NODE_ENV = 'production'
$env:KABBO_BIND = '127.0.0.1'
$env:KABBO_TRUSTED_PROXY_IP = '127.0.0.1'
npm start
```

## HTTPS and WSS

Point the approved DNS name at the proxy and allow its HTTPS and certificate-validation ports. For a directly exposed Caddy proxy on the same host, use the following site block with the approved public name. Caddy handles certificate renewal and WebSocket upgrades. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https) and [reverse proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

```caddyfile
play.example.com {
    @operator path /ops/*
    respond @operator 404

    reverse_proxy 127.0.0.1:3001 {
        header_up X-Real-IP {remote_host}
    }
}
```

Set the application's trusted proxy IP to the proxy's **actual immediate backend peer address**. Docker networking can make that address different from the host loopback address. Enable this setting only where the backend is reachable exclusively by the trusted proxy and operators. The proxy must overwrite the incoming header. Without the setting, each backend peer shares one bootstrap rate limit. Confirm correct forwarding before release. Keep proxy request access logs disabled since join URLs contain invite codes. Use the application event log for startup, shutdown, request failures and corrupted room counts.

Use the public HTTPS URL to check the entry page, bundled assets, /health and a real browser's Socket.IO WebSocket transport. Use the private backend or an operator tunnel with an Authorization bearer token to check /ops/metrics. The route reports process CPU time, RSS, heap, event-loop lag, room and connection counts, timers, queue and limiter counts, and invariant failures. Metrics contain aggregate values. The queue histogram uses 1 ms buckets with overflow in bucket 501. Check healthy configuration by opening an idle connection, then starting a match from separate browsers.

## Isolated repeatable load trials

Start the same production build on a dedicated instance with an operator token of at least 32 characters. Pass --isolated-load to the CLI to declare the target and raise its bootstrap rate limit for the generator's one IP. Preserve default gameplay and cleanup timers. Use the production configuration without that flag for normal serving. Restrict access to the isolated instance. If the generator is remote, provide an HTTPS operator-only route for its metrics request and preserve WebSocket upgrades.

```powershell
# Target process
$env:NODE_ENV = 'production'
$env:KABBO_ALLOWED_ORIGINS = 'http://127.0.0.1:3201'
$env:PORT = '3201'
node --import tsx server/src/cli.ts --isolated-load
```

From a separate process with the same operator token and KABBO_LOAD_URL set to the isolated origin, capture stdout from each trial as JSON. Keep the instance empty between runs. Use the machine and process limits planned for the candidate. Commands below use the provisional thresholds from the plan.

```powershell
npm run load --silent -- --rooms=25 --players=4 --minutes=30 > 25x4.json
npm run load --silent -- --rooms=50 --players=2 --minutes=30 > 50x2.json
npm run load --silent -- --rooms=25 --players=4 --minutes=10 --rttMs=150 --jitterMs=40 > jitter.json
npm run load --silent -- --rooms=50 --players=2 --minutes=240 --churn > soak.json
```

The workload uses projected cards, chooses legal action sequences, and exercises powers and burst guesses that can produce normal game penalties. It checks the acknowledgments and reconciles accepted actions with the revision received by another seat. The driver adds client-side delay independently to outbound actions, inbound acknowledgments and inbound state. WebSocket byte counters come from the generator's socket and include WebSocket framing. TLS overhead and HTTP bootstrap traffic are outside those counters. Cleanup waits for the production reconnect window. Keep logs and trial JSON together with the build identity and host configuration.

Pass `--rssLimitMiB` with the actual memory limit when validating a host. The driver then fails a trial when the application process's peak RSS reaches 80% of that limit. Use a fresh process for each trial and keep the generator on a separate machine for candidate host measurements.

For local verification after `npm run build`, run `node scripts/run-local-load-matrix.mjs` from the workspace. It runs the two 30-minute trials and the four-hour churn trial sequentially on dedicated loopback port 3201, with a fresh server process and operator token for each trial. The status file and timestamped progress logs and JSON results are under `evidence/m8/`. To repeat just one trial, pass its name from the status file without the timestamp.

For a long Windows run, keep the machine on AC power with the lid open. To protect an active matrix from idle standby, use `scripts/hold-local-load-awake.ps1 -MatrixProcessId <pid>`. It holds a temporary system power request for the life of the given matrix process. Windows can end these requests on battery power in Modern Standby. Closing the lid can still suspend the machine. The generator flags a sample gap longer than 30 seconds within the active measurement window. [Windows power requests](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-powersetrequest) · [Execution state behavior](https://learn.microsoft.com/en-us/windows/desktop/api/winbase/nf-winbase-setthreadexecutionstate).

On Windows, the local matrix launcher waits for AC power before starting the four-hour trial. Use `--allow-battery` to override that behavior when the machine has enough battery capacity for the entire run.

## Release and recovery

Record the regional RTT, idle connection result, restart check, trial percentiles, peak RSS as a fraction of the real memory limit, CPU headroom, and sampled post-cleanup heap floors. Obtain current all-in cost including traffic for the approved candidate host. Compare with the agreed budget. Treat unexpected action results, missing acknowledgments, hidden projection, stalled rooms, duplicate effects, invariant failures and resources above baseline after cleanup as failures.

On incidents, capture protected aggregate metrics, route users to maintenance if necessary, and stop the process gracefully. Roll back by starting the previously reviewed image and configuration. Verify /health and create a fresh test room before reopening traffic. Investigate queue waits, serialization, fan-out and host saturation against captured samples before changing the architecture.
