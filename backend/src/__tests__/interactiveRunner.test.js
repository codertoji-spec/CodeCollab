const { EventEmitter } = require('node:events');
const WebSocket = require('ws');
const { startInteractiveRunner } = require('../services/interactiveRunner');

jest.mock('ws', () => Object.assign(jest.fn(), { OPEN: 1 }));

const job = { language: 'javascript', code: 'console.log(42)', stdin: '' };
const connections = [];
let socket, release;

beforeEach(() => {
  jest.useFakeTimers();
  connections.length = 0;
  WebSocket.mockImplementation((_url, options) => {
    const ws = Object.assign(new EventEmitter(), {
      options, readyState: 0, send: jest.fn(), close: jest.fn(), terminate: jest.fn(),
      fail(message) {
        this.emit('error', new Error(message));
        this.emit('close');
      },
    });
    connections.push(ws);
    return ws;
  });
  socket = { data: {}, emit: jest.fn() };
  release = jest.fn();
  startInteractiveRunner(socket, 'wss://runner.example/ws', job, release);
});

afterEach(() => jest.useRealTimers());

test('a slow handshake gets one retry under the same reservation', () => {
  const [first] = connections;
  expect(first.options.handshakeTimeout).toBeGreaterThan(15_000);
  first.fail('Opening handshake has timed out');
  expect(socket.emit).toHaveBeenCalledWith('interactive-run-event', { type: 'status', phase: 'retrying' });
  jest.advanceTimersByTime(1000);
  expect(release).not.toHaveBeenCalled();
  expect(first.send).not.toHaveBeenCalled();
  const second = connections[1];
  second.emit('open');
  expect(second.send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(second.send.mock.calls[0][0])).toEqual({ type: 'start', ...job });
  second.emit('message', '{"type":"exit","exitCode":0}');
  second.emit('close');
  expect(release).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

test('Stop or disconnect cancels a pending retry and releases the slot', () => {
  connections[0].fail('Unexpected server response: 503');
  socket.data.runnerSession.cancel();
  jest.runAllTimers();
  expect(connections).toHaveLength(1);
  expect(socket.data.interactiveRunnerWs).toBeNull();
  expect(release).toHaveBeenCalledTimes(1);
});

test('a second failed handshake ends the run and never sends code', () => {
  connections[0].fail('Unexpected server response: 502');
  jest.advanceTimersByTime(1000);
  connections[1].fail('Opening handshake has timed out');
  jest.runAllTimers();
  expect(connections).toHaveLength(2);
  for (const ws of connections) expect(ws.send).not.toHaveBeenCalled();
  expect(socket.emit).toHaveBeenLastCalledWith('interactive-run-event', { type: 'exit', exitCode: 1 });
  expect(release).toHaveBeenCalledTimes(1);
});

test('an authorization rejection is final', () => {
  connections[0].fail('Unexpected server response: 401');
  jest.runAllTimers();
  expect(connections).toHaveLength(1);
  expect(release).toHaveBeenCalledTimes(1);
});

test('a dropped connection after start never replays code', () => {
  connections[0].emit('open');
  connections[0].emit('error', Object.assign(new Error('reset'), { code: 'ECONNRESET' }));
  connections[0].emit('close');
  jest.runAllTimers();
  expect(connections).toHaveLength(1);
  expect(release).toHaveBeenCalledTimes(1);
});
