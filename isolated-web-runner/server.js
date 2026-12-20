const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { SUPPORTED_LANGUAGES } = require('./languages');
const { launchJob, sandboxReady } = require('./isolation');

const PORT = parseInt(process.env.PORT || '7860', 10);
const BIND_ADDRESS = process.env.RUNNER_BIND_ADDRESS || '127.0.0.1';
const RUNNER_SECRET = process.env.RUNNER_SECRET || '';
const RUNNER_ENABLED = process.env.CPP_WEB_RUNNER_ENABLED !== 'false' && Boolean(RUNNER_SECRET.trim());
const shutdown = new AbortController();
let isolated = false;

const MAX_BODY_BYTES = 256 * 1024;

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

function requestJob(body, interactive) {
  const { language = 'cpp', code, stdin = '' } = body || {};
  let error;
  if (!SUPPORTED_LANGUAGES.includes(language)) error = 'Unsupported language on Web Runner';
  else if (typeof code !== 'string' || !code.trim() || code.length > 100_000) {
    error = 'code must be a non-empty string up to 100000 chars';
  } else if (typeof stdin !== 'string' || stdin.length > 65_536) {
    error = 'stdin must be a string up to 65536 chars';
  }
  if (error) throw Object.assign(new Error(error), { statusCode: 400 });
  return { language, code, stdin, interactive };
}

function reportFailure(err) {
  if (err.statusCode) return err.message;
  console.error('[Web Runner] Job failed:', err.message);
  return 'Isolated execution failed.';
}

async function runInteractive(ws, job) {
  const stopped = new AbortController();
  const deadline = AbortSignal.timeout(75_000);
  const signal = AbortSignal.any([stopped.signal, deadline, shutdown.signal]);
  const cancel = () => stopped.abort();
  ws.once('close', cancel);
  const onEvent = event => {
    if (ws.bufferedAmount > 512 * 1024) ws.terminate();
    else sendWs(ws, event);
  };
  try {
    const running = launchJob(job, onEvent, signal);
    ws.on('message', raw => {
      try {
        const { type, data } = JSON.parse(raw.toString('utf8'));
        if (type === 'kill') cancel();
        else if (type === 'eof') running.send({ type });
        else if (type === 'stdin' && typeof data === 'string') {
          running.send({ type, data: data.slice(0, 10_000) });
        }
      } catch {}
    });
    const result = await running.finished;
    sendWs(ws, { type: 'exit', ...result });
  } catch (err) {
    if (err === stopped.signal.reason) {
      sendWs(ws, { type: 'exit', exitCode: null, signal: 'SIGKILL', stopped: true });
    } else {
      sendWs(ws, { type: 'error', error: err === deadline.reason ? 'Execution timed out.' : reportFailure(err) });
      sendWs(ws, { type: 'exit', exitCode: 1, signal: null });
    }
  } finally {
    ws.off('close', cancel);
    ws.close();
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    return sendJson(res, RUNNER_ENABLED && !isolated ? 503 : 200, {
      status: isolated ? 'ok' : RUNNER_ENABLED ? 'unavailable' : 'disabled',
      isolated,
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

    if (!isolated || shutdown.signal.aborted) {
      return sendJson(res, 503, { error: 'Web Runner isolation is unavailable.' });
    }
    const disconnected = new AbortController();
    res.once('close', () => disconnected.abort());
    try {
      const job = requestJob(await readJsonBody(req), false);
      const result = { output: '', error: '', compilerMessage: '', runner: 'web' };
      const signal = AbortSignal.any([disconnected.signal, AbortSignal.timeout(50_000), shutdown.signal]);
      const { finished } = launchJob(job, event => {
        if (event.type === 'stdout') result.output += event.data;
        if (event.type === 'stderr') result.error += event.data;
        if (event.type === 'error') result.error += event.error;
        if (event.type === 'compiled') result.compilerMessage = event.compilerMessage;
      }, signal);
      const exit = await finished;
      if (!res.destroyed) return sendJson(res, 200, { ...result, ...exit });
    } catch (err) {
      if (!res.destroyed) return sendJson(res, err.statusCode || 503, { error: reportFailure(err) });
    }
    return;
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

  if (!RUNNER_ENABLED || !isolated || shutdown.signal.aborted) {
    socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }

  if (!verifySecret(req.headers['x-runner-secret'])) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const startTimer = setTimeout(() => {
      sendWs(ws, { type: 'error', error: 'Timed out waiting for start payload' });
      ws.close();
    }, 5_000);
    ws.on('error', () => ws.terminate());
    ws.once('close', () => clearTimeout(startTimer));

    ws.once('message', (raw) => {
      clearTimeout(startTimer);
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg?.type !== 'start') throw Object.assign(new Error('Expected start message'), { statusCode: 400 });
        void runInteractive(ws, requestJob(msg, true));
      } catch (err) {
        sendWs(ws, { type: 'error', error: err.statusCode === 400 ? err.message : 'Invalid start JSON' });
        ws.close();
      }
    });
  });
});

async function start() {
  const close = () => {
    shutdown.abort();
    server.close();
    for (const ws of wss.clients) ws.close();
    wss.close();
  };
  process.once('SIGTERM', close);
  process.once('SIGINT', close);

  if (RUNNER_ENABLED) {
    try {
      isolated = await sandboxReady(shutdown.signal);
    } catch (error) {
      if (!shutdown.signal.aborted) console.error('[Web Runner] Sandbox unavailable:', error.message);
    }
  }
  if (shutdown.signal.aborted) return;
  server.listen(PORT, BIND_ADDRESS, () => {
    console.log(`[cpp-web-runner] Listening on port ${server.address().port} (${SUPPORTED_LANGUAGES.length} languages, HTTP + WS)`);
  });
}

void start();
