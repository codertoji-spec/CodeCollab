const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { join } = require('node:path');
const { before, after, test } = require('node:test');
const WebSocket = require('ws');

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

async function batch(code, stdin = '') {
  const response = await fetch(`${base}/run`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'javascript', code, stdin }),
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
  assert.equal(await batch(`console.log('next')`), 'next');
});

test('Stop also works before the container starts', async () => {
  const stopped = await interactive('cpp', 'int main() {}', (send, event) => {
    if (event.type === 'submitted') send({ type: 'kill' });
  });
  assert.equal(stopped.exit.stopped, true, stopped.error);
});
