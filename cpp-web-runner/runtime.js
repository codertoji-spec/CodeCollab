const { spawn } = require('node:child_process');

const child = spawn('prlimit', process.argv.slice(2), {
  detached: true,
  stdio: 'inherit',
});

// The supervisor shares the program's UID, so it can signal the job even
// when the container denies signals from the runner's service account.
function stop() {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') console.error(error.message);
  }
}

process.once('disconnect', stop);
process.on('message', message => {
  if (message === 'stop') stop();
});
child.once('error', error => console.error(error.message));
child.once('close', (code, signal) => {
  process.removeListener('disconnect', stop);
  process.exitCode = code ?? 1;
  if (process.connected) {
    process.send({ signal }, () => {
      if (process.connected) process.disconnect();
    });
  }
});
