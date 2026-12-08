// Run from the repository root. Dependencies for the harness live outside the app.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const EmbeddedPostgres = require('embedded-postgres').default
const bcrypt = require('../../backend/node_modules/bcryptjs')

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codecollab-'))
  const pg = new EmbeddedPostgres({ databaseDir: path.join(tmp, 'db'), port: 45432,
    password: 'local-fixture', postgresFlags: ['-k', tmp], onLog: () => {} })
  await pg.initialise()
  await pg.start()
  const children = []
  try {
    const db = pg.getPgClient()
    await db.connect()
    await db.query(fs.readFileSync('backend/src/config/schema.sql', 'utf8'))
    await db.query("CREATE ROLE codecollab_app LOGIN PASSWORD 'local-fixture'")
    await db.query(fs.readFileSync('backend/src/config/runtime-grants.sql', 'utf8'))
    for (const name of ['author', 'reader']) {
      await db.query('INSERT INTO users(username,email,password_hash,is_verified) VALUES($1,$2,$3,true)',
        [name, name + '@example.test', await bcrypt.hash('Local-fixture-123', 4)])
    }
    await db.end()
    const env = { PATH: process.env.PATH, HOME: os.homedir(), PORT: '45000', BIND_ADDRESS: '127.0.0.1',
      DATABASE_URL: 'postgres://codecollab_app:local-fixture@127.0.0.1:45432/postgres',
      JWT_SECRET: 'local-fixture', CLIENT_URL: 'http://127.0.0.1:45173',
      VITE_API_URL: 'http://127.0.0.1:45000/api', VITE_SOCKET_URL: 'http://127.0.0.1:45000' }
    // Empty working directory keeps dotenv away from developer service credentials.
    const preload = []
    if (process.argv.includes('--compiler-fixture')) {
      preload.push('--require', path.resolve('verify/e2e/compiler-fixture.cjs'))
      env.JDOODLE_CLIENT_ID = env.JDOODLE_CLIENT_SECRET = 'fixture'
    }
    children.push(spawn(process.execPath, [...preload, path.resolve('backend/src/index.js')], { cwd: tmp, env, stdio: ['ignore', 'inherit', 'inherit'] }))
    const release = process.argv.includes('--release')
    const vite = path.resolve('frontend/node_modules/vite/bin/vite.js')
    if (release) {
      const build = spawn(process.execPath, [vite, 'build', '--outDir', path.join(tmp, 'dist')], { cwd: 'frontend', env, stdio: ['ignore', 'inherit', 'inherit'] })
      if ((await once(build, 'exit'))[0] !== 0) throw Error('Build failed')
    }
    const args = release ? ['preview', '--outDir', path.join(tmp, 'dist')] : ['dev']
    children.push(spawn(process.execPath, [vite, ...args, '--host', '127.0.0.1', '--port', '45173', '--strictPort'], { cwd: 'frontend', env, stdio: ['ignore', 'inherit', 'inherit'] }))
    console.log('After the browser checks, press Enter here to stop the app before PostgreSQL.')
    const unexpectedExit = children.map(child => once(child, 'exit').then(([code, signal]) => {
      throw new Error(`Fixture process exited early (${signal || code})`)
    }))
    await Promise.race([once(process.stdin, 'data'), ...unexpectedExit])
    process.stdin.pause()
    if (process.argv.includes('--check-shutdown')) await checkShutdown(pg, children[0])
  } finally {
    for (const child of children) if (child.exitCode === null && !child.signalCode) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
    await pg.stop()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
// Run this after the browser journey, while its saved documents are still in server memory.
async function checkShutdown(pg, backend) {
  const assert = require('node:assert/strict')
  const db = pg.getPgClient()
  await db.connect()
  try {
    const { rows } = await db.query("SELECT id, yjs_state FROM rooms WHERE yjs_state IS NOT NULL AND name LIKE 'Inventory totals %' LIMIT 1")
    assert.ok(rows.length, 'Run a browser journey before the shutdown check')
    const { id, yjs_state: original } = rows[0]
    await db.query('UPDATE rooms SET yjs_state=NULL WHERE id=$1', [id])
    // nextval survives rollback so exactly the first shutdown write fails.
    await db.query(`CREATE SEQUENCE fixture_attempt;
      GRANT USAGE ON SEQUENCE fixture_attempt TO codecollab_app;
      CREATE FUNCTION interrupt_flush() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF nextval('fixture_attempt') = 1 THEN RAISE EXCEPTION 'fixture write interrupted'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER fixture_flush BEFORE UPDATE OF yjs_state ON rooms
        FOR EACH ROW WHEN (NEW.id = '${id}'::uuid) EXECUTE FUNCTION interrupt_flush();`)
    const exited = once(backend, 'exit')
    backend.kill('SIGTERM')
    assert.equal((await exited)[0], 0)
    const saved = await db.query('SELECT yjs_state FROM rooms WHERE id=$1', [id])
    process.env.PQ_MASTER_KEY = 'local-fixture'
    const { decryptAtRest } = require('../../backend/src/services/pqCrypto')
    assert.deepEqual(decryptAtRest(saved.rows[0].yjs_state), decryptAtRest(original))
    console.log('PASS graceful shutdown retried a failed PostgreSQL write and restored the exact document bytes')
  } finally {
    await db.end()
  }
}
main().catch(err => { console.error(err); process.exitCode = 1 })
