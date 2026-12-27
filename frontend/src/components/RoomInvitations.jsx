import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { FiArrowRight, FiCopy, FiEdit2, FiEye, FiX } from 'react-icons/fi'
import useDeskTheme from '../hooks/useDeskTheme'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

export default function RoomInvitations({ room, onClose, onEnter, onReplace }) {
  const dialog = useRef(null)
  const [light] = useDeskTheme()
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
      data-light={light}
      className="share-dialog m-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl border border-[var(--line)] p-0 shadow-2xl backdrop:bg-black/60">
      <div className="p-4 sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <h3 id="share-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">Share <span className="text-[var(--accent)]">workspace</span></h3>
          <button onClick={onClose} aria-label="Close share workspace dialog" className="shrink-0 rounded-full border border-[var(--line)] p-2.5 hover:text-[var(--accent)]"><FiX size={20} /></button>
        </div>
        <p className="mt-2 mb-5 text-[var(--sub)] [overflow-wrap:anywhere]">Invite collaborators to <strong className="text-[var(--ink)]">{room.name}</strong>.</p>
        {!codes && (loadError ? <button onClick={() => setAttempt(n => n + 1)}>Could not load codes. Retry</button> : <p role="status">Loading invitations…</p>)}
        {codes && [
          ['Editor', codes.room_code, 'Can edit and run code', FiEdit2],
          ['Viewer', codes.view_code, 'Read-only live view', FiEye],
        ].map(([label, code, hint, Icon]) => (
          <div key={label} className="mb-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 sm:p-4">
            <p className="flex items-center gap-2 font-semibold"><Icon className="text-[var(--accent)]" />{label} access</p>
            <p className="mt-1 text-sm text-[var(--sub)]">{hint}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <code className="select-all text-xl tracking-wider">{code}</code>
              <button onClick={() => copy(code, label)} aria-label={'Copy ' + label.toLowerCase() + ' code'}
                className="flex min-h-11 items-center gap-2 rounded-full border border-[var(--line)] px-4 text-sm font-semibold hover:text-[var(--accent)]"><FiCopy />Copy</button>
            </div>
          </div>
        ))}
        <button onClick={replace} disabled={busy || !codes} className="min-h-11 text-sm text-[var(--accent)] underline underline-offset-4 disabled:opacity-50">
          {busy ? 'Replacing…' : 'Replace invitation codes'}
        </button>
        <p role="status" className="text-sm text-[var(--sub)]">{message}</p>
        <button onClick={() => onEnter(room)} className="mt-4 flex w-full items-center justify-center gap-3 rounded-full bg-[var(--primary)] py-3.5 font-semibold text-[var(--on-primary)] hover:brightness-110">
          Enter workspace <FiArrowRight size={20} />
        </button>
      </div>
    </dialog>
  )
}
