// The disposable server derives its storage key from this fixture secret.
process.env.PQ_MASTER_KEY = 'local-fixture'
const storageCrypto = require('../../backend/src/services/pqCrypto')
const assert = require('node:assert/strict')
const pw = require('playwright-core')
const { Client } = require('../../backend/node_modules/pg')
const Y = require('../../backend/node_modules/yjs')
const ui = 'http://127.0.0.1:45173'
const fixture = 'const price = 7;\nconsole.log(price * 6);'
const engine = process.argv[2] || 'chromium'

async function login(context, user) {
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => console.error('Browser error:', error.message))
  await page.goto(ui + '/login')
  await page.locator('input[type=email]').fill(user + '@example.test')
  const password = page.locator('input[type=password]')
  await password.fill('incorrect')
  await password.press('Enter')
  await page.getByText('Invalid email or password', { exact: true }).waitFor()
  await password.fill('Local-fixture-123')
  if (engine === 'chromium') {
    await password.press('Tab')
    assert.equal(await page.locator(':focus').textContent(), 'Sign In')
  }
  await page.keyboard.press('Enter')
  await page.waitForURL('**/dashboard')
  return page
}

async function main() {
  const db = new Client({ connectionString: 'postgres://postgres:local-fixture@127.0.0.1:45432/postgres' })
  const browser = await pw[engine].launch(engine === 'chromium' && process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH } : {})
  console.log(engine, browser.version())
  try {
    await db.connect()
    const author = await browser.newContext({ viewport: { width: 1280, height: 850 } })
    const reader = await browser.newContext({ viewport: { width: 390, height: 844 } })
    for (const context of [author, reader]) {
      await context.route(/^https?:/, route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort())
    }
    let page = await login(author, 'author')
    // Exercise the local callback page with a fixture user's own valid session.
    const session = await page.evaluate(() => localStorage.getItem('cc_token'))
    // A temporary failure restoring the profile must preserve the stored session.
    const profileUrl = 'http://127.0.0.1:45000/api/auth/me'
    await page.route(profileUrl, route => route.fulfill({ status: 503, json: { error: 'Temporary outage' } }))
    await page.reload()
    await page.waitForURL(ui + '/login')
    assert.ok(await page.evaluate(() => Boolean(localStorage.getItem('cc_token'))))
    await page.unroute(profileUrl)
    await page.evaluate(() => localStorage.removeItem('cc_token'))
    await page.goto(ui + '/auth/google/success#token=' + session + '&isNew=true')
    await page.waitForURL(ui + '/setup-username')
    await page.locator('input').first().waitFor()
    await page.goto(ui + '/auth/google/success#token=' + session)
    await page.waitForURL(ui + '/dashboard')
    console.log('PASS callback landed on clean setup and dashboard URLs')
    const name = 'Inventory totals ' + Date.now()
    await page.getByPlaceholder('e.g. System Architecture...').fill(name)
    const created = page.waitForResponse(r => r.url().endsWith('/rooms/create'))
    await page.getByRole('button', { name: 'Launch Workspace' }).press('Enter')
    const { room } = await (await created).json()
    const oldEditorCode = room.room_code
    const oldViewerCode = room.view_code
    const rotated = page.waitForResponse(r => r.url().endsWith('/invitations') && r.request().method() === 'POST')
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Replace invitation codes' }).click()
    const codes = await (await rotated).json()
    assert.notEqual(codes.room_code, oldEditorCode)
    assert.notEqual(codes.view_code, oldViewerCode)
    await page.getByText(codes.room_code, { exact: true }).waitFor()
    const invitationUrl = 'http://127.0.0.1:45000/api/rooms/' + room.id + '/invitations'
    async function attemptReplacement(tab, expectedViewCode) {
      const token = await tab.evaluate(() => localStorage.getItem('cc_token'))
      return tab.request.post(invitationUrl, {
        headers: { Authorization: 'Bearer ' + token }, data: { expectedViewCode },
      })
    }
    assert.equal((await attemptReplacement(page, oldViewerCode)).status(), 409)
    Object.assign(room, codes)
    await page.getByRole('button', { name: /Enter Workspace/ }).click()
    async function persisted(expected) {
      for (let i = 0; i < 100; i++) {
        const { rows } = await db.query('SELECT yjs_state FROM rooms WHERE id=$1', [room.id])
        if (rows[0].yjs_state) {
          const doc = new Y.Doc()
          Y.applyUpdate(doc, storageCrypto.decryptAtRest(rows[0].yjs_state))
          const text = doc.getText('monaco').toString()
          doc.destroy()
          if (text === expected) return
        }
        await new Promise(r => setTimeout(r, 100))
      }
      throw Error('PostgreSQL document differed from ' + JSON.stringify(expected))
    }
    await page.locator('.view-lines').waitFor()
    async function replace(code) {
      await page.locator('.view-lines').click()
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Backspace')
      const lines = code.split('\n')
      for (const [index, line] of lines.entries()) {
        if (index) await page.keyboard.press('Enter')
        if (line) await page.keyboard.insertText(line)
      }
    }
    if (engine === 'firefox') {
      const pasted = '// Inventory\n' + fixture
      const scratch = page.getByPlaceholder(/Enter input here/)
      await scratch.fill(pasted)
      await scratch.press('ControlOrMeta+a')
      await scratch.press('ControlOrMeta+c')
      await page.locator('.view-lines').click()
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('ControlOrMeta+v')
      await persisted(pasted)
      await scratch.fill('')
      console.log('PASS multiline keyboard paste')
    }
    await db.query('BEGIN')
    try {
      await db.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE', [room.id])
      await replace(fixture)
      await page.getByRole('status').filter({ hasText: 'Saving…' }).waitFor()
      // Hold the row past the checkpoint deadline. A timer alone must never signal Saved.
      await new Promise(resolve => setTimeout(resolve, 5500))
      assert.equal(await page.getByRole('status').textContent(), 'Saving…')
    } finally {
      await db.query('ROLLBACK')
    }
    await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor()
    await persisted(fixture)
    console.log('PASS save indicator waited for PostgreSQL commit')
    const viewer = await login(reader, 'reader')
    await viewer.getByRole('button', { name: 'Join Room' }).click()
    const join = viewer.getByPlaceholder('XXXXXX')
    for (const oldCode of [oldEditorCode, oldViewerCode]) {
      await join.fill(oldCode)
      const denied = viewer.waitForResponse(r => r.url().endsWith('/rooms/join'))
      await join.press('Enter')
      assert.equal((await denied).status(), 404)
      await viewer.getByText(/Room not found/).waitFor()
    }
    const viewResponse = viewer.waitForResponse(r => r.url().endsWith('/rooms/join'))
    await join.fill(room.view_code)
    await join.press('Enter')
    const payload = await (await viewResponse).json()
    assert.equal(payload.role, 'viewer')
    assert.equal(Object.hasOwn(payload.room, 'room_code'), false)
    assert.equal((await attemptReplacement(viewer, room.view_code)).status(), 409)
    console.log('PASS creator replaced both invitations, stale and viewer replacements refused')
    await viewer.waitForURL('**/room/' + room.id)
    await viewer.locator('.view-lines').waitFor({ state: 'attached' })
    const chatBox = await viewer.getByRole('button', { name: 'Chat', exact: true }).boundingBox()
    assert.ok(chatBox.x >= 0 && chatBox.x + chatBox.width <= 390, 'Chat control outside narrow viewport')
    await viewer.waitForFunction(() => document.querySelector('.view-lines')?.textContent.replace(/\s/g, '').includes('price*6'))
    assert.equal(await viewer.getByRole('button', {name:/▶ Run/}).count(), 0)
    await viewer.getByRole('button', { name: 'Chat', exact: true }).click()
    await viewer.getByPlaceholder('Type a message…').fill('Checking the inventory total')
    await viewer.getByPlaceholder('Type a message…').press('Enter')
    await page.getByText('Checking the inventory total', { exact: true }).waitFor()
    await viewer.getByRole('button', { name: 'Chat', exact: true }).click()
    console.log('PASS login, room creation, invalid join, viewer sync and chat')
    await page.getByRole('button', { name: /History/ }).click()
    const label = page.getByLabel('Snapshot label (optional)')
    await label.fill('x'.repeat(101))
    await label.press('Enter')
    await page.getByText('Use 100 characters or fewer for the snapshot label.').waitFor()
    assert.equal((await db.query('SELECT id FROM code_snapshots WHERE room_id=$1', [room.id])).rowCount, 0)
    await label.fill('Inventory baseline')
    await label.press('Enter')
    await page.getByRole('button', { name: /^Inventory baseline/ }).click()
    assert.equal(await page.getByLabel('Snapshot source code').textContent(), fixture)
    await page.getByLabel('Close version history').click()
    await replace('')
    await persisted('')
    await page.close()
    page = await author.newPage()
    page.setDefaultTimeout(12000)
    await page.goto(ui + '/my-rooms')
    const card = page.getByRole('heading', { name, exact: true }).locator('xpath=../..')
    await page.getByRole('button', { name: 'Actions for ' + name, exact: true }).click()
    page.once('dialog', dialog => dialog.dismiss())
    await page.getByRole('button', { name: 'Delete Room' }).click()
    assert.equal((await db.query('SELECT id FROM rooms WHERE id=$1', [room.id])).rowCount, 1)
    await card.getByRole('button', { name: 'Open Room' }).click()
    await page.waitForURL('**/room/' + room.id)
    await page.getByRole('button', { name: /▶ Run/ }).waitFor()
    await page.locator('.view-lines').waitFor()
    await page.getByRole('button', { name: /History/ }).click()
    await page.getByRole('button', { name: /^Inventory baseline/ }).click()
    // Saving the reopened buffer lets an independent database reader check every byte.
    await page.getByLabel('Snapshot label (optional)').fill('Reopened buffer')
    await page.getByLabel('Snapshot label (optional)').press('Enter')
    await page.getByText('Reopened buffer', { exact: true }).waitFor()
    const reopened = await db.query('SELECT code FROM code_snapshots WHERE room_id=$1 AND label=$2', [room.id, 'Reopened buffer'])
    assert.equal(storageCrypto.decryptTextAtRest(reopened.rows[0].code), '')
    await page.getByRole('button', { name: 'Current code' }).click()
    await page.getByText('This editor is empty').waitFor()
    await viewer.getByRole('button', { name: 'History', exact: true }).click()
    await viewer.getByRole('button', { name: 'Current code' }).click()
    await viewer.getByText('This editor is empty').waitFor()
    assert.equal(await viewer.getByRole('button', { name: /^Restore/ }).count(), 0)
    await page.getByRole('button', { name: 'Restore…', exact: true }).click()
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.getByText('This editor is empty').waitFor()
    await persisted('')
    await page.getByRole('button', { name: 'Restore…', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restore snapshot', exact: true }).click()
    await page.getByText('Snapshot restored', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Current source code').textContent(), fixture)
    await persisted(fixture)
    assert.equal(await viewer.getByLabel('Current source code').textContent(), fixture)
    await viewer.getByLabel('Close version history').click()
    await page.getByLabel('Close version history').click()
    await viewer.waitForFunction(() => document.querySelector('.view-lines')?.textContent.replace(/\s/g, '').includes('price*6'))
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    assert.equal(await page.locator('.print-source').textContent(), fixture)
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async () => { throw new Error('Clipboard unavailable') } } }))
    await page.getByRole('button', { name: 'Copy', exact: true }).click()
    await page.getByRole('button', { name: 'Copy failed' }).waitFor()
    console.log('PASS cancelled deletion, complete printable source and clipboard failure feedback')
    console.log('PASS persisted edit, blank reopen, snapshot preview and restore')
    await page.getByRole('button', { name: /▶ Run/ }).press('Enter')
    for (const participant of [page, viewer]) {
      if (process.argv.includes('--compiler-fixture')) {
        await participant.getByText('Exit: 0', { exact: true }).waitFor()
        assert.equal(await participant.locator('pre:visible').textContent(), '42\n')
      } else {
        await participant.getByText(/Code execution is disabled/).waitFor()
        await participant.getByText('Exit: 1', { exact: true }).waitFor()
      }
    }
    console.log('PASS execution result visible to both participants')
    await viewer.goto(ui + '/dashboard')
    await viewer.getByRole('button', { name: 'Join Room' }).click()
    await viewer.getByPlaceholder('XXXXXX').fill(room.room_code)
    await viewer.getByPlaceholder('XXXXXX').press('Enter')
    await viewer.getByRole('button', { name: /▶ Run/ }).waitFor()
    await viewer.setViewportSize({ width: 1280, height: 850 })
    async function annotate(tab, line, note) {
      const row = tab.locator('.view-line').nth(line)
      await row.click()
      await tab.keyboard.press('End')
      await tab.keyboard.insertText(note)
    }
    await Promise.all([annotate(page, 0, ' // price'), annotate(viewer, 1, ' // total')])
    const combined = 'const price = 7; // price\nconsole.log(price * 6); // total'
    await persisted(combined)
    for (const tab of [page, viewer]) {
      await tab.waitForFunction(() => document.querySelector('.view-lines')?.textContent.replace(/\s/g, '').includes('//priceconsole.log(price*6);//total'))
    }
    console.log('PASS two editors modified separate lines and converged')
    const headers = { Authorization: 'Bearer ' + await page.evaluate(() => localStorage.getItem('cc_token')) }
    const api = 'http://127.0.0.1:45000/api'
    const coldRoom = await page.request.post(api + '/rooms/create', { headers, data: { name: 'Recovered inventory' } })
    const coldId = (await coldRoom.json()).room.id
    const stored = (await db.query('SELECT yjs_state FROM rooms WHERE id=$1', [room.id])).rows[0].yjs_state
    // An unreadable record must survive a failed join. Repair the disposable record and retry.
    const broken = Buffer.from([255])
    await db.query('UPDATE rooms SET yjs_state=$1 WHERE id=$2', [broken, coldId])
    await page.goto(ui + '/room/' + coldId)
    await page.getByText('An internal error occurred while joining the room.').waitFor()
    assert.deepEqual((await db.query('SELECT yjs_state FROM rooms WHERE id=$1', [coldId])).rows[0].yjs_state, broken)
    await db.query('UPDATE rooms SET yjs_state=$1 WHERE id=$2', [stored, coldId])
    await page.reload()
    await page.waitForFunction(() => document.querySelector('.view-lines')?.textContent.replace(/\s/g, '').includes('price*6'))
    await page.getByRole('heading', { name: 'Recovered inventory', exact: true }).waitFor()
    console.log('PASS direct URL loaded server room name, preserved original bytes and recovered after retry')

  } finally {
    await browser.close()
    await db.end()
  }
}
main().catch(err => { console.error(err); process.exitCode = 1 })
