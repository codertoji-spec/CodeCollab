import { useEffect, useRef, useState } from 'react'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

export default function RoomInvitations({ room, onClose, onEnter, onReplace }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  const [codes, setCodes] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setLoadError(false)
    axios.get(`${API}/rooms/${room.id}/invitations`, {
      signal: abort.signal, headers: { Authorization: `Bearer ${localStorage.getItem('cc_token')}` },
    }).then(({ data }) => setCodes(data)).catch(() => { if (!abort.signal.aborted) setLoadError(true) })
    return () => abort.abort()
  }, [room.id, attempt])

  async function replace() {
    if (!window.confirm('Replace both invitation codes? The old codes will stop working. Existing members keep their access.')) return
    setBusy(true)
    setMessage('')
    try {
      const { data } = await axios.post(`${API}/rooms/${room.id}/invitations`,
        { expectedViewCode: codes.view_code },
        { headers: { Authorization: `Bearer ${localStorage.getItem('cc_token')}` } })
      setCodes(data)
      onReplace({ ...room, ...data })
      setMessage('Both invitation codes were replaced.')
    } catch (err) {
      setMessage(err.response?.data?.error || 'Could not confirm replacement. Refresh to check the current codes.')
    } finally {
      setBusy(false)
    }
  }

  async function copy(code, label) {
    try {
      await navigator.clipboard.writeText(code)
      setMessage(label + ' code copied.')
    } catch {
      setMessage('Select the code and copy it manually.')
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="share-title" onCancel={onClose}
      onClick={e => { if (e.target === dialog.current) onClose() }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl bg-[#100f16] p-0 text-white backdrop:bg-black/60">
      <div className="p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <h3 id="share-title" className="text-2xl font-bold">Share Workspace</h3>
          <button onClick={onClose} aria-label="Close share workspace dialog" className="p-2">✕</button>
        </div>
        <p className="my-5 text-sm text-slate-300">Invite collaborators to {room.name}.</p>
        {!codes && (loadError ? <button onClick={() => setAttempt(n => n + 1)}>Could not load codes. Retry</button> : <p role="status">Loading invitations…</p>)}
        {codes && [
          ['Editor', codes.room_code, 'Can write and execute'],
          ['Viewer', codes.view_code, 'Read-only live view'],
        ].map(([label, code, hint]) => (
          <div key={label} className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-sm">{label} access <span className="ml-2 text-xs text-slate-400">{hint}</span></p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <code className="text-xl tracking-wider">{code}</code>
              <button onClick={() => copy(code, label)} aria-label={'Copy ' + label.toLowerCase() + ' code'}
                className="rounded-lg bg-white/10 px-3 py-2 text-sm">Copy</button>
            </div>
          </div>
        ))}
        <button onClick={replace} disabled={busy || !codes} className="py-2 text-sm underline disabled:opacity-50">
          {busy ? 'Replacing…' : 'Replace invitation codes'}
        </button>
        <p role="status" className="text-sm text-slate-300">{message}</p>
        <button onClick={() => onEnter(room)} className="mt-5 w-full rounded-xl bg-white py-3 font-bold text-black">
          Enter Workspace →
        </button>
      </div>
    </dialog>
  )
}
