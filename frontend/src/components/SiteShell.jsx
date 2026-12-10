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
  const [progress, setProgress] = useState(0)
  const lastView = useRef(null)
  const content = useRef(null)
  const declineButton = useRef(null)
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
    window.scrollTo(0, 0)
    const update = () => {
      const max = document.documentElement.scrollHeight - innerHeight
      setProgress(max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0)
    }
    const observer = new ResizeObserver(update)
    observer.observe(content.current)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => { observer.disconnect(); window.removeEventListener('scroll', update) }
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
  }
  return <>
    <a className="skip-site" href="#site-content" onClick={skipNavigation}>Skip to content</a>
    {(!choice || preferences) && <section className="cookie-choice" aria-label="Cookie preferences">
      <span>Allow optional analytics to measure public page visits and campaign links?</span>
      <button ref={declineButton} onClick={() => choose('deny')}>Decline</button><button onClick={() => choose('allow')}>Allow analytics</button>
    </section>}
    <div id="site-content" ref={content} tabIndex={-1}>{children}</div>
    {progress > 0.15 && <button className="back-top" onClick={() => { window.scrollTo(0, 0); document.querySelector('.site-brand')?.focus() }}>↑ Back to top</button>}
  </>
}
