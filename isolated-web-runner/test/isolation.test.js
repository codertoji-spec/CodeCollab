const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { before, after, test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');
const WebSocket = require('ws');
const { SUPPORTED_LANGUAGES } = require('../languages');
const { languages, nasmConsole } = require('./language-fixtures');

const podman = promisify(execFile);
const secret = 'local-isolation-fixture';
const headers = { 'X-Runner-Secret': secret };
let runner;
let base;

before(async () => {
  runner = spawn(process.execPath, [join(__dirname, '..', 'server.js')], {
    env: { ...process.env, RUNNER_SECRET: secret, RUNNER_BIND_ADDRESS: '127.0.0.1', PORT: '0', CPP_WEB_RUNNER_ENABLED: 'true' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [output] = await once(runner.stdout, 'data', { signal: AbortSignal.timeout(145_000) });
  const port = output.toString().match(/Listening on port (\d+)/)?.[1];
  assert.ok(port, output.toString());
  base = `http://127.0.0.1:${port}`;
  const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).isolated, true);
});

after(async () => {
  if (!runner || runner.exitCode !== null || runner.signalCode) return;
  const closed = once(runner, 'close');
  runner.kill();
  await closed;
});

async function batch(code, stdin = '', language = 'javascript') {
  const response = await fetch(`${base}/run`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, code, stdin }),
    signal: AbortSignal.timeout(45_000),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.exitCode, 0, result.error || result.compilerMessage);
  return result.output.trim();
}

async function interactive(language, code, onEvent) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { headers, handshakeTimeout: 10_000 });
  const timeout = AbortSignal.timeout(45_000);
  let stdout = '';
  let exit;
  let error = '';
  const send = message => ws.send(JSON.stringify(message));
  ws.on('message', raw => {
    const event = JSON.parse(raw);
    if (event.type === 'stdout') stdout += event.data;
    if (event.type === 'error' || event.type === 'stderr') error += event.error || event.data;
    if (event.type === 'compiled' && event.compilerMessage) error += event.compilerMessage;
    if (event.type === 'exit') exit = event;
    onEvent(send, event, stdout);
  });
  try {
    await once(ws, 'open', { signal: timeout });
    send({ type: 'start', language, code });
    onEvent(send, { type: 'submitted' }, stdout);
    await once(ws, 'close', { signal: timeout });
    assert.ok(exit, error || 'Missing exit event');
    return { stdout, exit, error };
  } finally {
    ws.terminate();
  }
}

async function jobNames() {
  const { stdout } = await podman('podman', ['ps', '-a', '--filter', 'name=codecollab-job-', '--format', '{{.Names}}']);
  return stdout.trim().split('\n').filter(Boolean);
}

test('batch jobs have private files, no runner credentials and no external network interface', async () => {
  const setup = `
    const fs = require('node:fs');
    console.log(JSON.stringify({
      uid: process.getuid(),
      inheritedSecret: Boolean(process.env.RUNNER_SECRET),
      externalNetwork: Object.keys(require('node:os').networkInterfaces()).some(name => name !== 'lo'),
      previousFile: fs.existsSync('/tmp/codecollab-sandbox-check')
    }));
    fs.writeFileSync('/tmp/codecollab-sandbox-check', 'fixture');
  `;
  const expected = { uid: 65534, inheritedSecret: false, externalNetwork: false, previousFile: false };
  assert.deepEqual(JSON.parse(await batch(setup)), expected);
  assert.deepEqual(JSON.parse(await batch(setup)), expected);
  assert.equal(await batch(`console.log(require('node:fs').readFileSync(0, 'utf8'))`, 'batch input'), 'batch input');
});

test('compiled C++ streams a prompt and accepts one line at a time', async () => {
  const code = `#include <iostream>
  #include <string>
  int main() {
    std::string first, second;
    std::cout << "First: " << std::flush;
    std::getline(std::cin, first);
    std::cout << "Second: " << std::flush;
    std::getline(std::cin, second);
    std::cout << first << "|" << second << std::endl;
  }`;
  let replies = 0;
  const { stdout, exit, error } = await interactive('cpp', code, (send, _, output) => {
    if (replies === 0 && output.includes('First: ')) {
      replies++;
      send({ type: 'stdin', data: 'three\n' });
    } else if (replies === 1 && output.includes('Second: ')) {
      replies++;
      send({ type: 'stdin', data: 'six\n' });
    }
  });
  assert.equal(exit.exitCode, 0, error);
  assert.equal(stdout, 'First: Second: three|six\n');
});

test('EOF reaches the running program and Stop releases the next run', async () => {
  const read = `console.log(require('node:fs').readFileSync(0, 'utf8'))`;
  const completed = await interactive('javascript', read, (send, event) => {
    if (event.phase !== 'running') return;
    send({ type: 'stdin', data: 'live input' });
    send({ type: 'eof' });
  });
  assert.equal(completed.exit.exitCode, 0, completed.error);
  assert.equal(completed.stdout, 'live input\n');

  const stopped = await interactive('javascript', `console.log('ready'); setInterval(() => {}, 1000);`, (send, event) => {
    if (event.type === 'stdout') send({ type: 'kill' });
  });
  assert.equal(stopped.stdout, 'ready\n');
  assert.equal(stopped.exit.stopped, true, stopped.error);
  assert.deepEqual(await jobNames(), []);
  assert.equal(await batch(`console.log('next')`), 'next');
});

test('Stop also works before the container starts', async () => {
  const stopped = await interactive('cpp', 'int main() {}', (send, event) => {
    if (event.type === 'submitted') send({ type: 'kill' });
  });
  assert.equal(stopped.exit.stopped, true, stopped.error);
});

test('every advertised language runs in the job image', async t => {
  assert.deepEqual(Object.keys(languages).sort(), [...SUPPORTED_LANGUAGES].sort());
  for (const [language, code] of Object.entries(languages)) {
    await t.test(language, async () => {
      assert.equal(await batch(code, '42', language), '42');
    });
  }
});

test('NASM with x86 libc streams input inside the same restricted sandbox', async () => {
  let inspection;
  const result = await interactive('nasm', nasmConsole, (send, _, output) => {
    if (!inspection && output.includes('Input: ')) {
      inspection = (async () => {
        const names = await jobNames();
        assert.equal(names.length, 1);
        const { stdout } = await podman('podman', ['inspect', names[0]]);
        const [{ HostConfig, Config }] = JSON.parse(stdout);
        assert.equal(Config.User, '65534:65534');
        assert.equal(HostConfig.NetworkMode, 'none');
        assert.equal(HostConfig.ReadonlyRootfs, true);
        assert.ok(HostConfig.SecurityOpt.some(option => option.startsWith('no-new-privileges')));
        if (process.arch === 'arm64') {
          const processes = await podman('podman', ['top', names[0], 'args']);
          assert.match(processes.stdout, /qemu-x86_64/);
        }
      })().then(
        () => { send({ type: 'stdin', data: 'X\n' }); return null; },
        error => { send({ type: 'kill' }); return error; },
      );
    }
  });
  assert.ok(inspection, result.error || 'Missing the live NASM prompt');
  assert.ifError(await inspection);
  assert.equal(result.exit.exitCode, 0, result.error);
  assert.equal(result.stdout, 'Input: X\n');
});

test('a timed-out execution releases its container and slot', async () => {
  const response = await fetch(`${base}/run`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'javascript', code: 'setInterval(() => {}, 1000);' }),
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.error, /Execution timed out \(5s limit\)/);
  assert.equal(result.signal, 'SIGKILL');
  assert.deepEqual(await jobNames(), []);
  assert.equal(await batch(`console.log('next')`), 'next');
});

test('runs two jobs in separate bounded containers and reports CPU and memory', async t => {
  const code = `
    const buffer = Buffer.alloc(32 * 1024 * 1024, 7);
    const load = setInterval(() => {
      const until = Date.now() + 200;
      let index = 0;
      while (Date.now() < until) buffer[index++ % buffer.length]++;
    }, 250);
    console.log('ready');
    process.stdin.once('data', () => {
      clearInterval(load);
      process.stdout.write('done\\n', () => process.exit(0));
    });
  `;
  const pending = Array.from({ length: 2 }, () => Promise.withResolvers());
  const runs = pending.map(({ resolve }) => interactive('javascript', code, (send, event, output) => {
    if (event.type === 'stdout' && output.includes('ready')) resolve(send);
  }));
  try {
    const inputs = await Promise.race([
      Promise.all(pending.map(({ promise }) => promise)),
      ...runs.map(run => run.then(result => {
        throw new Error(result.error || 'Job exited before the concurrent samples were collected');
      })),
    ]);
    const names = await jobNames();
    assert.equal(names.length, 2);
    const { stdout: containers } = await podman('podman', ['inspect', ...names]);
    for (const { HostConfig, Config } of JSON.parse(containers)) {
      assert.equal(Config.User, '65534:65534');
      assert.equal(HostConfig.NetworkMode, 'none');
      assert.equal(HostConfig.ReadonlyRootfs, true);
      assert.equal(HostConfig.Memory, 768 * 1024 * 1024);
      assert.equal(HostConfig.PidsLimit, 128);
    }
    const capped = await fetch(`${base}/run`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'javascript', code: 'console.log(42)' }),
    });
    assert.equal(capped.status, 429);
    await capped.text();
    const { stdout: stats } = await podman('podman', ['stats', '--no-stream', '--interval=1', '--format=json', ...names]);
    for (const sample of JSON.parse(stats)) {
      t.diagnostic(`CPU ${sample.cpu_percent} · memory ${sample.mem_usage}`);
    }
    for (const send of inputs) send({ type: 'stdin', data: 'done\n' });
    for (const result of await Promise.all(runs)) {
      assert.equal(result.exit.exitCode, 0, result.error);
      assert.equal(result.stdout, 'ready\ndone\n');
    }
  } finally {
    for (const { promise } of pending) void promise.then(send => send({ type: 'kill' }));
    await Promise.allSettled(runs);
  }
  assert.deepEqual(await jobNames(), []);
});

test('a disconnected live session leaves no containers behind', async () => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { headers });
  const deadline = AbortSignal.timeout(10_000);
  const firstPrompt = Promise.withResolvers();
  ws.on('message', raw => {
    const event = JSON.parse(raw);
    if (event.type === 'stdout' && event.data.includes('ready')) firstPrompt.resolve();
    if (event.type === 'error') firstPrompt.reject(new Error(event.error));
  });
  try {
    await once(ws, 'open', { signal: deadline });
    ws.send(JSON.stringify({ type: 'start', language: 'javascript', code: "console.log('ready'); process.stdin.resume();" }));
    await Promise.race([firstPrompt.promise, once(ws, 'close', { signal: deadline }).then(() => {
      throw new Error('Runner disconnected before the prompt');
    })]);
    assert.equal((await jobNames()).length, 1);
  } finally {
    ws.terminate();
  }
  for (let tries = 0; tries < 50; tries++) {
    if (!(await jobNames()).length) return;
    await delay(100);
  }
  assert.deepEqual(await jobNames(), []);
});
