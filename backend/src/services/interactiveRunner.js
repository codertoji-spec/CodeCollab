const WebSocket = require('ws');

// A sleeping host may need longer than one proxy handshake to accept an upgrade.
const handshakeLimits = [30_000, 40_000];

function startInteractiveRunner(socket, url, job, releaseRun) {
  const emit = event => socket.emit('interactive-run-event', event);
  let ws;
  let timer;
  let attempt = 0;
  let started = false;
  const session = {
    cancel() {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'kill' }));
      finish();
    },
  };
  socket.data.runnerSession = session;
  const active = () => socket.data.runnerSession === session;

  function finish(exit, error) {
    if (!active()) return;
    socket.data.runnerSession = null;
    socket.data.interactiveRunnerWs = null;
    clearTimeout(timer);
    releaseRun();
    ws?.close();
    if (error) emit({ type: 'error', error });
    if (exit) emit(exit);
  }

  function connect() {
    if (!active()) return;
    try {
      ws = new WebSocket(url, {
        headers: { 'X-Runner-Secret': process.env.CPP_WEB_RUNNER_SECRET },
        handshakeTimeout: handshakeLimits[attempt],
        maxPayload: 512 * 1024,
      });
    } catch {
      finish({ type: 'exit', exitCode: 1 }, 'Web Runner connection failed.');
      return;
    }
    socket.data.interactiveRunnerWs = ws;
    let failure;
    ws.on('error', err => { failure = err; });
    ws.once('open', () => {
      if (!active()) return;
      // Never replay a job once the connection has opened, even if output is lost.
      started = true;
      clearTimeout(timer);
      timer = setTimeout(() => ws.terminate(), 90_000);
      emit({ type: 'status', phase: 'compiling' });
      ws.send(JSON.stringify({ type: 'start', ...job }));
    });
    ws.on('message', raw => {
      if (!active()) return;
      let msg;
      try { msg = JSON.parse(raw.toString('utf8')); } catch { return; }
      if (msg?.type === 'exit') {
        if (ws.stopRequested && msg.signal === 'SIGKILL') msg.stopped = true;
        finish(msg);
      } else if (msg) emit(msg);
    });
    ws.once('close', () => {
      if (!active()) return;
      clearTimeout(timer);
      const transient = ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED'].includes(failure?.code)
        || /^(Opening handshake has timed out|Unexpected server response: 50[234])$/.test(failure?.message);
      if (!started && transient && attempt + 1 < handshakeLimits.length) {
        attempt++;
        emit({ type: 'status', phase: 'retrying' });
        timer = setTimeout(connect, 1000);
        return;
      }
      finish({ type: 'exit', exitCode: 1 }, started
        ? 'Lost connection to the Web Runner. Check your output before running again.'
        : 'Could not connect to the Web Runner. Your code did not start. Please try again shortly.');
    });
  }

  connect();
}

module.exports = { startInteractiveRunner };
