const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');

const PORT = parseInt(process.env.PORT || '7860', 10);
const RUNNER_SECRET = process.env.RUNNER_SECRET || '';
const RUNNER_ENABLED = process.env.CPP_WEB_RUNNER_ENABLED !== 'false' && Boolean(RUNNER_SECRET.trim());

const COMPILE_TIMEOUT_MS = 30_000;
const RUN_TIMEOUT_MS = 5_000;
const INTERACTIVE_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const MAX_BODY_BYTES = 256 * 1024;
const NOBODY_UID = 65534;
const NOBODY_GID = 65534;
const BASE_PATH = '/usr/local/bin:/usr/bin:/bin';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendWs(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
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

function runBrainfuck(code, stdin = '') {
  const tape = new Uint8Array(30000);
  const jumps = new Map();
  const stack = [];
  const ops = [];

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if ('><+-.,[]'.includes(ch)) ops.push(ch);
  }

  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === '[') {
      stack.push(i);
    } else if (ops[i] === ']') {
      if (stack.length === 0) {
        return { output: '', error: '', compilerMessage: 'Unmatched ] in Brainfuck code', exitCode: 1, signal: null, runner: 'web' };
      }
      const open = stack.pop();
      jumps.set(open, i);
      jumps.set(i, open);
    }
  }
  if (stack.length > 0) {
    return { output: '', error: '', compilerMessage: 'Unmatched [ in Brainfuck code', exitCode: 1, signal: null, runner: 'web' };
  }

  let ptr = 0;
  let inPtr = 0;
  let steps = 0;
  const maxSteps = 10_000_000;
  const deadline = Date.now() + RUN_TIMEOUT_MS;
  const out = [];

  for (let pc = 0; pc < ops.length; pc++) {
    if (++steps > maxSteps || (steps % 10000 === 0 && Date.now() > deadline)) {
      return {
        output: Buffer.from(out).toString('utf8'),
        error: 'Execution timed out (Brainfuck step/time limit)',
        compilerMessage: '',
        exitCode: 1,
        signal: 'SIGKILL',
        runner: 'web',
      };
    }

    switch (ops[pc]) {
      case '>': ptr = (ptr + 1) % tape.length; break;
      case '<': ptr = (ptr - 1 + tape.length) % tape.length; break;
      case '+': tape[ptr] = (tape[ptr] + 1) & 0xff; break;
      case '-': tape[ptr] = (tape[ptr] - 1) & 0xff; break;
      case '.':
        out.push(tape[ptr]);
        if (out.length >= MAX_OUTPUT_BYTES) {
          return {
            output: Buffer.from(out).toString('utf8') + '\n[Output truncated at 256 KB]',
            error: '',
            compilerMessage: '',
            exitCode: 0,
            signal: null,
            runner: 'web',
          };
        }
        break;
      case ',':
        tape[ptr] = inPtr < stdin.length ? stdin.charCodeAt(inPtr++) & 0xff : 0;
        break;
      case '[':
        if (tape[ptr] === 0) pc = jumps.get(pc);
        break;
      case ']':
        if (tape[ptr] !== 0) pc = jumps.get(pc);
        break;
    }
  }

  return {
    output: Buffer.from(out).toString('utf8'),
    error: '',
    compilerMessage: '',
    exitCode: 0,
    signal: null,
    runner: 'web',
  };
}

function getJavaClassName(code) {
  const match = code.match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return match ? match[1] : 'Main';
}

const LANGUAGE_SPECS = {
  cpp: {
    file: 'main.cpp',
    compile: (src, bin) => ['g++', ['-std=c++17', '-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  c: {
    file: 'main.c',
    compile: (src, bin) => ['gcc', ['-O2', '-o', bin, src, '-lm']],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  javascript: {
    file: 'main.js',
    run: (src) => ['node', ['--max-old-space-size=128', src]],
  },
  typescript: {
    file: 'main.ts',
    compile: (src, _bin, dir) => ['tsc', ['--target', 'ES2022', '--module', 'commonjs', '--outDir', dir, src]],
    run: (_src, dir) => ['node', ['--max-old-space-size=128', path.join(dir, 'main.js')]],
  },
  coffeescript: {
    file: 'main.coffee',
    compile: (src) => ['coffee', ['-c', src]],
    run: (_src, dir) => ['node', ['--max-old-space-size=128', path.join(dir, 'main.js')]],
  },
  python: {
    file: 'main.py',
    run: (src) => ['python3', ['-u', src]],
    strictAs: true,
  },
  java: {
    file: (code) => `${getJavaClassName(code)}.java`,
    compile: (src) => ['javac', [src]],
    run: (_src, _dir, code) => ['java', ['-Xmx128m', getJavaClassName(code)]],
  },
  csharp: {
    file: 'main.cs',
    compile: (src, _bin, dir) => ['mcs', [`-out:${path.join(dir, 'main.exe')}`, src]],
    run: (_src, dir) => ['mono', [path.join(dir, 'main.exe')]],
  },
  go: {
    file: 'main.go',
    compile: (src, bin) => ['go', ['build', '-o', bin, src]],
    run: () => ['./main', []],
  },
  rust: {
    file: 'main.rs',
    compile: (src, bin) => ['rustc', ['-O', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  ruby: {
    file: 'main.rb',
    run: (src) => ['ruby', [src]],
    strictAs: true,
    unbuffered: true,
  },
  php: {
    file: 'main.php',
    run: (src) => ['php', [src]],
    strictAs: true,
    unbuffered: true,
  },
  bash: {
    file: 'main.sh',
    run: (src) => ['bash', [src]],
    strictAs: true,
  },
  perl: {
    file: 'main.pl',
    run: (src) => ['perl', [src]],
    strictAs: true,
    unbuffered: true,
  },
  lua: {
    file: 'main.lua',
    run: (src) => ['lua5.4', [src]],
    strictAs: true,
    unbuffered: true,
  },
  tcl: {
    file: 'main.tcl',
    run: (src) => ['tclsh', [src]],
    strictAs: true,
    unbuffered: true,
  },
  r: {
    file: 'main.R',
    run: (src) => ['Rscript', [src]],
  },
  haskell: {
    file: 'main.hs',
    compile: (src, bin) => ['ghc', ['-O', '-o', bin, src]],
    run: () => ['./main', []],
  },
  groovy: {
    file: 'main.groovy',
    run: (src) => ['groovy', [src]],
  },
  clojure: {
    file: 'main.clj',
    run: (src) => ['clojure', ['-M', src]],
  },
  elixir: {
    file: 'main.exs',
    run: (src) => ['elixir', [src]],
  },
  erlang: {
    file: 'main.erl',
    run: (src) => ['escript', [src]],
  },
  ocaml: {
    file: 'main.ml',
    compile: (src, bin) => ['ocamlc', ['-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  racket: {
    file: 'main.rkt',
    run: (src) => ['racket', [src]],
  },
  scheme: {
    file: 'main.scm',
    run: (src) => ['guile', ['--no-auto-compile', src]],
  },
  lisp: {
    file: 'main.lisp',
    run: (src) => ['sbcl', ['--script', src]],
  },
  nasm: {
    file: 'main.asm',
    compile: (src, bin, dir, code) => {
      const obj = path.join(dir, 'main.o');
      const linkCmd = /\b_start\b/.test(code) ? `ld "${obj}" -o "${bin}"` : `gcc -no-pie "${obj}" -o "${bin}"`;
      return ['sh', ['-c', `nasm -f elf64 "${src}" -o "${obj}" && ${linkCmd}`]];
    },
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  objectivec: {
    file: 'main.m',
    compile: (src, bin) => ['gcc', ['-x', 'objective-c', src, '-o', bin]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  d: {
    file: 'main.d',
    compile: (src, bin) => ['gdc', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  nim: {
    file: 'main.nim',
    compile: (src, bin) => ['nim', ['c', '--nimcache:/tmp/nimcache', '-d:release', '--hints:off', `-o:${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  ada: {
    file: 'main.adb',
    compile: (src, bin) => ['gnatmake', ['-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  fortran: {
    file: 'main.f90',
    compile: (src, bin) => ['gfortran', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  pascal: {
    file: 'main.pas',
    compile: (src, bin) => ['fpc', [`-o${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  cobol: {
    file: 'main.cob',
    compile: (src, bin) => ['cobc', ['-x', '-free', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  prolog: {
    file: 'main.pl',
    run: (src) => ['swipl', ['-q', '-f', src, '-t', 'halt']],
    strictAs: true,
    unbuffered: true,
  },
  sql: {
    file: 'main.sql',
    run: (src) => ['sh', ['-c', `sqlite3 :memory: < "${src}"`]],
    strictAs: true,
  },
};

const SUPPORTED_LANGUAGES = [...Object.keys(LANGUAGE_SPECS), 'brainfuck'];

function buildPrlimitArgs(spec, runCmd, runArgs) {
  const execParts = spec.unbuffered ? ['stdbuf', '-o0', runCmd, ...runArgs] : [runCmd, ...runArgs];
  return spec.strictAs
    ? ['--cpu=5', '--as=268435456', '--nproc=32', '--', ...execParts]
    : ['--cpu=5', '--nproc=64', '--', ...execParts];
}

async function executeCode(language, code, stdin = '') {
  if (language === 'brainfuck') {
    return runBrainfuck(code, stdin);
  }

  const spec = LANGUAGE_SPECS[language];
  if (!spec) {
    return {
      output: '',
      error: `Unsupported language on Web Runner: ${language}`,
      compilerMessage: '',
      exitCode: 1,
      signal: null,
      runner: 'web',
    };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-run-'));
  try {
    await fs.chmod(tmpDir, 0o755);
    const fileName = typeof spec.file === 'function' ? spec.file(code) : spec.file;
    const sourcePath = path.join(tmpDir, fileName);
    const binaryPath = path.join(tmpDir, 'main');
    await fs.writeFile(sourcePath, code, 'utf8');

    let compileStderr = '';
    if (spec.compile) {
      const [compCmd, compArgs] = spec.compile(sourcePath, binaryPath, tmpDir, code);
      const compileResult = await runProcess(compCmd, compArgs, {
        cwd: tmpDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        env: {
          PATH: BASE_PATH,
          HOME: '/tmp',
          GOCACHE: '/tmp/go-cache',
        },
      });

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
      compileStderr = compileResult.stderr;
      await fs.chmod(binaryPath, 0o755).catch(() => {});
    }

    const [runCmd, runArgs = []] = spec.run(sourcePath, tmpDir, code);
    const prlimitArgs = buildPrlimitArgs(spec, runCmd, runArgs);

    const runResult = await runProcess('prlimit', prlimitArgs, {
      cwd: tmpDir,
      timeoutMs: RUN_TIMEOUT_MS,
      stdinData: typeof stdin === 'string' ? stdin : '',
      uid: NOBODY_UID,
      gid: NOBODY_GID,
      env: {
        PATH: BASE_PATH,
        HOME: '/tmp',
        JAVA_TOOL_OPTIONS: '-Xmx128m',
      },
    });

    let errorText = runResult.stderr;
    if (runResult.timedOut) {
      errorText = errorText
        ? `${errorText}\nExecution timed out (5s wall-clock limit)`
        : 'Execution timed out (5s wall-clock limit)';
    }

    return {
      output: runResult.stdout,
      error: errorText,
      compilerMessage: compileStderr,
      exitCode: runResult.exitCode,
      signal: runResult.signal,
      runner: 'web',
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runInteractiveSession(ws, { language = 'cpp', code, stdin = '' }) {
  if (language === 'brainfuck') {
    const res = runBrainfuck(code, stdin);
    if (res.compilerMessage) sendWs(ws, { type: 'compiled', compilerMessage: res.compilerMessage, exitCode: res.exitCode });
    if (res.output) sendWs(ws, { type: 'stdout', data: res.output });
    if (res.error) sendWs(ws, { type: 'stderr', data: res.error });
    sendWs(ws, { type: 'exit', exitCode: res.exitCode, signal: res.signal });
    ws.close();
    return;
  }

  const spec = LANGUAGE_SPECS[language];
  if (!spec) {
    sendWs(ws, { type: 'error', error: `Unsupported language on Web Runner: ${language}` });
    ws.close();
    return;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-ws-'));
  let child = null;
  let timer = null;

  const cleanup = async () => {
    if (timer) clearTimeout(timer);
    if (child?.connected) child.disconnect();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  };

  try {
    await fs.chmod(tmpDir, 0o755);
    const fileName = typeof spec.file === 'function' ? spec.file(code) : spec.file;
    const sourcePath = path.join(tmpDir, fileName);
    const binaryPath = path.join(tmpDir, 'main');
    await fs.writeFile(sourcePath, code, 'utf8');

    if (spec.compile) {
      sendWs(ws, { type: 'status', phase: 'compiling' });
      const [compCmd, compArgs] = spec.compile(sourcePath, binaryPath, tmpDir, code);
      const compileResult = await runProcess(compCmd, compArgs, {
        cwd: tmpDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        env: {
          PATH: BASE_PATH,
          HOME: '/tmp',
          GOCACHE: '/tmp/go-cache',
        },
      });

      if (compileResult.timedOut || compileResult.exitCode !== 0) {
        sendWs(ws, {
          type: 'compiled',
          compilerMessage: compileResult.stderr || compileResult.stdout || 'Compilation failed',
          error: compileResult.timedOut ? 'Compilation timed out (30s limit)' : '',
          exitCode: compileResult.exitCode ?? 1,
        });
        sendWs(ws, { type: 'exit', exitCode: compileResult.exitCode ?? 1, signal: compileResult.signal });
        ws.close();
        return;
      }

      if (compileResult.stderr) {
        sendWs(ws, { type: 'compiled', compilerMessage: compileResult.stderr });
      }
      await fs.chmod(binaryPath, 0o755).catch(() => {});
    }

    if (ws.readyState !== ws.OPEN) return;

    sendWs(ws, { type: 'status', phase: 'running' });

    const [runCmd, runArgs = []] = spec.run(sourcePath, tmpDir, code);
    const prlimitArgs = buildPrlimitArgs(spec, runCmd, runArgs);

    await new Promise((resolve) => {
      child = spawn(process.execPath, [path.join(__dirname, 'runtime.js'), ...prlimitArgs], {
        cwd: tmpDir,
        uid: NOBODY_UID,
        gid: NOBODY_GID,
        env: {
          PATH: BASE_PATH,
          HOME: '/tmp',
          JAVA_TOOL_OPTIONS: '-Xmx128m',
        },
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      });

      let totalBytes = 0;
      let truncated = false;
      let timedOut = false;
      let stopping = false;
      let runSignal = null;

      const stop = () => {
        if (stopping || !child.connected) return;
        stopping = true;
        child.send('stop', () => {});
      };
      timer = setTimeout(() => {
        timedOut = true;
        stop();
      }, INTERACTIVE_TIMEOUT_MS);

      const forwardChunk = (type, chunk) => {
        if (truncated) return;
        const remaining = MAX_OUTPUT_BYTES - totalBytes;
        if (remaining <= 0) {
          truncated = true;
          sendWs(ws, { type: 'stdout', data: '\n[Output truncated at 256 KB]' });
          stop();
          return;
        }
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        totalBytes += slice.length;
        sendWs(ws, { type, data: slice.toString('utf8') });
        if (chunk.length > remaining) {
          truncated = true;
          sendWs(ws, { type: 'stdout', data: '\n[Output truncated at 256 KB]' });
          stop();
        }
      };

      child.stdout.on('data', (chunk) => forwardChunk('stdout', chunk));
      child.stderr.on('data', (chunk) => forwardChunk('stderr', chunk));
      child.stdin.on('error', () => {});
      child.on('message', ({ signal }) => { runSignal = signal; });

      if (typeof stdin === 'string' && stdin.length > 0) {
        child.stdin.write(stdin);
      }

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8'));
          if (msg.type === 'stdin' && typeof msg.data === 'string' && child.stdin.writable) {
            child.stdin.write(msg.data);
          } else if (msg.type === 'eof' && child.stdin.writable) {
            child.stdin.end();
          } else if (msg.type === 'kill') {
            stop();
          }
        } catch {}
      });

      ws.once('close', stop);

      child.on('error', (err) => {
        sendWs(ws, { type: 'stderr', data: err.message });
        sendWs(ws, { type: 'exit', exitCode: 1, signal: null });
        resolve();
      });

      child.on('close', (code, signal) => {
        if (timedOut) {
          sendWs(ws, { type: 'stderr', data: '\nExecution timed out (30s interactive limit)' });
        }
        const finalSignal = runSignal || signal;
        sendWs(ws, {
          type: 'exit',
          exitCode: finalSignal ? null : code,
          signal: finalSignal || null,
        });
        resolve();
      });
    });

    ws.close();
  } finally {
    await cleanup();
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    return sendJson(res, 200, {
      status: 'ok',
      runner: 'web',
      languages: SUPPORTED_LANGUAGES,
      count: SUPPORTED_LANGUAGES.length,
    });
  }

  if (req.method === 'POST' && urlPath === '/run') {
    if (!RUNNER_ENABLED) {
      return sendJson(res, 503, { error: 'Web Runner is disabled.' });
    }

    if (!verifySecret(req.headers['x-runner-secret'])) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    try {
      const body = await readJsonBody(req);
      const { language = 'cpp', code, stdin = '' } = body || {};

      if (typeof language !== 'string' || !SUPPORTED_LANGUAGES.includes(language)) {
        return sendJson(res, 400, {
          error: `Unsupported language on Web Runner: ${language}`,
          supported: SUPPORTED_LANGUAGES,
        });
      }
      if (typeof code !== 'string' || !code.trim() || code.length > 100_000) {
        return sendJson(res, 400, { error: 'code must be a non-empty string up to 100000 chars' });
      }
      if (typeof stdin !== 'string' || stdin.length > 65_536) {
        return sendJson(res, 400, { error: 'stdin must be a string up to 65536 chars' });
      }

      const result = await executeCode(language, code, stdin);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.statusCode || 500, { error: err.message || 'Execution failed' });
    }
  }

  return sendJson(res, 404, { error: 'Not found' });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  if (!RUNNER_ENABLED) {
    socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }

  if (!verifySecret(req.headers['x-runner-secret'])) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    let started = false;
    const startTimer = setTimeout(() => {
      if (!started) {
        sendWs(ws, { type: 'error', error: 'Timed out waiting for start payload' });
        ws.close();
      }
    }, 5_000);
    ws.on('error', () => ws.terminate());
    ws.once('close', () => clearTimeout(startTimer));

    ws.once('message', (raw) => {
      started = true;
      clearTimeout(startTimer);
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        const { language = 'cpp', code, stdin = '' } = msg || {};
        if (msg.type !== 'start') {
          sendWs(ws, { type: 'error', error: 'Expected start message' });
          ws.close();
          return;
        }
        if (typeof language !== 'string' || !SUPPORTED_LANGUAGES.includes(language)) {
          sendWs(ws, { type: 'error', error: `Unsupported language on Web Runner: ${language}` });
          ws.close();
          return;
        }
        if (typeof code !== 'string' || !code.trim() || code.length > 100_000) {
          sendWs(ws, { type: 'error', error: 'code must be a non-empty string up to 100000 chars' });
          ws.close();
          return;
        }
        if (typeof stdin !== 'string' || stdin.length > 65_536) {
          sendWs(ws, { type: 'error', error: 'stdin must be a string up to 65536 chars' });
          ws.close();
          return;
        }
        runInteractiveSession(ws, { language, code, stdin }).catch((err) => {
          sendWs(ws, { type: 'error', error: err.message || 'Interactive execution failed' });
          ws.close();
        });
      } catch {
        sendWs(ws, { type: 'error', error: 'Invalid start JSON' });
        ws.close();
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`[cpp-web-runner] Listening on port ${PORT} (${SUPPORTED_LANGUAGES.length} languages, HTTP + WS)`);
});
