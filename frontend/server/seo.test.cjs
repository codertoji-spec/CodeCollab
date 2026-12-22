// Run with node --test frontend/server/seo.test.cjs after the frontend build.
const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const handler = require('../api/page.js')
const read = name => readFileSync(path.join(__dirname, '../dist', name), 'utf8')
const origin = 'https://code-collab-woad.vercel.app'

function render(route) {
  let html
  handler({ method: 'GET', query: { route, utm_source: 'campaign-test' } }, {
    setHeader() {},
    end(body) { html = body },
  })
  return html
}

test('static entry and server pages agree with the public sitemap', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])
  assert.deepEqual(urls.sort(), ['/', '/help', '/how-it-works', '/login', '/privacy'].map(route => origin + route))
  const titles = new Set()
  const descriptions = new Set()
  for (const url of urls) {
    const route = new URL(url).pathname.slice(1)
    const html = render(route)
    assert.equal(html.match(/rel="canonical"/g)?.length, 1)
    assert.ok(html.includes('rel="canonical" href="' + url + '"'))
    assert.ok(html.includes('property="og:url" content="' + url + '"'))
    assert.ok(html.includes('name="twitter:url" content="' + url + '"'))
    assert.doesNotMatch(html, /noindex|campaign-test/)
    assert.match(html, /<h1\b/)
    titles.add(html.match(/<title>([^<]+)<\/title>/)[1])
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1])
    if (!route) {
      assert.equal(read('index.html'), html)
      const schema = JSON.parse(html.match(/type="application\/ld\+json">(.+?)<\/script>/)[1])
      assert.equal(schema.url, url)
      assert.equal(schema.name, 'CodeCollab')
      for (const link of ['/help', '/how-it-works', '/login', '/privacy']) assert.ok(html.includes('href="' + link + '"'))
    }
  }
  assert.equal(titles.size, urls.length)
  assert.equal(descriptions.size, urls.length)
  assert.match(render('login'), /<div inert>/)
  assert.equal(render('help/'), render('help'))
})

test('private and missing pages have no public canonical or structured data', () => {
  const pages = ['room/example', 'dashboard', 'my-rooms', 'auth/google/success', 'setup-username', 'reset-password']
  for (const html of [read('404.html'), ...pages.map(render)]) {
    assert.match(html, /name="robots" content="noindex/)
    assert.doesNotMatch(html, /rel="canonical"|application\/ld\+json|og:url|twitter:url/)
  }
})
