import React from 'react'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server.js'
import App from '../src/App'

export function renderPage(template, pathname) {
  // Only the route is needed for first paint. Secrets in callback queries and
  // private data from the API must never become part of the HTML response.
  const markup = renderToString(<StaticRouter location={pathname}><App /></StaticRouter>)
  // Keep credential forms disabled until React installs submit handlers.
  // Otherwise the browser's default form submission can serialize named fields.
  const formPage = ['/login', '/reset-password', '/setup-username'].includes(pathname.toLowerCase().replace(/\/$/, ''))
  const initial = formPage ? '<div inert>' + markup + '</div>' : markup
  return template.replace('<div id="root"></div>', () => '<div id="root">' + initial + '</div>')
}
