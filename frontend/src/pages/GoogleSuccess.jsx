import { useEffect } from 'react'

export default function GoogleSuccess() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const token = params.get('token')
    if (!token) {
      window.location.replace('/login?error=google_failed')
      return
    }
    localStorage.setItem('cc_token', token)
    window.location.replace(params.get('isNew') === 'true' ? '/setup-username' : '/dashboard')
  }, [])

  return (
    <div className="min-h-screen bg-dark-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span className="text-slate-400 font-mono text-sm">Completing sign-in...</span>
      </div>
    </div>
  )
}
