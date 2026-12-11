import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { LuX } from 'react-icons/lu'
import './VersionHistory.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('cc_token')}` })
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
})

function snapshotName(snapshot) {
  return snapshot.label || 'Unnamed snapshot'
}

export default function VersionHistory({ roomId, isEditor, getCode, watchCode, onRestore, onClose }) {
  const [snapshots, setSnapshots] = useState([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState(false)
  const [preview, setPreview] = useState(null)
  const [view, setView] = useState('snapshot')
  const [currentCode, setCurrentCode] = useState(getCode)
  const [label, setLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const listRequest = useRef(null)
  const previewRequest = useRef(null)
  const dialog = useRef(null)
  const cancel = useRef(null)
  const restoreButton = useRef(null)

  const selectSnapshot = useCallback(async (id) => {
    previewRequest.current?.abort()
    const controller = new AbortController()
    previewRequest.current = controller
    setPreview({ id, loading: true })
    try {
      const { data } = await axios.get(`${API}/rooms/${roomId}/snapshots/${id}`, {
        headers: auth(), signal: controller.signal,
      })
      if (!controller.signal.aborted) setPreview({ id, code: data.code })
    } catch {
      if (!controller.signal.aborted) setPreview({ id, error: true })
    }
  }, [roomId])

  const load = useCallback(async () => {
    listRequest.current?.abort()
    const controller = new AbortController()
    listRequest.current = controller
    setLoading(true)
    setListError(false)
    try {
      const { data } = await axios.get(`${API}/rooms/${roomId}/snapshots?view=summary`, {
        headers: auth(), signal: controller.signal,
      })
      if (!controller.signal.aborted) setSnapshots(data.snapshots || [])
    } catch {
      if (!controller.signal.aborted) setListError(true)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [roomId])

  useEffect(() => {
    load()
    return () => {
      listRequest.current?.abort()
      previewRequest.current?.abort()
    }
  }, [load])

  useEffect(() => {
    if (!loading && !listError && snapshots.length && !snapshots.some(snapshot => snapshot.id === preview?.id)) {
      selectSnapshot(snapshots[0].id)
    }
  }, [loading, listError, preview, snapshots, selectSnapshot])

  useEffect(() => {
    if (view !== 'current') return
    const refresh = () => setCurrentCode(getCode())
    refresh()
    return watchCode(refresh)
  }, [view, getCode, watchCode])

  async function saveNow(event) {
    event.preventDefault()
    if (!isEditor || saving) return
    const snapshotLabel = label.trim()
    if (snapshotLabel.length > 100) {
      setFeedback('Use 100 characters or fewer for the snapshot label.')
      return
    }
    setSaving(true)
    setFeedback('')
    try {
      await axios.post(`${API}/rooms/snapshot`, {
        roomId, code: getCode(), label: snapshotLabel || null,
      }, { headers: auth() })
      setLabel('')
      setFeedback('Snapshot saved')
      await load()
    } catch {
      setFeedback('Could not save the snapshot. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const selected = snapshots.find(snapshot => snapshot.id === preview?.id)
  const ready = Boolean(selected) && typeof preview?.code === 'string'
  const code = view === 'current' ? currentCode : ready ? preview.code : null
  const lineCount = code === null || code === '' ? 0 : code.split('\n').length

  function restoreSnapshot() {
    if (!isEditor || !ready) return
    onRestore(preview.code)
    setCurrentCode(getCode())
    setView('current')
    setFeedback('Snapshot restored')
    dialog.current.close()
  }

  return (
    <section className="version-history" aria-labelledby="version-history-title">
      <header className="version-history-header">
        <h2 id="version-history-title">Version history</h2>
        <button type="button" className="version-history-close" onClick={onClose} aria-label="Close version history"><LuX aria-hidden="true" /></button>
      </header>
      <div className="version-history-body">
        <section className="version-history-rail" aria-label="Snapshots">
          <h3>Snapshots</h3>
          <div className="version-history-list" aria-busy={loading}>
            {loading && !snapshots.length && <p role="status">Loading history…</p>}
            {listError && <button type="button" className="version-history-button" onClick={load}>Could not load history. Retry</button>}
            {!loading && !listError && !snapshots.length && <p>No snapshots yet</p>}
            {snapshots.map(snapshot => (
              <button
                key={snapshot.id}
                type="button"
                className="version-history-row"
                aria-current={snapshot.id === preview?.id ? 'true' : undefined}
                onClick={() => {
                  setView('snapshot')
                  setFeedback('')
                  if (snapshot.id !== preview?.id || preview.error) selectSnapshot(snapshot.id)
                }}
              >
                <strong>{snapshotName(snapshot)}</strong>
                <span>{dateFormat.format(new Date(snapshot.saved_at))}</span>
                {snapshot.saved_by && <span>{snapshot.saved_by}</span>}
              </button>
            ))}
          </div>
          {isEditor && (
            <form className="version-history-save" onSubmit={saveNow}>
              <label htmlFor="version-history-label">Snapshot label (optional)</label>
              <input id="version-history-label" value={label} onChange={event => setLabel(event.target.value)} />
              <button type="submit" className="version-history-button" disabled={saving}>{saving ? 'Saving…' : 'Save snapshot'}</button>
            </form>
          )}
        </section>
        <section className="version-history-preview" aria-label="Code preview">
          <header className="version-history-preview-header">
            <div>
              <h3>{selected ? snapshotName(selected) : 'Code preview'}</h3>
              {selected && <p>{dateFormat.format(new Date(selected.saved_at))}</p>}
            </div>
            {isEditor && ready && <button ref={restoreButton} type="button" className="version-history-button version-history-primary" onClick={() => {
              dialog.current.showModal()
              cancel.current.focus()
            }}>Restore…</button>}
          </header>
          <div className="version-history-tabs" role="group" aria-label="Code view">
            <button type="button" aria-pressed={view === 'snapshot'} onClick={() => setView('snapshot')}>Snapshot</button>
            <button type="button" aria-pressed={view === 'current'} onClick={() => setView('current')}>Current code</button>
          </div>
          <div className="version-history-code">
            {code !== null ? (
              code === '' ? <p>This {view === 'current' ? 'editor' : 'snapshot'} is empty</p> : (
                <>
                  <div className="version-history-gutter" aria-hidden="true">{Array.from({ length: lineCount }, (_, index) => index + 1).join('\n')}</div>
                  <pre aria-label={view === 'current' ? 'Current source code' : 'Snapshot source code'}><code>{code}</code></pre>
                </>
              )
            ) : preview?.loading ? <p role="status">Loading snapshot…</p>
              : preview?.error ? <button type="button" className="version-history-button" onClick={() => selectSnapshot(preview.id)}>Could not load snapshot. Retry</button>
                : <p>Select a snapshot to preview its code</p>}
          </div>
          <footer className="version-history-footer">
            <span>{code === null ? 'Read-only preview' : `${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`}</span>
            <span role="status">{feedback}</span>
          </footer>
        </section>
      </div>
      <dialog ref={dialog} className="version-history-dialog" aria-labelledby="version-restore-title" onClose={() => restoreButton.current?.focus()}>
        <h3 id="version-restore-title">Restore this snapshot?</h3>
        <p>This replaces the current code for everyone in the room.</p>
        <div>
          <button ref={cancel} type="button" className="version-history-button" onClick={() => dialog.current.close()}>Cancel</button>
          <button type="button" className="version-history-button version-history-primary" disabled={!isEditor || !ready} onClick={restoreSnapshot}>Restore snapshot</button>
        </div>
      </dialog>
    </section>
  )
}
