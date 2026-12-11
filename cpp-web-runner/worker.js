const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { StringDecoder } = require('node:string_decoder');
const { LANGUAGE_SPECS } = require('./languages');

const RUN_TIMEOUT_MS = 5_000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const TRUNCATED = '\n[Output truncated at 256 KB]';
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });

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

function buildPrlimitArgs(spec, runCmd, runArgs) {
  const execParts = spec.unbuffered ? ['stdbuf', '-o0', runCmd, ...runArgs] : [runCmd, ...runArgs];
  return spec.strictAs
    ? ['--cpu=5', '--as=268435456', '--nproc=32', '--', ...execParts]
    : ['--cpu=5', '--nproc=64', '--', ...execParts];
}

function emit(event) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
}

function runProcess(command, args, { cwd, stdin = '', interactive = false, timeout, onOutput }) {
  return new Promise(resolve => {
    const child = spawn(command, args, {
      cwd,
      detached: true,
      env: {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        TMPDIR: '/tmp',
        GOCACHE: '/tmp/go-cache',
        GOTOOLCHAIN: 'local',
        ...(onOutput && { JAVA_TOOL_OPTIONS: '-Xmx128m' }),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let timedOut = false;
    let remaining = MAX_OUTPUT_BYTES;
    let truncated = false;
    let spawnError = '';
    const captured = { stdout: '', stderr: '' };
    const stop = () => {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (err) {
        if (err.code !== 'ESRCH') throw err;
      }
    };
    const deadline = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeout);
    const consoleInput = line => {
      const { type, data } = JSON.parse(line);
      if (!child.stdin.writable) return;
      if (type === 'stdin') child.stdin.write(data);
      if (type === 'eof') child.stdin.end();
    };
    if (interactive) input.on('line', consoleInput);
    child.stdin.on('error', () => {});
    if (stdin) child.stdin.write(stdin);
    if (!interactive) child.stdin.end();

    for (const stream of ['stdout', 'stderr']) {
      const decoder = new StringDecoder('utf8');
      const output = data => {
        if (!data) return;
        if (onOutput) onOutput(stream, data);
        else captured[stream] += data;
      };
      child[stream].on('data', chunk => {
        if (truncated) return;
        const bytes = chunk.subarray(0, remaining);
        remaining -= bytes.length;
        output(decoder.write(bytes));
        if (chunk.length > bytes.length) {
          truncated = true;
          stop();
        }
      });
      child[stream].on('end', () => output(decoder.end()));
    }
    child.once('error', err => { spawnError = err.message; });
    child.once('close', (exitCode, signal) => {
      clearTimeout(deadline);
      input.off('line', consoleInput);
      if (spawnError) {
        if (onOutput) onOutput('stderr', spawnError);
        else captured.stderr += spawnError;
      }
      if (truncated) {
        if (onOutput) onOutput('stdout', TRUNCATED);
        else captured.stdout += TRUNCATED;
      }
      resolve({ ...captured, exitCode: spawnError ? 1 : exitCode, signal, timedOut });
    });
  });
}

async function execute({ language, code, stdin, interactive }) {
  if (language === 'brainfuck') {
    const result = runBrainfuck(code, stdin);
    if (result.compilerMessage) emit({ type: 'compiled', compilerMessage: result.compilerMessage });
    for (let offset = 0; offset < result.output.length; offset += 16_384) {
      emit({ type: 'stdout', data: result.output.slice(offset, offset + 16_384) });
    }
    if (result.error) emit({ type: 'stderr', data: result.error });
    return result;
  }

  const spec = LANGUAGE_SPECS[language];
  const cwd = await fs.mkdtemp('/tmp/codecollab-');
  const source = path.join(cwd, typeof spec.file === 'function' ? spec.file(code) : spec.file);
  const binary = path.join(cwd, 'main');
  await fs.writeFile(source, spec.source ? spec.source(code) : code);
  if (spec.compile) {
    emit({ type: 'status', phase: 'compiling' });
    const [command, args] = spec.compile(source, binary, cwd, code);
    const result = await runProcess(command, args, { cwd, timeout: 30_000 });
    if (result.exitCode !== 0) {
      if (result.timedOut) emit({ type: 'stderr', data: 'Compilation timed out (30s limit)' });
      emit({ type: 'compiled', compilerMessage: (result.stderr || result.stdout || 'Compilation failed').slice(0, 50_000) });
      return { exitCode: result.exitCode ?? 1, signal: result.signal };
    }
    if (result.stderr) emit({ type: 'compiled', compilerMessage: result.stderr.slice(0, 50_000) });
  }

  emit({ type: 'status', phase: 'running' });
  const [command, args] = spec.run(source, cwd, code);
  const timeout = interactive ? 30_000 : RUN_TIMEOUT_MS;
  const result = await runProcess('prlimit', buildPrlimitArgs(spec, command, args), {
    cwd, timeout, stdin, interactive,
    onOutput: (type, data) => emit({ type, data }),
  });
  if (result.timedOut) emit({ type: 'stderr', data: `\nExecution timed out (${timeout / 1000}s limit)` });
  return result;
}

input.once('line', async line => {
  try {
    const { exitCode, signal } = await execute(JSON.parse(line));
    emit({ type: 'exit', exitCode, signal });
  } catch (error) {
    emit({ type: 'error', error: error.message });
    emit({ type: 'exit', exitCode: 1, signal: null });
  } finally {
    input.close();
    process.stdin.destroy();
  }
});
