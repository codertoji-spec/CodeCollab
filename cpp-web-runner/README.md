# CodeCollab Web Runner

The self-hosted runner supports 37 languages. It serves HTTP batch execution and WebSocket sessions with live input, end-of-file and Stop.

## Run it on your Linux host

Use a dedicated unprivileged service account with rootless Podman, subordinate UID and GID ranges, cgroups v2 with CPU, memory and process controllers delegated, and Node.js 22 or later. Use an x86-64 host for NASM submissions. The Dockerfile builds the job image. Start the HTTP and WebSocket service directly under the same account that built the image.

```sh
cd cpp-web-runner
podman build -t localhost/codecollab-job:local .
npm ci --omit=dev
npm start
```

Set `RUNNER_SECRET` through your service manager and use the matching value as `CPP_WEB_RUNNER_SECRET` on the CodeCollab backend. The runner listens on `127.0.0.1:7860` by default. Put it behind your HTTPS reverse proxy with WebSocket upgrades enabled and point `CPP_WEB_RUNNER_URL` at that endpoint. Set `CPP_WEB_RUNNER_TIMEOUT_MS` to `60000` on the backend if it has an older override.

The previous Render Docker deployment started the HTTP service from this Dockerfile. The isolation setup needs a Linux service account that can launch rootless containers, so move the runner service to a host that meets those requirements before updating its backend URL. The CodeCollab frontend and backend can stay on their existing hosts.

## Job isolation

Each submission gets a disposable rootless container. Compilation and execution share that job’s private files under `/tmp`. Other jobs get their own filesystem and process namespace. The container has no external network, no host volume mounts, a read-only image, and no runner credentials. Podman limits each job to one CPU, 768 MiB of memory, and 128 processes. The runner accepts two concurrent jobs per service. Jobs end on completion, Stop, client disconnect or timeout. Stop acknowledges after the runner removes the container.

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

Run `node --test test/isolation.test.js` on the runner host after building the job image. The tests start a local runner with disposable credentials and check batch isolation, live C++ input, EOF, and Stop.
