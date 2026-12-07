// Run after a release build. Never print configured secret values.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const dotenv = require('../../backend/node_modules/dotenv')
const dist = path.resolve(process.argv[2] || 'frontend/dist')
const values = Object.entries(process.env)
for (const file of ['backend/.env', '.env']) {
  if (fs.existsSync(file)) values.push(...Object.entries(dotenv.parse(fs.readFileSync(file))))
}
const secrets = values.filter(([key, value]) =>
  /^(JWT_SECRET|SESSION_SECRET|BREVO_API_KEY|GOOGLE_CLIENT_SECRET|DATABASE_URL|POSTGRES_PASSWORD|APP_DB_PASSWORD|JDOODLE_CLIENT_SECRET(?:_\d+)?)$/.test(key)
  && value.length >= 12)
const files = fs.readdirSync(dist, { recursive: true }).filter(file => /\.(?:js|css|html|json|map)$/.test(file))
assert.ok(files.some(file => file.endsWith('.js')), 'Expected a built JavaScript bundle')
assert.ok(secrets.length, 'Provide a test signing secret to check the build')
for (const file of files) {
  const content = fs.readFileSync(path.join(dist, file))
  for (const [key, value] of secrets) {
    assert.ok(!content.includes(Buffer.from(value)), 'Built file contains a configured ' + key)
  }
}
console.log('PASS configured server secret values absent from ' + files.length + ' release files')
