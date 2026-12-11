# ARM64 runner verification

## Local Linux ARM64 VM · December 11, 2026

The local candidate was based on `e6ab55b` with the ARM64 changes in this branch. The tested Podman image ID was `8eb33e1996f9`. The host had four virtual CPUs, about 4.8 GiB of RAM, Podman 4.9.3 running rootless with cgroups v2, and Node.js 22.23.5.

| Check | Recorded result |
| --- | --- |
| Full runner suite | 46 passed, zero failed. The suite used the local ARM64 image. |
| Language fixtures | 37 of 37 advertised languages passed. [Fixture sources](../test/language-fixtures.js) |
| NASM | A standalone Linux x86-64 executable and a libc-linked x86-64 program using live console input both passed under QEMU user mode. End-to-end checks took 0.46 s and 0.34 s, including compile and container startup. The tests verified non-root execution, no network, a read-only root filesystem, and no new privileges. |
| HTTP and WebSockets | Batch stdin, two sequential C++ prompts, interactive EOF, and HTTPS WebSocket input passed. In the browser, Shift+Enter added a newline and Enter submitted the two lines once. |
| Stop and cleanup | Stop worked before container startup and after execution had begun. The running container was removed before Stop acknowledged, a new job could run immediately, and a disconnected browser session left zero job containers. A batch execution timed out at the configured 5-second limit and released its container and slot. |
| Concurrency and resources | Two simultaneous jobs ran in separate containers and the third request received HTTP 429. Podman sampled 42.74% and 47.77% CPU, with 48.37 MB of memory for each job. Configured limits were one CPU, 768 MiB of RAM, and 128 processes per job. |
| HTTPS health and recovery | The test proxy returned `isolated: true` and 37 languages with certificate verification enabled. systemd restarted the gateway after a forced termination, and the HTTPS health check passed again. |
| Application checks | 84 backend tests passed in the local workspace, which included unrelated auth work. The frontend build passed. |

An earlier full run reported 38 passes and exposed an Erlang source-header issue, a QEMU startup failure under the existing address-space limit, and fixture issues in Objective-C, COBOL, and concurrent execution. The final run passed after those corrections. NASM uses the existing limits with a single host allocator arena to leave room for the normal x86 stack. Podman remains the isolation boundary.

The original temporary logs are unavailable. This record preserves the results reported from that run. The timing and resource figures describe the local fixtures and VM.

## Oracle Cloud Always Free

Mumbai offered only availability domain AD-1. Oracle rejected both the 2 OCPU and 12 GB request and a smaller 1 OCPU and 6 GB request for lack of capacity. No VM or public endpoint was provisioned. Repeat the [verification procedure](../README.md#verify) on the actual Oracle host before a production cutover.
