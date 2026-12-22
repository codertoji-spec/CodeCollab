import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { inject, pageview } from '@vercel/analytics'

const publicPages = new Set(['/', '/help', '/privacy'])
function publicEvent(event) {
  if (localStorage.getItem('cc_analytics') !== 'allow') return null
  const url = new URL(event.url, location.origin)
  if (!publicPages.has(url.pathname)) return null
  const clean = new URL(url.pathname, location.origin)
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
    const value = url.searchParams.get(key)
    if (value && /^[\w .-]{1,80}$/.test(value)) clean.searchParams.set(key, value)
  }
  return { ...event, url: clean.href }
}

export default function SiteShell({ children }) {
  const { pathname, search } = useLocation()
  const [choice, setChoice] = useState(() => typeof window === 'undefined' ? null : localStorage.getItem('cc_analytics'))
  const [preferences, setPreferences] = useState(false)
  const lastView = useRef(null)
  const content = useRef(null)
  const declineButton = useRef(null)
  const preferencesTrigger = useRef(null)
  useEffect(() => {
    if (preferences) {
      declineButton.current.focus({ preventScroll: true })
      declineButton.current.closest('section').scrollIntoView({ block: 'center' })
    }
  }, [preferences])
  function skipNavigation(event) {
    event.preventDefault()
    const target = content.current.querySelector('[data-main-content]') || content.current
    target.focus()
    target.scrollIntoView()
  }
  useEffect(() => {
    const section = pathname === '/privacy' && document.getElementById(window.location.hash.slice(1))
    if (section) section.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname])
  useEffect(() => {
    if (choice !== 'allow' || !publicPages.has(pathname)) { lastView.current = null; return }
    const view = publicEvent({ type: 'pageview', url: location.href })
    if (!view || lastView.current === view.url) return
    lastView.current = view.url
    inject({ disableAutoTrack: true, beforeSend: publicEvent })
    pageview({ route: pathname, path: view.url })
  }, [choice, pathname, search])
  function choose(next) {
    localStorage.setItem('cc_analytics', next)
    setChoice(next)
    setPreferences(false)
    preferencesTrigger.current?.focus()
    preferencesTrigger.current = null
  }
  function openPreferences(event) {
    preferencesTrigger.current = event.currentTarget
    setPreferences(true)
  }
  return <>
    <a className="skip-site" href="#site-content" onClick={skipNavigation}>Skip to content</a>
    {(!choice || preferences) && <section className="cookie-choice" aria-label="Cookie preferences">
      <div className="cookie-message">
        <svg aria-hidden="true" viewBox="0 0 40 40" width="40" height="40">
          <path d="M21 3a17 17 0 1 0 16 17 8 8 0 0 1-9-8 8 8 0 0 1-7-9Z"
            fill="#f6bf69" stroke="#7b3a17" strokeWidth="1.7" strokeLinejoin="round" />
          <path fill="#643319" d="M12 11h4v4h-4zM9 21h4v4H9zm11-3h4v4h-4zm-2 10h4v4h-4zm10-5h3v3h-3zM27 3h3v3h-3zm7 7h4v4h-4z" />
        </svg>
        <div>
          <strong>Allow optional analytics?</strong>
          <p>Help us count public page visits and measure campaign traffic.{' '}
            <a href="/privacy#storage" target="_blank" rel="noreferrer">Privacy details</a>
          </p>
        </div>
      </div>
      <div className="cookie-actions">
        <button ref={declineButton} onClick={() => choose('deny')}>Decline</button>
        <button onClick={() => choose('allow')}>Allow cookies</button>
      </div>
    </section>}
    <div id="site-content" ref={content} tabIndex={-1}>{children(openPreferences)}</div>
  </>
}
