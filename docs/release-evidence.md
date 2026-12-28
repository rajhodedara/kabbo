# Milestone 8 release evidence

**Release validation incomplete.** Local engineering checks and hosted sign-off have separate evidence. This workspace has no approved candidate host or spending limit.

## Build and environment

- Baseline commit 20080b3 with the existing uncommitted UI redesign, bot implementation and the M8 changes.
- Windows 11, Intel Core i5-12450H, 12 logical processors and about 15.7 GiB visible RAM. Node 26.13.0 and npm 11.20.0.
- Vite 6.4.6 output entry index-B6uRgkWK.js. SHA-256 B7B98BD319D5BF9F4EDFAB0EBC487253BD7FC585C202D38BA63EBC55F40FB788.
- Lockfile SHA-256 0720949D74C150BD3E0E85C1A8E20A31A7D124D009CCEED899D209A8E1F3DAF3.
- [Source and bundle fingerprint](../evidence/m8/build-fingerprint.json) for the staged sustained trials.
- Load generator and application ran in separate processes on the same Windows machine. Concurrent browser work makes these local latency and RSS measurements unsuitable for host sizing.

## Verification

| Gate | Result |
| --- | --- |
| Clean dependency install and Vite build | Passed in a fresh staging directory containing the Docker build inputs. A second fresh directory with runtime-only workspace install served the build and liveness. |
| TypeScript | Root typecheck and strict load-driver typecheck passed. |
| Unit and integration | 104 passed across 23 files. Covers HTTP and Socket.IO boundaries, session invalidation, restart, room cleanup, metrics accounting, and wire privacy. The ownership test now awaits both independent socket events. |
| Production dependencies | 0 audit findings. The full development audit still reports the Vitest, @vitest/mocker and Tinypool findings already tracked in the workspace. |
| TLS and WebSocket | Local Caddy 2.11.9 with a certificate trusted only by the test process served the bundle and completed a WSS session bind. The proxy blocked public metrics access and the production JavaScript omitted the fixture component. [Result](../evidence/m8/tls-check.json) |
| Docker image | Built with Docker Engine 29.10.2 in a temporary Ubuntu WSL daemon. Image `sha256:45fef070edfc94df8cd0f0b0363cc57770e0af81bbbce65a8a8ac73c97df6088` runs as `node`. The release served the built entry page and Docker marked it healthy on custom port 3209. [Build and container smoke log](../evidence/m8/container-local-final.log) |
| Browser checks | All 58 cases passed across Chromium and WebKit on dedicated ports with one worker, including both comparisons against the owner-approved Windows visual baselines. [Full browser log](../evidence/m8/e2e-release-confirmed.log) · [Visual captures](../evidence/m8/visual-candidate) |

Browser traces identified races when the results scan clicked the Skip reveal control as it disappeared and when slow WebKit clicks ran past the shared initial-peek deadline. The affected tests let the reveal and initial peek finish naturally. The first-match and privacy tests have longer total WebKit budgets for multi-context tracing. Production turn and inspection deadlines are unchanged.

## Load evidence

| Trial | Result | Sent | Ack p95 | Visible p95 | Queue p99 | Cleanup |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 2×4, 33 seconds, 150 ms RTT with 40 ms jitter | Passed smoke | 109 | 189 ms | 188 ms | 1 ms | Baseline restored |
| 25×4, 126 seconds, 150 ms RTT with 40 ms jitter | Failed rematch gate. Two rooms kept playing but did not complete a rematch in the short trial. | 4,670 | 222 ms | 221 ms | 1 ms | Baseline restored |
| 50×2, 192 seconds with churn | Passed short churn trial | 15,086 | 6 ms | 6 ms | 1 ms | Baseline restored |
| 25×4, 10 minutes, 150 ms RTT with 40 ms jitter | Passed local jitter gate | 20,424 | 191 ms | 191 ms | 1 ms | Baseline restored |
| 25×4, 30 minutes | Passed | 158,418 | 4 ms | 4 ms | 1 ms | Baseline restored |
| 50×2, first 30-minute attempt | Invalidated by Windows standby after about 19 minutes | 192,981 | 2 ms | 2 ms | 1 ms | Baseline observed outside the cleanup deadline |
| 50×2, 30-minute retry | Passed | 305,801 | 2 ms | 2 ms | 1 ms | Baseline restored |
| 50×2, first four-hour attempt | Invalidated by lid-close standby after about 1 hour 46 minutes | 1,074,701 | 3 ms | 3 ms | 1 ms | Baseline observed outside the cleanup deadline |
| 50×2, second four-hour attempt | Interrupted by Windows sleep and hibernation after about 49 minutes of recorded progress | 494,433 at the last sample | — | — | — | Unverified |

The 25×4 run observed 3,886 ordinary accepts, 759 accepted penalty outcomes and 25 deliberate stale-match rejections. It recorded no unexpected rejections, missing acknowledgments, missing visible revisions, or server invariant failures. Power and transfer actions received 205 and 41 acknowledgments respectively. Sampled peak server RSS was 113 MiB. The driver now makes an explicit Kabbo call after three rounds of draws to exercise rematches on a more predictable schedule.

The short churn run created 132 rooms, started 230 rematches, confirmed 132 socket replacements and acknowledged 84 card transfers. Its sampled peak server RSS was 118 MiB. Connected seats reached 100. The short-run driver let lanes retire during the last minute. The sustained-run driver instead keeps those tables connected through the end of the measurement window.

The ten-minute run held 100 connected seats at each minute sample after ramp-up. It recorded 17,215 ordinary accepts, 3,184 accepted penalty outcomes, 25 expected rejections and 224 rematches. Every table progressed. There were zero unexpected rejections, transport failures, timeouts, missing visible revisions or invariant failures. Sampled peak server RSS was 124 MiB. A later 123-action smoke run also passed with the final workload and process peak RSS counter.

The 25×4 30-minute run held 100 connected seats throughout the sampled steady window, started 1,840 rematches, and had a 143 MiB process RSS peak. The first 50×2 run stopped collecting samples when the system entered Modern Standby. The first churn run then stopped during a lid-close standby, confirmed by Windows power event 506. The trial resumed with stalled rooms and missed its cleanup deadline. The two affected runs do not satisfy the duration gates. The revised generator explicitly fails interrupted sampling windows. [25×4 raw report](../evidence/m8/local-25x4-30m-2026-12-20T07-01-27-660Z.json) · [Interrupted 50×2 report](../evidence/m8/local-50x2-30m-2026-12-20T07-01-27-660Z.json) · [First interrupted soak report](../evidence/m8/local-50x2-4h-churn-2026-12-20T07-01-27-660Z.json)

The 50×2 retry completed with 100 connected seats at every steady-window sample, 7,231 rematches and a 142 MiB peak process RSS. It had zero unexpected acknowledgments or rejections, transport failures, timeouts, missing visible revisions or invariant failures. All tracked resources returned to baseline. [50×2 retry report](../evidence/m8/local-50x2-30m-2026-12-20T20-18-19-287Z.json)

The second soak started after Windows detected AC power. Its last heartbeat recorded 100 connections after 2,943 seconds. Windows then logged sleep with reason Application API and later a resume from hibernate. The launcher, server and generator were gone after resume and no aggregate report was written. Windows was back on battery. The four-hour gate requires a fresh run on stable power with uninterrupted execution. [Second soak progress log](../evidence/m8/local-50x2-4h-churn-2026-12-20T20-49-54-512Z.progress.log)

Raw reports include per-room progression, transport byte counts and independent resource samples. [Smoke](../evidence/m8/local-smoke-2x4.json), [short jitter trial](../evidence/m8/local-25x4-jitter.json), [short churn trial](../evidence/m8/local-50x2-churn.json), [ten-minute jitter trial](../evidence/m8/local-25x4-jitter-10m.json), and [final smoke](../evidence/m8/local-final-smoke.json).

## Release checks still open

- The first launcher exited before starting any trial because its temporary wrapper was unavailable. The workspace launcher restarted the local sequence with a dedicated production process per trial. Follow the [local trial log](../evidence/m8/local-sustained-status.log) and timestamped aggregate JSON in `evidence/m8/`.
- Physical-device and assistive-technology coverage remain tracked by M7.
- On the approved candidate host verify HTTPS and WSS, the idle connection path, graceful restart, regional latency, CPU and memory headroom, and recurring monthly cost including traffic. Use the approved configuration and budget. The results above only establish local behavior.

See the [release runbook](runbook.md) for packaging, proxy configuration, operator metrics and trial commands.
