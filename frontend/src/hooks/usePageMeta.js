import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { pageHead } from '../utils/pageHead'

export default function usePageMeta({ title, noindex = false } = {}) {
  const { pathname } = useLocation()
  useEffect(() => {
    const head = pageHead(pathname, noindex)
    document.title = title ? title + ' | CodeCollab' : head.title
    document.head.querySelectorAll('[data-page-head]').forEach(node => node.remove())
    for (const [tag, attributes, text] of head.tags) {
      const node = document.createElement(tag)
      node.setAttribute('data-page-head', '')
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
      if (text) node.textContent = text
      document.head.appendChild(node)
    }
  }, [pathname, title, noindex])
}
