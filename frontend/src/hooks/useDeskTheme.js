import { useState } from 'react'

const key = 'cc_desk_theme'

// The light or dark choice shared by the dashboard, rooms and loading screen.
export default function useDeskTheme() {
  const [light, setLight] = useState(() => typeof window !== 'undefined' && localStorage.getItem(key) === 'light')
  function toggle() {
    localStorage.setItem(key, light ? 'dark' : 'light')
    setLight(!light)
  }
  return [light, toggle]
}
