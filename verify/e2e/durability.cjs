// Run alongside serve.cjs. Only the separate backend spawned here receives SIGKILL.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { mkdtempSync, rmdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { Client } = require('../../backend/node_modules/pg')
const bcrypt = require('../../backend/node_modules/bcryptjs')
const Y = require('../../backend/node_modules/yjs')
const { io } = require('../../frontend/node_modules/socket.io-client')
const origin = 'http://127.0.0.1:45001'
const database = 'postgres://postgres:local-fixture@127.0.0.1:45432/postgres'
const next = (emitter, event) => once(emitter, event, { signal: AbortSignal.timeout(15000) })

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), 'cc-restart-'))
  const db = new Client({ connectionString: database })
  let server, socket
  async function start() {
    server = spawn(process.execPath, [path.resolve('backend/src/index.js')], {
      cwd: dir, env: { PORT: '45001', BIND_ADDRESS: '127.0.0.1', JWT_SECRET: 'restart-fixture', DATABASE_URL: database },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await next(server.stdout, 'data')
    assert.equal(server.exitCode, null)
  }
  async function stop(signal) {
    if (!server || server.exitCode !== null || server.signalCode) return
    const done = next(server, 'exit')
    server.kill(signal)
    await done
  }
  try {
    await db.connect()
    await start()
    const email = 'restart-' + Date.now() + '@example.test'
    const user = (await db.query('INSERT INTO users(username,email,password_hash,is_verified) VALUES($1,$2,$3,true) RETURNING id',
      [email.split('@')[0], email, await bcrypt.hash('fixture', 4)])).rows[0]
    const post = (url, data, token = '') => fetch(origin + url, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(data) })
    const { token } = await (await post('/api/auth/login', { email, password: 'fixture' })).json()
    assert.ok(token)
    const name = 'Crash recovery ' + user.id
    const constraint = 'fixture_' + user.id.replaceAll('-', '')
    await db.query(`ALTER TABLE room_participants ADD CONSTRAINT ${constraint} CHECK (user_id <> '${user.id}'::uuid) NOT VALID`)
    try {
      assert.equal((await post('/api/rooms/create', { name }, token)).status, 500)
      assert.equal((await db.query('SELECT id FROM rooms WHERE name=$1', [name])).rowCount, 0)
    } finally {
      await db.query('ALTER TABLE room_participants DROP CONSTRAINT ' + constraint)
    }
    const { room } = await (await post('/api/rooms/create', { name }, token)).json()
    assert.ok(room.id)
    console.log('PASS rejected membership rolls back room creation and retry succeeds')

    async function join() {
      socket = io(origin, { auth: { token }, reconnection: false, autoConnect: false })
      const connected = next(socket, 'connect')
      socket.connect()
      await connected
      const init = next(socket, 'yjs-init')
      socket.emit('join-room', { roomId: room.id })
      const doc = new Y.Doc()
      Y.applyUpdate(doc, new Uint8Array((await init)[0]))
      return doc
    }
    const doc = await join()
    const source = 'const total = 7 * 6;'
    doc.getText('monaco').insert(0, source)
    assert.equal(await socket.timeout(12000).emitWithAck('yjs-update', { roomId: room.id, update: Y.encodeStateAsUpdate(doc) }), 'saved')
    await stop('SIGKILL')
    socket.disconnect()
    await start()
    assert.equal((await join()).getText('monaco').toString(), source)
    console.log('PASS acknowledged source survived SIGKILL and a cold backend restart')

    const stored = await db.query('SELECT password_hash FROM users WHERE id=$1', [user.id])
    // Stand in for the email delivery step using the disposable account and test server secret.
    const resetToken = require('../../backend/node_modules/jsonwebtoken').sign(
      { userId: user.id }, 'restart-fixture' + stored.rows[0].password_hash, { algorithm: 'HS512', expiresIn: '1m' })
    const reset = () => post('/api/auth/reset-password', { token: resetToken, newPassword: 'fixture-updated' })
    const disconnected = next(socket, 'disconnect')
    const [responses, [reason]] = await Promise.all([Promise.all([reset(), reset()]), disconnected])
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 400])
    assert.equal(reason, 'io server disconnect')
    console.log('PASS one concurrent password reset succeeded and disconnected the active socket')
    const me = await fetch(origin + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
    assert.equal(me.status, 401)
    socket = io(origin, { auth: { token }, reconnection: false, autoConnect: false })
    const refused = next(socket, 'connect_error')
    socket.connect()
    assert.equal((await refused)[0].message, 'AUTH_REVOKED')
    console.log('PASS revoked session refused at HTTP and socket handshake')
  } finally {
    socket?.disconnect()
    await stop('SIGTERM')
    await db.end()
    rmdirSync(dir)
  }
}
main().catch(err => { console.error(err); process.exitCode = 1 })
