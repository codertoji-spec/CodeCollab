const { readFileSync } = require('node:fs')
const path = require('node:path')
const { renderPage } = require('../.server/render.cjs')
const template = readFileSync(path.join(__dirname, '../.server/template.html'), 'utf8')

module.exports = (req, res) => {
  const route = req.query.route
  const pathname = typeof route === 'string' ? '/' + route.split('?')[0] : '/'
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(req.method === 'HEAD' ? undefined : renderPage(template, pathname))
}
