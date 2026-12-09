const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = parseInt(process.env.PORT || '7860', 10);
const RUNNER_SECRET = process.env.RUNNER_SECRET || '';

const COMPILE_TIMEOUT_MS = 30_000;
const RUN_TIMEOUT_MS = 5_000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const MAX_BODY_BYTES = 256 * 1024;
const NOBODY_UID = 65534;
const NOBODY_GID = 65534;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function verifySecret(headerValue) {
  if (!RUNNER_SECRET || typeof headerValue !== 'string') return false;
  const a = Buffer.from(headerValue, 'utf8');
  const b = Buffer.from(RUNNER_SECRET, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function runProcess(cmd, args, options) {
  const { cwd, timeoutMs, stdinData, uid, gid, env } = options;

  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      uid,
      gid,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutBytes = 0;
    let stderrBytes = 0;
    let totalBytes = 0;
    const stdoutChunks = [];
    const stderrChunks = [];
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const appendChunk = (targetChunks, chunk, isStdout) => {
      if (truncated) return;
      const remaining = MAX_OUTPUT_BYTES - totalBytes;
      if (remaining <= 0) {
        truncated = true;
        child.kill('SIGKILL');
        return;
      }
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      targetChunks.push(slice);
      totalBytes += slice.length;
      if (isStdout) stdoutBytes += slice.length;
      else stderrBytes += slice.length;

      if (chunk.length > remaining) {
        truncated = true;
        child.kill('SIGKILL');
      }
    };

    child.stdout.on('data', (chunk) => appendChunk(stdoutChunks, chunk, true));
    child.stderr.on('data', (chunk) => appendChunk(stderrChunks, chunk, false));

    child.stdin.on('error', () => {
      // Ignore EPIPE if the child exits before consuming stdin
    });
    if (typeof stdinData === 'string' && stdinData.length > 0) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: err.message,
        exitCode: 1,
        signal: null,
        timedOut,
        truncated,
      });
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      let stdout = stdoutBytes > 0 ? Buffer.concat(stdoutChunks).toString('utf8') : '';
      let stderr = stderrBytes > 0 ? Buffer.concat(stderrChunks).toString('utf8') : '';
      if (truncated) {
        stdout += '\n[Output truncated at 256 KB]';
      }

      resolve({
        stdout,
        stderr,
        exitCode: Number.isInteger(code) ? code : null,
        signal: signal || null,
        timedOut,
        truncated,
      });
    });
  });
}

async function executeCpp(code, stdin = '') {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cpp-run-'));
  try {
    await fs.chmod(tmpDir, 0o755);
    const sourcePath = path.join(tmpDir, 'main.cpp');
    const binaryPath = path.join(tmpDir, 'main');
    await fs.writeFile(sourcePath, code, 'utf8');

    const compileResult = await runProcess(
      'g++',
      ['-std=c++17', '-O2', '-o', binaryPath, sourcePath],
      {
        cwd: tmpDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        env: { PATH: '/usr/local/bin:/usr/bin:/bin' },
      }
    );

    if (compileResult.timedOut || compileResult.exitCode !== 0) {
      return {
        output: '',
        error: compileResult.timedOut ? 'Compilation timed out (30s limit)' : '',
        compilerMessage: compileResult.stderr || compileResult.stdout || 'Compilation failed',
        exitCode: compileResult.exitCode ?? 1,
        signal: compileResult.signal,
        runner: 'web',
      };
    }

    await fs.chmod(binaryPath, 0o755);

    const runResult = await runProcess(
      'prlimit',
      ['--cpu=5', '--as=268435456', '--nproc=32', '--', './main'],
      {
        cwd: tmpDir,
        timeoutMs: RUN_TIMEOUT_MS,
        stdinData: typeof stdin === 'string' ? stdin : '',
        uid: NOBODY_UID,
        gid: NOBODY_GID,
        env: { PATH: '/usr/bin:/bin' },
      }
    );

    let errorText = runResult.stderr;
    if (runResult.timedOut) {
      errorText = errorText
        ? `${errorText}\nExecution timed out (5s wall-clock limit)`
        : 'Execution timed out (5s wall-clock limit)';
    }

    return {
      output: runResult.stdout,
      error: errorText,
      compilerMessage: compileResult.stderr,
      exitCode: runResult.exitCode,
      signal: runResult.signal,
      runner: 'web',
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    return sendJson(res, 200, { status: 'ok', runner: 'web' });
  }

  if (req.method === 'POST' && urlPath === '/run') {
    if (!RUNNER_SECRET) {
      return sendJson(res, 503, { error: 'RUNNER_SECRET is not configured on this runner' });
    }

    if (!verifySecret(req.headers['x-runner-secret'])) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    try {
      const body = await readJsonBody(req);
      const { code, stdin = '' } = body || {};

      if (typeof code !== 'string' || !code.trim() || code.length > 100_000) {
        return sendJson(res, 400, { error: 'code must be a non-empty string up to 100000 chars' });
      }
      if (typeof stdin !== 'string' || stdin.length > 65_536) {
        return sendJson(res, 400, { error: 'stdin must be a string up to 65536 chars' });
      }

      const result = await executeCpp(code, stdin);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.statusCode || 500, { error: err.message || 'Execution failed' });
    }
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`[cpp-web-runner] Listening on port ${PORT}`);
});
