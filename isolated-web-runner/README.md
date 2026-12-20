# CodeCollab Web Runner

The self-hosted runner supports 37 languages. It serves HTTP batch execution and WebSocket sessions with live input, end-of-file and Stop.

The current Render service still builds from `cpp-web-runner/`. Keep that directory and its service configuration intact during staging. Set `CPP_WEB_RUNNER_ISOLATED=true` on the staging backend when pointing it at this gateway so Stop waits for container cleanup. Switch the flag together with the URL at verified cutover and restore both on rollback. The default preserves immediate Stop for Render.

## Run it on your Linux host

Use a dedicated unprivileged service account with rootless Podman, subordinate UID and GID ranges, cgroups v2 with CPU, memory and process controllers delegated, and Node.js 22 or later. Build the job image on the host architecture. Start the HTTP and WebSocket service under the same account that built the image.

```sh
cd isolated-web-runner
podman build -t localhost/codecollab-job:local .
npm ci --omit=dev
npm start
```

Set `RUNNER_SECRET` through your service manager and use the matching value as `CPP_WEB_RUNNER_SECRET` on the CodeCollab backend. The runner listens on `127.0.0.1:7860` by default. Use [the systemd user unit](deploy/codecollab-runner.service) to start it on boot and restart it after failures. The unit expects the checkout at `~/codecollab`, the default runner port, and Node.js in the service's path. Store the runtime environment in `~/.config/codecollab/runner.env` with mode `0600` and enable lingering for the service account to keep its user manager active after logout.

Use [the Nginx template](deploy/nginx.conf) with a publicly trusted TLS certificate and WebSocket upgrades enabled. Replace the example host and certificate paths before enabling it, and arrange certificate renewal. Point `CPP_WEB_RUNNER_URL` at that endpoint only after verification. Set `CPP_WEB_RUNNER_TIMEOUT_MS` to `60000` on the backend if it has an older override.

The previous Render Docker deployment started the HTTP service from this Dockerfile. The isolation setup needs a Linux service account that can launch rootless containers, so move the runner service to a host that meets those requirements before updating its backend URL. The CodeCollab frontend and backend can stay on their existing hosts.

## Oracle Cloud Always Free

Provision an Always Free-eligible Ampere `VM.Standard.A1.Flex` in the tenancy's home region. Oracle currently includes up to 2 OCPUs and 12 GB of RAM for this shape. Verify the current allowance and existing usage before creating the instance or its boot volume. Use an Always Free-eligible ARM64 Linux image and keep the tenancy on its free plan. Leave the active runner serving traffic if Oracle reports insufficient capacity. [Oracle Always Free limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

Keep port 7860 bound to loopback and expose the runner through HTTPS. Run the isolation suite on the provisioned host, test WebSocket input and Stop through the HTTPS endpoint, and verify service recovery before updating Render. Keep the old runner available until the production smoke checks pass.

## Job isolation

Each submission gets a disposable rootless container. Compilation and execution share that job’s private files under `/tmp`. Other jobs get their own filesystem and process namespace. The container has no external network, no host volume mounts, a read-only image, and no runner credentials. Podman limits each job to one CPU, 768 MiB of memory, and 128 processes. The runner accepts two concurrent jobs per service. Jobs end on completion, Stop, client disconnect or timeout. Stop acknowledges after the runner removes the container.

NASM submissions remain x86-64. On ARM64, NASM assembles the source, the Debian cross-toolchain links it, and QEMU user mode runs the resulting Linux executable inside the same restricted job container. The runner uses neither host-wide emulator registration nor extra capabilities. QEMU adds an emulator to maintain and update. Podman remains the isolation boundary.

`GET /health` reports `isolated: true` after a real sandbox startup check. Allow up to two minutes for Podman to initialize a new compiler image before the service starts listening. If the check fails, execution returns `503`. Keep the host kernel and Podman updated because containers share the host kernel.

## Configuration

| Variable | Purpose |
| --- | --- |
| `RUNNER_SECRET` | Shared secret for `POST /run` and `/ws`. |
| `RUNNER_JOB_IMAGE` | Prebuilt local job image. Defaults to `localhost/codecollab-job:local`. |
| `RUNNER_BIND_ADDRESS` | Listening address. Defaults to `127.0.0.1`. |
| `PORT` | Listening port. Defaults to `7860`. |
| `CPP_WEB_RUNNER_ENABLED` | Set to `false` to pause new runs. |

## Verify

The [verification record](deploy/verification.md) preserves the local ARM64 results. Repeat the checks on the target Linux host before changing production.

1. Record the Git revision, image ID, architecture, Node.js and Podman versions, and host configuration. Confirm rootless Podman and cgroups v2 under the service account. Run the tests before starting the gateway so they can count their own job containers.

   ```sh
   uname -m
   node --version
   podman info --format '{{.Host.Security.Rootless}} {{.Host.CgroupsVersion}}'
   node --test test/isolation.test.js
   ```

2. Save the test output and the two concurrent jobs' CPU and memory samples. The suite covers all advertised languages, C++ and NASM live input, EOF, Stop, timeout and disconnect cleanup, the two-job limit, and a third request receiving HTTP 429.
3. Verify `isolated: true` and all 37 languages at the HTTPS health endpoint. Use a staging backend and editor room to test the full WebSocket path. Confirm the prompt and submitted input appear on the same line, Shift+Enter inserts a newline, Enter submits once, and subsequent output begins on the next line. Stop a running job, confirm its container is removed, and start another run immediately. Disconnect from an active run and confirm cleanup. Trigger a gateway failure in staging and verify systemd restores HTTPS health.
4. Keep the existing production runner and Render configuration active until every target host check passes. At cutover, capture the active Render revision and previous runner settings securely. Include a rollback in the same rollout that runs the production browser checks. If a check fails, restore the previous settings and deployment and verify execution through the old runner. A deploy rollback alone is insufficient when the runner environment values have changed.
