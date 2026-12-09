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
const BASE_PATH = '/usr/local/bin:/usr/bin:/bin';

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
  },
  c: {
    file: 'main.c',
    compile: (src, bin) => ['gcc', ['-O2', '-o', bin, src, '-lm']],
    run: () => ['./main', []],
    strictAs: true,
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
  },
  ruby: {
    file: 'main.rb',
    run: (src) => ['ruby', [src]],
    strictAs: true,
  },
  php: {
    file: 'main.php',
    run: (src) => ['php', [src]],
    strictAs: true,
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
  },
  lua: {
    file: 'main.lua',
    run: (src) => ['lua5.4', [src]],
    strictAs: true,
  },
  tcl: {
    file: 'main.tcl',
    run: (src) => ['tclsh', [src]],
    strictAs: true,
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
  },
  objectivec: {
    file: 'main.m',
    compile: (src, bin) => ['gcc', ['-x', 'objective-c', src, '-o', bin]],
    run: () => ['./main', []],
    strictAs: true,
  },
  d: {
    file: 'main.d',
    compile: (src, bin) => ['gdc', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  nim: {
    file: 'main.nim',
    compile: (src, bin) => ['nim', ['c', '--nimcache:/tmp/nimcache', '-d:release', '--hints:off', `-o:${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  ada: {
    file: 'main.adb',
    compile: (src, bin) => ['gnatmake', ['-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  fortran: {
    file: 'main.f90',
    compile: (src, bin) => ['gfortran', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  pascal: {
    file: 'main.pas',
    compile: (src, bin) => ['fpc', [`-o${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  cobol: {
    file: 'main.cob',
    compile: (src, bin) => ['cobc', ['-x', '-free', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
  },
  prolog: {
    file: 'main.pl',
    run: (src) => ['swipl', ['-q', '-f', src, '-t', 'halt']],
    strictAs: true,
  },
  sql: {
    file: 'main.sql',
    run: (src) => ['sh', ['-c', `sqlite3 :memory: < "${src}"`]],
    strictAs: true,
  },
};

const SUPPORTED_LANGUAGES = [...Object.keys(LANGUAGE_SPECS), 'brainfuck'];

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
    const prlimitArgs = spec.strictAs
      ? ['--cpu=5', '--as=268435456', '--nproc=32', '--', runCmd, ...runArgs]
      : ['--cpu=5', '--nproc=64', '--', runCmd, ...runArgs];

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
    if (!RUNNER_SECRET) {
      return sendJson(res, 503, { error: 'RUNNER_SECRET is not configured on this runner' });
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

server.listen(PORT, () => {
  console.log(`[cpp-web-runner] Listening on port ${PORT} (${SUPPORTED_LANGUAGES.length} languages)`);
});
