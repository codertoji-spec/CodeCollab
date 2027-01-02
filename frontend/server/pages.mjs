import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const folder = path.resolve('.server')
const entries = /^\/(?:|how-it-works|help|privacy|login|reset-password|setup-username|auth\/google\/success|dashboard|my-rooms|room\/[^/]+)\/?$/

export default function serverPages() {
  let output
  function middleware(render) {
    return async (req, res, next) => {
      const pathname = new URL(req.url, 'http://localhost').pathname
      if (!['GET', 'HEAD'].includes(req.method) || !entries.test(pathname)) return next()
      try {
        const html = await render(pathname)
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(req.method === 'HEAD' ? undefined : html)
      } catch (error) { next(error) }
    }
  }
  return {
    name: 'server-pages',
    configResolved(config) { output = path.resolve(config.build.outDir) },
    configureServer(server) {
      server.middlewares.use(middleware(async pathname => {
        const template = await server.transformIndexHtml(pathname, await readFile('index.html', 'utf8'))
        const { renderPage } = await server.ssrLoadModule('/server/render.jsx')
        return renderPage(template, pathname)
      }))
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(async pathname => {
        const { renderPage } = require(path.join(folder, 'render.cjs'))
        return renderPage(await readFile(path.join(folder, 'template.html'), 'utf8'), pathname)
      }))
    },
    async writeBundle() {
      await mkdir(folder, { recursive: true })
      await build({
        configFile: false, plugins: [react()], publicDir: false,
        // React Router's file format depends on Node settings that differ on Vercel, so bundle it.
        ssr: { noExternal: ['ogl', 'react-icons', 'react-router-dom', 'react-router'] },
        build: { ssr: 'server/render.jsx', outDir: folder, emptyOutDir: true,
          rollupOptions: { output: { format: 'cjs', entryFileNames: 'render.cjs' } } },
      })
      // Static files can take precedence over Vercel rewrites. Keep an unrendered
      // template for the function and serve complete HTML at the static root.
      const index = path.join(output, 'index.html')
      const template = await readFile(index, 'utf8')
      const { renderPage } = require(path.join(folder, 'render.cjs'))
      await writeFile(path.join(folder, 'template.html'), template)
      await writeFile(index, renderPage(template, '/'))
      await writeFile(path.join(output, '404.html'), renderPage(template, '/404'))
    },
  }
}
