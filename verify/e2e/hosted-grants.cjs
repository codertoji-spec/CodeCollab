// Simulate hosted-role defaults entirely inside a rolled-back fixture transaction.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { Client } = require('../../backend/node_modules/pg')
async function main() {
  const db = new Client({ connectionString: 'postgres://postgres:local-fixture@127.0.0.1:45432/postgres' })
  await db.connect()
  try {
    await db.query('BEGIN')
    await db.query('CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA fixture_grants')
    await db.query('SET LOCAL search_path TO fixture_grants, public')
    await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA fixture_grants GRANT ALL ON TABLES TO anon, authenticated')
    await db.query(fs.readFileSync('backend/src/config/schema.sql', 'utf8'))
    const result = await db.query(`SELECT role, tab, privilege FROM
      unnest(ARRAY['anon','authenticated']) role,
      unnest(ARRAY['users','rooms','code_snapshots','messages','room_participants']) tab,
      unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) privilege
      WHERE has_table_privilege(role, 'fixture_grants.' || tab, privilege)`)
    assert.equal(result.rowCount, 0)
    console.log('PASS both hosted API roles lack direct privileges on all five application tables')
  } finally {
    await db.query('ROLLBACK')
    await db.end()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
