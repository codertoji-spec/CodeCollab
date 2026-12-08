// Check the response body before a browser has executed any JavaScript.
const assert = require('node:assert/strict')
const origin = process.argv[2] || 'http://127.0.0.1:45173'
async function main() {
  for (const [path, marker] of [
    ['/', 'Start Coding Free'], ['/help', 'Frequently asked questions'], ['/privacy', 'Account Information'],
    ['/login', 'login-password'], ['/reset-password?token=fixture-private-value', 'reset-new-password'],
    ['/dashboard', 'Loading CodeCollab'], ['/my-rooms', 'Loading CodeCollab'],
    ['/room/fixture-room', 'Loading CodeCollab'], ['/auth/google/success', 'Completing sign-in'],
    ['/setup-username', 'setup-username-input'],
  ]) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('cache-control'), 'no-store', path)
    const body = await response.text()
    assert.ok(body.includes(marker), path + ' expected ' + marker)
    assert.ok(!body.includes('fixture-private-value'), path)
    if (path.startsWith('/login') || path.startsWith('/reset-password') || path === '/setup-username') {
      assert.ok(body.includes('<div inert>'), 'Credential forms must wait for client submit handlers')
    }
  }
  console.log('PASS 10 server-rendered routes, private shells and reset-token exclusion')
}
main().catch(e => { console.error(e); process.exitCode = 1 })
