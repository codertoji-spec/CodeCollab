// Requires the disposable PostgreSQL and HTTP fixture started by serve.cjs.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { Client } = require('../../backend/node_modules/pg')
const bcrypt = require('../../backend/node_modules/bcryptjs')

async function main() {
  const db = new Client({ connectionString: 'postgres://postgres:local-fixture@127.0.0.1:45432/postgres' })
  await db.connect()
  try {
    const permissions = (await db.query(`SELECT rolsuper, rolcreatedb, rolcreaterole,
      has_table_privilege(rolname, 'users', 'DELETE') AS delete_users,
      has_table_privilege(rolname, 'rooms', 'TRUNCATE') AS truncate_rooms,
      has_schema_privilege(rolname, 'public', 'CREATE') AS create_schema_objects
      FROM pg_roles WHERE rolname='codecollab_app'`)).rows[0]
    assert.ok(permissions)
    assert.ok(Object.values(permissions).every(value => value === false))
    console.log('PASS runtime database role and grants')
    const name = randomUUID()
    const email = name + '@example.test'
    const password = 'fixture-password'
    await db.query(`INSERT INTO users(username,email,password_hash,otp,otp_expires_at)
      VALUES($1,$2,$3,'123456',NOW() + interval '10 minutes')`, [name, email, await bcrypt.hash(password, 4)])
    const post = (action, fields) => fetch('http://127.0.0.1:45000/api/auth/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, ...fields })
    })
    assert.equal((await post('login', { password })).status, 403)
    assert.equal((await post('resend-otp', {})).status, 429)
    const verify = otp => post('verify-otp', { otp })
    for (let i = 0; i < 5; i++) assert.equal((await verify('000000')).status, 400)
    assert.equal((await verify('123456')).status, 400)
    await db.query("UPDATE users SET otp_attempts=0, otp_expires_at=NOW()-interval '1 minute' WHERE email=$1", [email])
    assert.equal((await verify('123456')).status, 400)
    await db.query("UPDATE users SET otp_expires_at=NOW()+interval '10 minutes' WHERE email=$1", [email])
    const statuses = await Promise.all([verify('123456'), verify('123456')])
    assert.deepEqual(statuses.map(r => r.status).sort(), [200, 400])
    assert.equal((await post('login', { password })).status, 200)
    console.log('PASS unverified login, resend cooldown, five-attempt limit, single-use verification and verified login')

    const login = await post('login', { password })
    const { token } = await login.json()
    const api = (path, token, method = 'GET', body) => fetch('http://127.0.0.1:45000/api/' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    })
    const created = await api('rooms/create', token, 'POST', { name: 'Permission fixture' })
    assert.equal(created.status, 201)
    const { room } = await created.json()
    const { rooms } = await (await api('rooms/list', token)).json()
    const summary = rooms.find(item => item.id === room.id)
    assert.ok(summary)
    for (const field of ['room_code', 'view_code', 'yjs_state']) assert.ok(!(field in summary))
    const invitations = 'rooms/' + room.id + '/invitations'
    assert.deepEqual(await (await api(invitations, token)).json(), {
      room_code: room.room_code, view_code: room.view_code,
    })
    const other = await api('auth/login', '', 'POST', { email: 'reader@example.test', password: 'Local-fixture-123' })
    const { token: otherToken } = await other.json()
    const snapshots = 'rooms/' + room.id + '/snapshots'
    assert.equal((await api(snapshots, otherToken)).status, 403)
    assert.equal((await api('rooms/join', otherToken, 'POST', { code: room.view_code })).status, 200)
    assert.equal((await api(snapshots, otherToken)).status, 200)
    assert.equal((await api(invitations, otherToken)).status, 404)
    const source = 'console.log(42)'
    const saved = await api('rooms/snapshot', token, 'POST', { roomId: room.id, code: source })
    assert.equal(saved.status, 200)
    const { snapshot } = await saved.json()
    const index = await (await api(snapshots + '?view=summary', otherToken)).json()
    assert.ok(index.snapshots.some(item => item.id === snapshot.id))
    assert.ok(index.snapshots.every(item => !Object.hasOwn(item, 'code')))
    assert.deepEqual(await (await api(snapshots + '/' + snapshot.id, otherToken)).json(), { code: source })

    assert.equal((await api('rooms/snapshot', otherToken, 'POST', { roomId: room.id, code: 'fixture' })).status, 403)
    assert.equal((await api('rooms/' + room.id, otherToken, 'DELETE')).status, 200)
    assert.equal((await api(snapshots, otherToken)).status, 403)
    assert.equal((await api(snapshots + '/' + snapshot.id, otherToken)).status, 403)
    assert.equal((await api(snapshots, token)).status, 200)
    assert.equal((await api('rooms/' + room.id, token, 'DELETE')).status, 200)
    assert.equal((await db.query('SELECT id FROM rooms WHERE id=$1', [room.id])).rowCount, 0)
    console.log('PASS private room, viewer read access, viewer leave and owner deletion')
  } finally {
    await db.end()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
