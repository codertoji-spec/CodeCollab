const { execFile, spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createInterface } = require('node:readline');
const { promisify } = require('node:util');

const run = promisify(execFile);
const ENGINE_TIMEOUT_MS = 10_000;
const STARTUP_TIMEOUT_MS = 120_000;
const image = process.env.RUNNER_JOB_IMAGE || 'localhost/codecollab-job:local';
const podman = ['--remote=false', '--default-mounts-file=/dev/null'];
const limits = [
  '--network=none', '--ipc=private', '--pid=private', '--uts=private', '--userns=nomap',
  '--user=65534:65534', '--cap-drop=all', '--security-opt=no-new-privileges',
  '--read-only', '--read-only-tmpfs=false', '--image-volume=ignore',
  '--tmpfs=/tmp:rw,exec,nodev,nosuid,size=256m,mode=1777',
  '--pids-limit=128', '--memory=768m', '--memory-swap=768m', '--cpus=1', '--timeout=70',
  '--http-proxy=false', '--env-host=false', '--log-driver=none',
];
let activeJobs = 0;

async function command(args, timeout = ENGINE_TIMEOUT_MS) {
  try {
    return await run('podman', [...podman, ...args], { timeout, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 });
  } catch (error) {
    if (error.killed) throw new Error(`Podman ${args[0]} timed out after ${timeout / 1000}s`);
    if (error.stderr?.trim()) throw new Error(`Podman ${args[0]} failed: ${error.stderr.trim()}`);
    throw error;
  }
}

function launchJob(job, onEvent, signal, createTimeout = ENGINE_TIMEOUT_MS) {
  if (activeJobs >= 2) throw Object.assign(new Error('Web Runner is busy. Try again shortly.'), { statusCode: 429 });
  activeJobs++;
  const name = `codecollab-job-${randomUUID()}`;
  let child;
  let removal;
  const remove = () => removal ??= command(['rm', '--force', '--ignore', '--time=0', name]);
  const abort = () => {
    if (child) void remove().catch(() => {}).finally(() => child.kill('SIGKILL'));
  };

  const finished = (async () => {
    try {
      signal.throwIfAborted();
      await command(['create', '--name', name, '--pull=never', '--interactive', ...limits,
        '--entrypoint=/usr/local/bin/node', '--', image, '/app/worker.js'], createTimeout);
      signal.throwIfAborted();
      child = spawn('podman', [...podman, 'start', '--attach', '--interactive', name], { stdio: ['pipe', 'pipe', 'pipe'] });
      signal.addEventListener('abort', abort, { once: true });
      child.stdin.on('error', () => {});
      child.stderr.resume();

      let outputBytes = 0;
      let badOutput = false;
      let result;
      const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
      child.stdout.on('data', chunk => {
        outputBytes += chunk.length;
        if (outputBytes > 16 * 1024 * 1024) {
          badOutput = true;
          output.close();
          abort();
        }
      });
      output.on('line', line => {
        if (badOutput || signal.aborted || result) return;
        try {
          const event = JSON.parse(line);
          if (event.type === 'exit') {
            result = {
              exitCode: Number.isInteger(event.exitCode) ? event.exitCode : null,
              signal: typeof event.signal === 'string' ? event.signal.slice(0, 32) : null,
            };
          } else {
            onEvent(event);
          }
        } catch {
          badOutput = true;
          abort();
        }
      });

      child.stdin.write(`${JSON.stringify(job)}\n`);
      await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', resolve);
      });
      signal.throwIfAborted();
      if (badOutput || !result) throw new Error('Sandbox ended without a valid result');
      return result;
    } finally {
      signal.removeEventListener('abort', abort);
      // Keep the slot occupied if Podman cannot confirm cleanup.
      await remove();
      activeJobs--;
    }
  })();

  return {
    finished,
    send(message) {
      const input = child?.stdin;
      if (!signal.aborted && input?.writable && input.writableLength < 64 * 1024) {
        input.write(`${JSON.stringify(message)}\n`);
      }
    },
  };
}

async function sandboxReady(shutdown) {
  if (process.getuid?.() === 0) throw new Error('Run CodeCollab under an unprivileged Linux service account');
  const { stdout } = await command(['info', '--format', '{{.Host.Security.Rootless}} {{.Host.CgroupsVersion}}']);
  if (stdout.trim() !== 'true v2') throw new Error('Rootless Podman and cgroups v2 are required');
  const { finished } = launchJob({ language: 'javascript', code: 'console.log(42)', stdin: '', interactive: false },
    () => {}, AbortSignal.any([shutdown, AbortSignal.timeout(STARTUP_TIMEOUT_MS)]), STARTUP_TIMEOUT_MS);
  const result = await finished;
  if (result.exitCode !== 0) throw new Error('Sandbox startup check failed');
  return true;
}

module.exports = { launchJob, sandboxReady };
