import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Editor, { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import axios from 'axios'
import { io } from 'socket.io-client'
import * as Y from 'yjs'
import { MonacoBinding } from 'y-monaco'
import { useAuth } from '../context/AuthContext'
import VersionHistory from '../components/VersionHistory'
import { getLangIcon } from '../utils/icons'
import { LANGUAGES, LANGUAGE_CONFIG, DEFAULT_CODE, getMonacoLang, getLangDisplay, getLanguagesByCategory, CATEGORIES } from '../utils/languages'
import { completeKemHandshake, encryptBox, decryptBox, encryptJsonBox, decryptJsonBox, toBytes } from '../utils/pqCrypto'
import usePageMeta from '../hooks/usePageMeta'

loader.config({ monaco })

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000'

const CURSOR_COLORS = [
  '#6366f1', '#10b981', '#f59e0b', '#ef4444',
  '#06b6d4', '#ec4899', '#8b5cf6', '#f97316',
]
const WEB_RUNNER_LANGS = new Set([
  'cpp', 'c', 'javascript', 'typescript', 'coffeescript',
  'python', 'java', 'csharp', 'go', 'rust', 'ruby', 'php',
  'bash', 'perl', 'lua', 'tcl', 'r', 'haskell', 'groovy',
  'clojure', 'elixir', 'erlang', 'ocaml', 'racket', 'scheme',
  'lisp', 'nasm', 'objectivec', 'd', 'nim', 'ada', 'fortran',
  'pascal', 'cobol', 'prolog', 'sql', 'brainfuck',
])
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('cc_token')}` })

// ─── Cursor CSS helpers ────────────────────────────────────────────────────────
const injectedStyles = new Set()

function injectCursorStyle(socketId, color, username) {
  const safe = socketId.replace(/[^a-zA-Z0-9]/g, '_')
  const styleId = `cc-cursor-${safe}`
  document.getElementById(styleId)?.remove()
  injectedStyles.delete(socketId)
  injectedStyles.add(socketId)
  const style = document.createElement('style')
  style.id = styleId
  style.textContent = `
    .cc-cursor-${safe} {
      border-left: 2px solid ${color} !important;
      position: relative !important;
    }
    .cc-cursor-${safe}::before {
      content: "${CSS.escape(username)}";
      position: absolute; top: -17px; left: -2px;
      background: ${color}; color: #fff;
      font-size: 10px; font-family: 'Space Grotesk', system-ui, sans-serif;
      font-weight: 600; padding: 1px 6px 2px;
      border-radius: 3px 3px 3px 0px;
      white-space: nowrap; line-height: 1.5;
      pointer-events: none; z-index: 9999;
      letter-spacing: 0.02em;
      box-shadow: 0 1px 4px rgba(0,0,0,0.4);
    }
    .cc-selection-${safe} { background: ${color}30 !important; }
  `
  document.head.appendChild(style)
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function Room({ theme }) {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [roomName, setRoomName] = useState('')
  const [role, setRole] = useState('viewer')
  const isEditor = role === 'editor'
  const canUseWebRunner = user?.email?.toLowerCase() === 'coder.toji@gmail.com'

  const isEditorRef = useRef(isEditor)
  isEditorRef.current = isEditor
  const languageRef = useRef('javascript')

  usePageMeta({
    title: `${roomName || 'Code Room'} — ${isEditor ? 'Editor' : 'Viewer'}`,
    description: 'Collaborative code room with real-time multi-cursor editing and live compilation.',
    noindex: true
  });

  // ── UI state ──────────────────────────────────────────────────────────────
  const [language, setLanguage] = useState('javascript')
  const [users, setUsers] = useState([])
  const [messages, setMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [typingUsers, setTypingUsers] = useState([])
  const [output, setOutput] = useState(null)
  const [runningRunner, setRunningRunner] = useState(null)
  const [stdin, setStdin] = useState('')
  const [interactiveRunning, setInteractiveRunning] = useState(false)
  const [interactivePhase, setInteractivePhase] = useState('')
  const [runtimeInput, setRuntimeInput] = useState('')
  const [chatOpen, setChatOpen] = useState(() => window.matchMedia('(min-width: 768px)').matches)
  const [copied, setCopied] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [pqReady, setPqReady] = useState(false)
  const [socketError, setSocketError] = useState(null)
  const [langDropdownOpen, setLangDropdownOpen] = useState(false)

  // ── Refs ──────────────────────────────────────────────────────────────────
  const socketRef = useRef(null)
  const pqKeyRef = useRef(null)
  const editorRef = useRef(null)
  const monacoRef = useRef(null)
  const ydocRef = useRef(null)
  const yjsBindingRef = useRef(null)
  const cursorsRef = useRef({})
  const colorMapRef = useRef({})
  const colorCounterRef = useRef(0)
  const typingTimeout = useRef(null)
  const chatEndRef = useRef(null)
  const interactiveRef = useRef({ output: '', error: '', compilerMessage: '' })
  const runtimeInputRef = useRef(null)

  // ── Helpers ───────────────────────────────────────────────────────────────
  /**
   * Get current editor code from Yjs doc (source of truth).
   * No window global — passed as prop to VersionHistory instead.
   */
  const getCode = useCallback(
    () => ydocRef.current?.getText('monaco').toString() ?? editorRef.current?.getValue() ?? '',
    []
  )

  /** Replace Y.Doc content — triggers CRDT sync to all peers. */
  const setYjsCode = useCallback((code) => {
    const ydoc = ydocRef.current
    if (!ydoc || typeof code !== 'string') return
    const ytext = ydoc.getText('monaco')
    ydoc.transact(() => {
      ytext.delete(0, ytext.length)
      ytext.insert(0, code)
    })
  }, [])

  const getColorForSocket = useCallback((socketId) => {
    if (colorMapRef.current[socketId] === undefined) {
      colorMapRef.current[socketId] = colorCounterRef.current % CURSOR_COLORS.length
      colorCounterRef.current++
    }
    return CURSOR_COLORS[colorMapRef.current[socketId]]
  }, [])

  const removeCursor = useCallback((socketId) => {
    const entry = cursorsRef.current[socketId]
    if (!entry || !editorRef.current) return
    try { editorRef.current.deltaDecorations(entry.decorIds, []) } catch (_) { }
    delete cursorsRef.current[socketId]
    const safe = socketId.replace(/[^a-zA-Z0-9]/g, '_')
    document.getElementById(`cc-cursor-${safe}`)?.remove()
    injectedStyles.delete(socketId)
  }, [])

  const updateCursor = useCallback((socketId, username, position, selection) => {
    if (!editorRef.current || !monacoRef.current) return
    const editor = editorRef.current
    const monaco = monacoRef.current
    const color = getColorForSocket(socketId)
    const safe = socketId.replace(/[^a-zA-Z0-9]/g, '_')
    injectCursorStyle(socketId, color, username)
    const existing = cursorsRef.current[socketId]?.decorIds || []
    const decorations = [
      {
        range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column),
        options: {
          className: `cc-cursor-${safe}`,
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          zIndex: 10,
        },
      },
    ]
    if (
      selection &&
      !(selection.startLineNumber === selection.endLineNumber &&
        selection.startColumn === selection.endColumn)
    ) {
      decorations.push({
        range: new monaco.Range(
          selection.startLineNumber, selection.startColumn,
          selection.endLineNumber, selection.endColumn
        ),
        options: {
          className: `cc-selection-${safe}`,
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      })
    }
    cursorsRef.current[socketId] = {
      decorIds: editor.deltaDecorations(existing, decorations), color,
    }
  }, [getColorForSocket])

  // ── Socket + Yjs setup ────────────────────────────────────────────────────
  useEffect(() => {
    const token = localStorage.getItem('cc_token')

    // Pass JWT in socket handshake auth — verified server-side, never trust client userId
    const socket = io(SOCKET_URL, {
      transports: ['websocket'],
      auth: { token },          // ← server middleware reads this
    })
    socketRef.current = socket

    socket.on('connect_error', (err) => {
      // AUTH_MISSING / AUTH_INVALID → redirect to login
      if (err.message?.startsWith('AUTH_')) {
        setSocketError('Session expired. Redirecting to login…')
        setTimeout(() => navigate('/login'), 2000)
      } else {
        setSocketError(`Connection error: ${err.message}`)
      }
    })

    // ── Yjs document ──────────────────────────────────────────────────────
    const ydoc = new Y.Doc()
    ydocRef.current = ydoc
    const ytext = ydoc.getText('monaco')

    const pending = new Set()
    const retryTimers = new Set()
    let joined = false
    let joinSent = false
    let kemTimer = null
    let active = true
    const emitJoin = () => {
      if (!active || joinSent || !socket.connected) return
      joinSent = true
      socket.emit('join-room', { roomId })
    }
    function sendEdit(edit) {
      if (!active || !joined || !pending.has(edit) || edit.sending) return
      edit.sending = true
      const payload = pqKeyRef.current
        ? {
            roomId,
            pq: true,
            box: encryptBox(edit.update, pqKeyRef.current, `codecollab-ws:${roomId}:yjs-update`),
          }
        : { roomId, update: edit.update }
      socket.timeout(15000).emit('yjs-update', payload, (error, status) => {
        if (!active || !isEditorRef.current || !pending.has(edit)) return
        edit.sending = false
        if (!error && status === 'saved') {
          pending.delete(edit)
          if (!pending.size) setSaveStatus('Saved')
          return
        }
        setSaveStatus('Changes unsaved')
        if (status === 'rejected') return
        const timer = setTimeout(() => {
          retryTimers.delete(timer)
          sendEdit(edit)
        }, 5000)
        retryTimers.add(timer)
      })
    }
    ydoc.on('update', (update, origin) => {
      if (origin === 'remote' || !isEditorRef.current) return
      const edit = { update, sending: false }
      pending.add(edit)
      setSaveStatus(joined ? 'Saving…' : 'Changes unsaved')
      sendEdit(edit)
    })
    socket.on('session-ended', () => {
      isEditorRef.current = false
      setRole('viewer')
      setSaveStatus(pending.size ? 'Session ended. Copy your unsaved edits before leaving.' : 'Session ended. Sign in again.')
    })
    socket.on('disconnect', () => {
      joined = false
      joinSent = false
      pqKeyRef.current = null
      setPqReady(false)
      if (kemTimer) {
        clearTimeout(kemTimer)
        kemTimer = null
      }
      if (active && isEditorRef.current && pending.size) setSaveStatus('Changes unsaved')
    })

    // ── Socket events ─────────────────────────────────────────────────────
    socket.on('pq-kem-init', ({ publicKey, signature, dsaPublicKey }) => {
      if (kemTimer) {
        clearTimeout(kemTimer)
        kemTimer = null
      }
      try {
        const { cipherText, sessionKey } = completeKemHandshake({
          publicKey,
          signature,
          dsaPublicKey,
          socketId: socket.id,
        })
        pqKeyRef.current = sessionKey
        socket.emit('pq-kem-exchange', { cipherText }, (status) => {
          if (status === 'ready') setPqReady(true)
          emitJoin()
        })
      } catch (err) {
        console.error('[PQ KEM] Handshake failed:', err)
        emitJoin()
      }
    })

    socket.on('pq-ready', ({ active: isReady } = {}) => {
      if (isReady && pqKeyRef.current) setPqReady(true)
    })

    socket.on('connect', () => {
      setSocketError(null)
      joinSent = false
      if (kemTimer) clearTimeout(kemTimer)
      kemTimer = setTimeout(emitJoin, 400)
    })

    socket.on('yjs-init', (state) => {
      joined = true
      if (isEditorRef.current) for (const edit of pending) sendEdit(edit)
      let bytes
      if (state && state.pq === true && state.box && pqKeyRef.current) {
        try {
          bytes = decryptBox(state.box, pqKeyRef.current, `codecollab-ws:${roomId}:yjs-init`)
        } catch (err) {
          console.error('[PQ] Failed to decrypt yjs-init:', err)
          bytes = new Uint8Array()
        }
      } else {
        bytes = toBytes(state)
      }
      if (bytes.length > 0) Y.applyUpdate(ydoc, bytes, 'remote')

      // A cleared document still has edit history. Only seed a brand-new document.
      if (isEditorRef.current && Y.decodeStateVector(Y.encodeStateVector(ydoc)).size === 0) {
        ydoc.transact(() => ytext.insert(0, DEFAULT_CODE[languageRef.current] || ''), 'remote-init-skip')
      }

      if (editorRef.current) {
        yjsBindingRef.current?.destroy()
        yjsBindingRef.current = new MonacoBinding(
          ytext, editorRef.current.getModel(), new Set([editorRef.current])
        )
      }
    })

    socket.on('yjs-update', (payload) => {
      let bytes
      if (payload?.pq === true && payload?.box && pqKeyRef.current) {
        try {
          bytes = decryptBox(payload.box, pqKeyRef.current, `codecollab-ws:${roomId}:yjs-update`)
        } catch (err) {
          console.error('[PQ] Failed to decrypt yjs-update:', err)
          return
        }
      } else {
        bytes = toBytes(payload?.update)
      }
      if (bytes.length > 0) Y.applyUpdate(ydoc, bytes, 'remote')
    })

    socket.on('room-state', ({ name, language: serverLang, users: serverUsers, role: serverRole }) => {
      setRoomName(name || 'Room')
      if (serverLang) {
        setLanguage(serverLang)
        languageRef.current = serverLang
      }
      if (serverRole) {
        setRole(serverRole)
        isEditorRef.current = serverRole === 'editor'
      }
      setUsers(serverUsers || [])
    })

    socket.on('join-error', ({ message }) => {
      setSocketError(message || 'Access denied to room.')
    })

    socket.on('language-update', ({ language: newLang }) => {
      setLanguage(newLang)
      languageRef.current = newLang
    })
    socket.on('users-update', (updatedUsers) => setUsers(updatedUsers))

    socket.on('user-joined', ({ username: joinedName }) => {
      setMessages(prev => [...prev, { type: 'system', text: `${joinedName} joined`, id: Date.now() }])
    })

    socket.on('user-left', ({ username: leftName, socketId: leftId }) => {
      setMessages(prev => [...prev, { type: 'system', text: `${leftName} left`, id: Date.now() }])
      setTypingUsers(prev => prev.filter(u => u !== leftName))
      if (leftId) removeCursor(leftId)
    })

    socket.on('cursor-remove', ({ socketId: leftId }) => removeCursor(leftId))

    socket.on('chat-message', (payload) => {
      let msgData = payload
      if (payload?.pq === true && payload?.box && pqKeyRef.current) {
        try {
          msgData = decryptJsonBox(payload.box, pqKeyRef.current, `codecollab-ws:${roomId}:chat-message`)
        } catch (err) {
          console.error('[PQ] Failed to decrypt chat-message:', err)
          return
        }
      }
      const { username: sender, message, timestamp, socketId } = msgData || {}
      if (!message) return
      setMessages(prev => [...prev, {
        type: 'chat', username: sender, message, timestamp,
        id: Date.now() + Math.random(),
        isMe: socketId === socket.id,
      }])
    })

    socket.on('typing-update', ({ username: typingName, isTyping, socketId }) => {
      if (socketId === socket.id) return
      setTypingUsers(prev =>
        isTyping ? [...new Set([...prev, typingName])] : prev.filter(u => u !== typingName)
      )
    })

    socket.on('execution-result', (result) => {
      setOutput(result)
      setRunningRunner(null)
      setInteractiveRunning(false)
      setInteractivePhase('')
    })

    socket.on('interactive-run-event', (msg) => {
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'status') {
        setInteractivePhase(msg.phase || '')
        if (msg.phase === 'running') {
          setTimeout(() => runtimeInputRef.current?.focus(), 20)
        }
        return
      }
      if (msg.type === 'compiled') {
        if (msg.compilerMessage) {
          interactiveRef.current.compilerMessage += (interactiveRef.current.compilerMessage ? '\n' : '') + msg.compilerMessage
        }
        if (msg.error) {
          interactiveRef.current.error += (interactiveRef.current.error ? '\n' : '') + msg.error
        }
        setOutput({ ...interactiveRef.current, exitCode: msg.exitCode ?? null, runner: 'web' })
        return
      }
      if (msg.type === 'stdout') {
        interactiveRef.current.output += msg.data || ''
        setOutput({ ...interactiveRef.current, exitCode: null, runner: 'web' })
        return
      }
      if (msg.type === 'stderr') {
        interactiveRef.current.error += msg.data || ''
        setOutput({ ...interactiveRef.current, exitCode: null, runner: 'web' })
        return
      }
      if (msg.type === 'error') {
        interactiveRef.current.error += (interactiveRef.current.error ? '\n' : '') + (msg.error || 'Execution error')
        setOutput({ ...interactiveRef.current, exitCode: 1, runner: 'web' })
        return
      }
      if (msg.type === 'exit') {
        setInteractiveRunning(false)
        setInteractivePhase('')
        setRunningRunner(null)
        const finalResult = {
          ...interactiveRef.current,
          exitCode: msg.exitCode ?? null,
          signal: msg.signal || null,
          runner: 'web',
        }
        setOutput(finalResult)
        socketRef.current?.emit('execution-result', { roomId, result: finalResult })
      }
    })

    socket.on('cursor-update', ({ socketId, username: cursorUser, position, selection }) => {
      if (socketId === socket.id) return
      updateCursor(socketId, cursorUser, position, selection)
    })

    const handleLeave = () => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('leave-room', { roomId })
      }
    }
    window.addEventListener('beforeunload', handleLeave)

    return () => {
      active = false
      if (kemTimer) clearTimeout(kemTimer)
      for (const timer of retryTimers) clearTimeout(timer)
      window.removeEventListener('beforeunload', handleLeave)
      handleLeave()
      yjsBindingRef.current?.destroy()
      yjsBindingRef.current = null
      ydoc.destroy()
      ydocRef.current = null
      socket.disconnect()
      injectedStyles.clear()
    }
  }, [roomId, user, updateCursor, removeCursor]) // eslint-disable-line

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.lang-select-container')) {
        setLangDropdownOpen(false)
      }
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  // ── Editor mount — bind Yjs ───────────────────────────────────────────────
  const handleEditorMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco

    const ydoc = ydocRef.current
    if (ydoc) {
      const ytext = ydoc.getText('monaco')
      yjsBindingRef.current?.destroy()
      yjsBindingRef.current = new MonacoBinding(ytext, editor.getModel(), new Set([editor]))
    }

    editor.onDidChangeCursorSelection((e) => {
      const pos = editor.getPosition()
      const sel = e.selection
      socketRef.current?.emit('cursor-move', {
        roomId,
        // username omitted — server reads from verified socket
        position: { lineNumber: pos.lineNumber, column: pos.column },
        selection: {
          startLineNumber: sel.startLineNumber, startColumn: sel.startColumn,
          endLineNumber: sel.endLineNumber, endColumn: sel.endColumn,
        },
      })
    })
  }, [roomId])

  // ── Language change ───────────────────────────────────────────────────────
  const handleLanguageChange = (newLang) => {
    if (!isEditor || newLang === language) return

    const currentCode = getCode().trim()
    const isDefaultCode = Object.values(DEFAULT_CODE).some(def => def.trim() === currentCode)

    if (currentCode && !isDefaultCode) {
      if (!window.confirm(`Are you sure you want to change the language to ${newLang}? This will replace your current code with the default template.`)) {
        return
      }
    }

    setLanguage(newLang)
    languageRef.current = newLang
    setYjsCode(DEFAULT_CODE[newLang] || '')
    socketRef.current?.emit('language-change', { roomId, language: newLang })
  }

  // ── Chat ──────────────────────────────────────────────────────────────────
  const handleSendMessage = (e) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    const text = chatInput.trim()
    if (pqKeyRef.current) {
      socketRef.current?.emit('chat-message', {
        roomId,
        pq: true,
        box: encryptJsonBox({ message: text }, pqKeyRef.current, `codecollab-ws:${roomId}:chat-message`),
      })
    } else {
      socketRef.current?.emit('chat-message', { roomId, message: text })
    }
    setChatInput('')
    socketRef.current?.emit('typing', { roomId, isTyping: false })
  }

  const handleChatTyping = (e) => {
    setChatInput(e.target.value)
    socketRef.current?.emit('typing', { roomId, isTyping: true })
    clearTimeout(typingTimeout.current)
    typingTimeout.current = setTimeout(() => {
      socketRef.current?.emit('typing', { roomId, isTyping: false })
    }, 2000)
  }

  // ── Run code ──────────────────────────────────────────────────────────────
  const runCode = async (runner = 'jdoodle') => {
    if (!isEditor || runningRunner) return
    if (runner === 'web' && (!canUseWebRunner || !WEB_RUNNER_LANGS.has(language))) return
    const code = getCode()

    if (runner === 'web' && socketRef.current?.connected) {
      interactiveRef.current = { output: '', error: '', compilerMessage: '' }
      setRunningRunner('web')
      setInteractiveRunning(true)
      setInteractivePhase('compiling')
      setRuntimeInput('')
      setOutput({ output: '', error: '', compilerMessage: '', exitCode: null, runner: 'web' })
      socketRef.current.emit('interactive-run-start', { roomId, language, code, stdin })
      return
    }

    setRunningRunner(runner)
    setOutput(null)
    try {
      const res = await axios.post(`${API}/execute/run`, { code, language, stdin, roomId, runner }, { headers: authHeader() })
      const result = { ...res.data, runner: res.data.runner || runner }
      setOutput(result)
      socketRef.current?.emit('execution-result', { roomId, result })
    } catch (err) {
      const result = {
        output: '',
        error: err.response?.data?.error || err.message || 'Execution failed',
        compilerMessage: '',
        exitCode: 1,
        runner,
      }
      setOutput(result)
      socketRef.current?.emit('execution-result', { roomId, result })
    } finally {
      setRunningRunner(null)
    }
  }

  const handleSendRuntimeInput = (e) => {
    e.preventDefault()
    if (!interactiveRunning) return
    const line = `${runtimeInput}\n`
    socketRef.current?.emit('interactive-run-stdin', { data: line })
    interactiveRef.current.output += line
    setOutput({ ...interactiveRef.current, exitCode: null, runner: 'web' })
    setRuntimeInput('')
  }

  const handleSendEof = () => {
    if (!interactiveRunning) return
    socketRef.current?.emit('interactive-run-eof')
  }

  const handleStopRun = () => {
    if (!interactiveRunning) return
    socketRef.current?.emit('interactive-run-kill')
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const printSource = useRef(null)
  useEffect(() => {
    const prepare = () => { if (printSource.current) printSource.current.textContent = getCode() }
    window.addEventListener('beforeprint', prepare)
    return () => window.removeEventListener('beforeprint', prepare)
  }, [getCode])

  if (socketError) {
    return (
      <div className="h-screen bg-dark-900 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 text-sm mb-2">{socketError}</p>
        </div>
      </div>
    )
  }

  if (!roomName) return <p role="status" className="p-6">Loading workspace…</p>

  return (
    <div className="editor-room h-screen bg-dark-900 flex flex-col overflow-hidden">
      <pre className="print-source" ref={printSource} />
      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 glass-nav flex-shrink-0 relative z-50">
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              if (socketRef.current?.connected) {
                socketRef.current.emit('leave-room', { roomId })
              }
              navigate('/dashboard')
            }}
            aria-label="Back to dashboard"
            className="text-slate-500 hover:text-slate-200 text-sm transition-colors"
          >
            ← Back
          </button>
          <div className="h-4 w-px bg-dark-600" />
          <div>
            <h1 className="font-semibold text-slate-100 text-sm">{roomName}</h1>
            <span className={`text-xs ${isEditor ? 'text-accent-green' : 'text-accent-yellow'}`}>
              {isEditor ? 'Editor' : '👁 Viewer'}
            </span>
            {pqReady && (
              <span
                title="Quantum-Resistant Tunnel Active: ML-KEM-768 + X25519 (FIPS 203), ML-DSA-65 (FIPS 204), AES-256-GCM"
                className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono text-emerald-300"
              >
                PQ-E2E
              </span>
            )}
            {(isEditor || saveStatus.startsWith('Session ended')) && <span role="status" className="ml-2 text-xs text-slate-400">{saveStatus}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Avatar row */}
          <div className="flex -space-x-2 mr-1">
            {users.slice(0, 6).map((u, i) => {
              const color = getColorForSocket(u.socketId || `idx-${i}`)
              return (
                <div
                  key={u.socketId || i}
                  className="w-7 h-7 rounded-full border-2 border-dark-800 flex items-center justify-center text-xs font-bold text-white cursor-default select-none"
                  style={{ backgroundColor: color }}
                  title={`${u.username} (${u.role})`}
                >
                  {u.role === 'viewer' ? '👁' : u.username?.[0]?.toUpperCase()}
                </div>
              )
            })}
            {users.length > 6 && (
              <div className="w-7 h-7 rounded-full border-2 border-dark-800 bg-dark-600 flex items-center justify-center text-xs text-slate-400">
                +{users.length - 6}
              </div>
            )}
          </div>

          {/* Language selector */}
          <div className="relative lang-select-container z-50">
            <div
              className={`bg-white/[0.04] border border-white/10 text-slate-100 text-xs px-2 py-1.5 rounded-md font-mono backdrop-blur-md flex items-center justify-between cursor-pointer hover:border-yellow-400/50 transition-all select-none min-w-[120px] ${!isEditor ? 'opacity-50 cursor-not-allowed' : ''}`}
              onClick={(e) => {
                if (isEditor) {
                  e.stopPropagation()
                  setLangDropdownOpen(!langDropdownOpen)
                }
              }}
            >
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-4 h-4">{getLangIcon(language)}</span>
                <span>{getLangDisplay(language)}</span>
              </div>
              <svg className={`w-3.5 h-3.5 ml-2 text-slate-400 transition-transform duration-200 ${langDropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>

            {langDropdownOpen && isEditor && (
              <div className="absolute top-full left-0 mt-1.5 bg-[#1A1625] border border-white/10 rounded-lg shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95 min-w-[200px] max-h-[400px] overflow-y-auto">
                {(() => {
                  const grouped = getLanguagesByCategory()
                  return CATEGORIES.map(cat => {
                    const langs = grouped[cat]
                    if (!langs || langs.length === 0) return null
                    return (
                      <div key={cat}>
                        <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider sticky top-0 bg-[#1A1625] border-b border-white/5">{cat}</div>
                        {langs.map(l => (
                          <div
                            key={l}
                            className={`flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors text-xs ${language === l ? 'bg-purple-500/20 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}
                            onClick={() => {
                              handleLanguageChange(l)
                              setLangDropdownOpen(false)
                            }}
                          >
                            <span className="flex items-center justify-center w-4 h-4">{getLangIcon(l)}</span>
                            <span>{getLangDisplay(l)}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })
                })()}
              </div>
            )}
          </div>


          {/* Run buttons */}
          {isEditor && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => runCode(canUseWebRunner && WEB_RUNNER_LANGS.has(language) ? 'web' : 'jdoodle')}
                disabled={Boolean(runningRunner)}
                title={canUseWebRunner && WEB_RUNNER_LANGS.has(language) ? `Run ${getLangDisplay(language)} using self-hosted Web Runner` : 'Run code using JDoodle'}
                className="flex items-center gap-1.5 bg-accent-green hover:bg-emerald-300 disabled:opacity-60 text-white text-xs font-medium px-3 py-1.5 rounded-md transition-all"
              >
                {runningRunner && (runningRunner === 'jdoodle' || !(canUseWebRunner && WEB_RUNNER_LANGS.has(language)))
                  ? <><span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Running…</>
                  : runningRunner === 'web'
                    ? <><span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Running…</>
                    : <>▶ Run</>}
              </button>
              {canUseWebRunner && (
                <button
                  onClick={() => runCode('web')}
                  disabled={Boolean(runningRunner) || !WEB_RUNNER_LANGS.has(language)}
                  title={!WEB_RUNNER_LANGS.has(language) ? `Run on Web does not support ${getLangDisplay(language)} — use ▶ Run (JDoodle)` : `Compile and run ${getLangDisplay(language)} on self-hosted web runner`}
                  className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium px-3 py-1.5 rounded-md transition-all"
                >
                  {runningRunner === 'web'
                    ? <><span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Running on Web…</>
                    : <>Run on Web</>}
                </button>
              )}
            </div>
          )}

          {/* Copy */}
          <button
            aria-live="polite"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(getCode())
                setCopied('✓ Copied')
              } catch {
                setCopied('Copy failed')
              }
              setTimeout(() => setCopied(''), 1500)
            }}
            className="text-slate-500 hover:text-slate-200 text-xs transition-colors px-2 py-1.5"
          >
            {copied || 'Copy'}
          </button>

          {/* Version History toggle */}
          <button
            onClick={() => setShowHistory(h => !h)}
            className={`text-xs px-2 py-1.5 rounded-md transition-all
                        ${showHistory ? 'bg-yellow-400 text-black' : 'bg-dark-700 text-slate-400 hover:text-slate-200'}`}
          >
            🕐 History
          </button>

          {/* Chat toggle */}
          <button
            onClick={() => setChatOpen(c => !c)}
            className={`text-xs px-2 py-1.5 rounded-md transition-all
                        ${chatOpen ? 'bg-yellow-400 text-black' : 'bg-dark-700 text-slate-400 hover:text-slate-200'}`}
          >
            💬 Chat
          </button>
        </div>
      </div>

      {/* ── Main area ────────────────────────────────────────────────────── */}
      <div data-main-content tabIndex={-1} role="main" className="flex-1 flex overflow-hidden">

        {/* Editor + output */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-hidden">
            <Editor
              height="100%"
              language={getMonacoLang(language)}
              onMount={handleEditorMount}
              theme={theme === 'light' ? 'vs' : 'vs-dark'}
              options={{
                fontSize: 14,
                fontFamily: 'JetBrains Mono, Fira Code, monospace',
                fontLigatures: true,
                minimap: { enabled: true },
                scrollBeyondLastLine: false,
                readOnly: !isEditor,
                automaticLayout: true,
                padding: { top: 16 },
                lineNumbers: 'on',
                renderWhitespace: 'selection',
                cursorBlinking: 'smooth',
                smoothScrolling: true,
                wordWrap: 'on',
              }}
            />
          </div>

          {/* Stdin input (shown for JDoodle runs; Web Runner uses live runtime input in Output) */}
          {isEditor && !(canUseWebRunner && WEB_RUNNER_LANGS.has(language)) && (
            <div className="border-t border-dark-600 bg-dark-800 flex-shrink-0">
              <div className="flex items-center justify-between px-4 py-1.5 border-b border-dark-700">
                <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Input (stdin)</span>
                {!stdin && (
                  <span className="text-[11px] text-yellow-500/80">
                    Required for programs with cin / scanf / input()
                  </span>
                )}
              </div>
              <textarea
                value={stdin}
                onChange={e => setStdin(e.target.value)}
                placeholder="Enter input here before clicking Run (e.g. 1011)..."
                className="w-full bg-transparent px-4 py-2 font-mono text-xs text-slate-200 resize-none focus:outline-none placeholder-slate-600"
                rows={3}
              />
            </div>
          )}

          {/* Output panel */}
          {output && (
            <div className="border-t border-dark-600 bg-dark-800 flex-shrink-0 flex flex-col" style={{ maxHeight: '240px' }}>
              <div className="flex items-center justify-between px-4 py-2 border-b border-dark-700 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Output</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                      output.runner === 'web'
                        ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    }`}
                  >
                    {output.runner === 'web' ? 'Runner: Web' : 'Runner: JDoodle'}
                  </span>
                  {interactiveRunning && (
                    <span className="text-[11px] text-sky-300 animate-pulse">
                      {interactivePhase === 'compiling' ? 'Compiling…' : 'Running — type input below'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {interactiveRunning ? (
                    <button
                      onClick={handleStopRun}
                      className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300 hover:bg-red-500/30 transition-colors"
                    >
                      Stop
                    </button>
                  ) : (
                    <span className={`text-xs ${output.exitCode === 0 ? 'text-accent-green' : 'text-accent-red'}`}>
                      {output.exitCode == null ? 'Exit code unavailable' : `Exit: ${output.exitCode}`}
                    </span>
                  )}
                  <button
                    onClick={() => {
                      if (interactiveRunning) handleStopRun()
                      setOutput(null)
                    }}
                    aria-label="Close output panel"
                    className="text-slate-500 hover:text-slate-200 text-sm"
                  >
                    ×
                  </button>
                </div>
              </div>
              <pre className="px-4 py-3 font-mono text-xs text-slate-200 whitespace-pre-wrap overflow-auto flex-1">
                {output.compilerMessage && <span className="text-yellow-400">{output.compilerMessage}{'\n'}</span>}
                {output.output && <span>{output.output}</span>}
                {output.error && <span className="text-red-400">{output.error}</span>}
                {!output.compilerMessage && !output.output && !output.error && !interactiveRunning && <span className="text-slate-500">(no output)</span>}
              </pre>
              {interactiveRunning && interactivePhase !== 'compiling' && (
                <form onSubmit={handleSendRuntimeInput} className="flex items-center gap-2 px-4 py-2 border-t border-dark-700 bg-dark-900/60 flex-shrink-0">
                  <span className="font-mono text-xs text-sky-400">&gt;</span>
                  <input
                    ref={runtimeInputRef}
                    type="text"
                    value={runtimeInput}
                    onChange={e => setRuntimeInput(e.target.value)}
                    placeholder="Type runtime input and press Enter..."
                    className="flex-1 bg-transparent font-mono text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="text-[11px] px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium transition-colors"
                  >
                    Send
                  </button>
                  <button
                    type="button"
                    onClick={handleSendEof}
                    title="Send EOF (Ctrl+D)"
                    className="text-[11px] px-2 py-1 rounded bg-dark-700 hover:bg-dark-600 text-slate-300 transition-colors"
                  >
                    EOF
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* ── Version History panel ────────────────────────────────────── */}
        {showHistory && (
          <VersionHistory
            roomId={roomId}
            isEditor={isEditor}
            getCode={getCode}           /* prop instead of window global */
            onRestore={(code) => {
              setYjsCode(code)
              setShowHistory(false)
            }}
            onClose={() => setShowHistory(false)}
          />
        )}

        {/* ── Chat panel ───────────────────────────────────────────────── */}
        {chatOpen && (
          <div className="w-72 flex flex-col border-l border-dark-600 bg-dark-800 flex-shrink-0">
            <div className="px-4 py-3 border-b border-dark-700 flex-shrink-0">
              <h3 className="font-medium text-sm text-slate-200">Chat</h3>
              <p className="text-xs text-slate-500">{users.length} user{users.length !== 1 ? 's' : ''} in room</p>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
              {messages.map(msg => (
                <div key={msg.id}>
                  {msg.type === 'system'
                    ? <div className="text-center text-xs text-slate-600 py-1">{msg.text}</div>
                    : (
                      <div className={`flex flex-col ${msg.isMe ? 'items-end' : 'items-start'}`}>
                        {!msg.isMe && <span className="text-xs text-slate-500 mb-0.5 px-1">{msg.username}</span>}
                        <div className={`max-w-full rounded-lg px-3 py-2 text-xs break-words ${msg.isMe ? 'bg-yellow-400 text-black' : 'bg-dark-700 text-slate-200'}`}>
                          {msg.message}
                        </div>
                      </div>
                    )
                  }
                </div>
              ))}
              {typingUsers.length > 0 && (
                <div className="text-xs text-slate-500 italic">
                  {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing…
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="flex gap-2 p-3 border-t border-dark-700 flex-shrink-0">
              <input
                type="text"
                value={chatInput}
                onChange={handleChatTyping}
                placeholder="Type a message…"
                aria-label="Type a message"
                className="flex-1 bg-dark-700 border border-dark-500 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent-primary"
                maxLength={500}
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Send message"
                className="bg-accent-primary hover:bg-yellow-300 disabled:opacity-40 text-white px-3 py-2 rounded-lg transition-all text-xs"
              >
                →
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
