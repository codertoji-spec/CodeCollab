import { useState, useEffect, useRef, useCallback } from 'react'
import { useBeforeUnload, useBlocker, useParams, useNavigate, Link } from 'react-router-dom'
import Editor, { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import axios from 'axios'
import { io } from 'socket.io-client'
import { FiAlertCircle, FiArrowLeft, FiCheck, FiClock, FiCode, FiCopy, FiMessageSquare, FiMoon, FiPlay, FiSun, FiX } from 'react-icons/fi'
import * as Y from 'yjs'
import { MonacoBinding } from 'y-monaco'
import useCompactLayout from '../hooks/useCompactLayout'
import useDeskTheme from '../hooks/useDeskTheme'
import { useAuth } from '../context/AuthContext'
import VersionHistory from '../components/VersionHistory'
import WorkspaceLoader from '../components/WorkspaceLoader'
import RoomTitle from '../components/RoomTitle'
import RoomChat from '../components/RoomChat'
import NotFound from './NotFound'
import DesktopSelect from './DesktopSelect'
import { Book } from './LanguageBook'
import { DEFAULT_CODE, getMonacoLang, getLangDisplay, getLanguagesByCategory, CATEGORIES } from '../utils/languages'
import { completeKemHandshake, encryptBox, decryptBox, encryptJsonBox, decryptJsonBox, toBytes } from '../utils/pqCrypto'
import usePageMeta from '../hooks/usePageMeta'
import { attachmentBytes, cacheRoomImage, imageType, readRoomImages, rememberRoomImage } from '../utils/roomImages'
import { defineEditorThemes } from '../utils/editorThemes'
import './DesktopDashboard.css'
import './Room.css'

loader.config({ monaco })
defineEditorThemes(monaco)

const LANGUAGE_OPTIONS = CATEGORIES.flatMap(group => (getLanguagesByCategory()[group] || [])
  .map(value => ({ value, label: getLangDisplay(value), language: value, group })))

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
const phaseLabels = { connecting: 'Connecting…', retrying: 'Retrying…', compiling: 'Compiling…', running: 'Running…' }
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

function RoomExitConfirmation() {
  const dialog = useRef(null)
  // Back from a direct link can leave the document entirely, outside the router.
  useBeforeUnload(useCallback(event => {
    event.preventDefault()
    event.returnValue = true
  }, []))

  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) =>
    currentLocation.pathname !== nextLocation.pathname &&
    (historyAction === 'POP' || nextLocation.pathname === '/dashboard')
  )

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [blocker.state])

  if (blocker.state !== 'blocked') return null
  return (
    <dialog ref={dialog} aria-labelledby="leave-room-title" onCancel={blocker.reset}
      className="room-dialog">
      <h2 id="leave-room-title">Leave this room?</h2>
      <p>You’ll disconnect from the live session.</p>
      <div>
        <button className="room-button" onClick={blocker.reset}>Stay</button>
        <button className="room-button room-primary" onClick={blocker.proceed}>Leave room</button>
      </div>
    </dialog>
  )
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function Room() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const compact = useCompactLayout()
  const [light, toggleTheme] = useDeskTheme()

  // Mobile keyboards can resize and pan the visible area without changing 100dvh.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.getElementById('root')
    const reset = () => {
      root.style.removeProperty('--room-top')
      root.style.removeProperty('--room-height')
    }
    const fit = () => {
      // Keep native pinch zoom and panning available.
      if (viewport.scale !== 1) return reset()
      root.style.setProperty('--room-top', viewport.offsetTop + 'px')
      root.style.setProperty('--room-height', viewport.height + 'px')
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      reset()
    }
  }, [])

  const { user } = useAuth()

  const [roomName, setRoomName] = useState('')
  const [role, setRole] = useState('viewer')
  const isEditor = role === 'editor'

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
  const [outputHeight, setOutputHeight] = useState(220)
  const runner = WEB_RUNNER_LANGS.has(language) ? 'web' : 'jdoodle'
  const usesBatchInput = runner === 'jdoodle' || language === 'brainfuck'
  const transcript = output?.transcript
  const promptStart = interactivePhase === 'running' && transcript ? transcript.lastIndexOf('\n') + 1 : transcript?.length
  const consolePrompt = transcript?.slice(promptStart)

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
  const chatCodeDecoration = useRef(null)
  const interactiveRef = useRef(null)
  const runtimeInputRef = useRef(null)
  const consoleRef = useRef(null)

  useEffect(() => {
    if (interactivePhase === 'running') runtimeInputRef.current?.focus()
  }, [interactivePhase])

  useEffect(() => {
    const consoleBody = consoleRef.current
    if (consoleBody && (interactiveRunning || output?.transcript !== undefined)) consoleBody.scrollTop = consoleBody.scrollHeight
  }, [output, interactivePhase, interactiveRunning])

  // ── Helpers ───────────────────────────────────────────────────────────────
  /**
   * Get current editor code from Yjs doc (source of truth).
   * No window global — passed as prop to VersionHistory instead.
   */
  const getCode = useCallback(
    () => ydocRef.current?.getText('monaco').toString() ?? editorRef.current?.getValue() ?? '',
    []
  )

  const watchCode = useCallback((refresh) => {
    const text = ydocRef.current?.getText('monaco')
    text?.observe(refresh)
    return () => text?.unobserve(refresh)
  }, [])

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
    let restoredRoomImages = false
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
      if (interactiveRef.current) {
        const error = 'Connection lost. Run again after reconnecting.'
        setOutput({ ...interactiveRef.current, transcript: `${interactiveRef.current.transcript}\n${error}`, exitCode: null, runner: 'web' })
        interactiveRef.current = null
        setRunningRunner(null)
        setInteractiveRunning(false)
        setInteractivePhase('')
      }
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
      if (!restoredRoomImages) {
        restoredRoomImages = true
        const cached = readRoomImages(user.id, roomId)
        if (cached.length) setMessages(prev => [...cached, ...prev].slice(-100))
      }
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
      const { username: sender, message, attachment, codeLink, timestamp, socketId } = msgData || {}
      if (!message && !attachment && !codeLink) return
      const entry = {
        type: 'chat', username: sender, message, attachment, codeLink, timestamp,
        id: `${Date.now()}-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`,
        isMe: socketId === socket.id,
      }
      const type = attachment && imageType(attachment)
      if (type) {
        const blob = new Blob([attachmentBytes(attachment.data)], { type })
        entry.attachment = { name: attachment.name, type, blob }
        rememberRoomImage(user.id, roomId, entry)
        void cacheRoomImage(entry.id, blob)
      }
      setMessages(prev => [...prev.slice(-99), entry])
    })

    socket.on('typing-update', ({ username: typingName, isTyping, socketId }) => {
      if (socketId === socket.id) return
      setTypingUsers(prev =>
        isTyping ? [...new Set([...prev, typingName])] : prev.filter(u => u !== typingName)
      )
    })

    socket.on('execution-result', (result) => {
      if (interactiveRef.current) return
      setOutput(current => {
        // Older backends also send the shared result back to the runner's tab.
        if (current?.transcript !== undefined && result.runner === current.runner &&
            result.exitCode === current.exitCode && result.signal === current.signal &&
            result.output === current.output.slice(0, 100_000) &&
            result.error === current.error.slice(0, 10_000) &&
            result.compilerMessage === current.compilerMessage.slice(0, 50_000)) {
          return current
        }
        return result
      })
      setRunningRunner(null)
      setInteractiveRunning(false)
      setInteractivePhase('')
    })

    socket.on('interactive-run-event', (msg) => {
      if (!interactiveRef.current || !msg || typeof msg !== 'object') return
      if (msg.type === 'status') {
        setInteractivePhase(msg.phase || '')
        return
      }
      if (msg.type === 'compiled') {
        if (msg.compilerMessage) {
          interactiveRef.current.compilerMessage += (interactiveRef.current.compilerMessage ? '\n' : '') + msg.compilerMessage
        }
        if (msg.error) {
          interactiveRef.current.error += (interactiveRef.current.error ? '\n' : '') + msg.error
          interactiveRef.current.transcript += msg.error
        }
        setOutput({ ...interactiveRef.current, exitCode: msg.exitCode ?? null, runner: 'web' })
        return
      }
      if (msg.type === 'stdout' || msg.type === 'stderr') {
        const data = msg.data || ''
        const stream = msg.type === 'stdout' ? 'output' : 'error'
        interactiveRef.current[stream] += data
        interactiveRef.current.transcript += data
        setOutput({ ...interactiveRef.current, exitCode: null, runner: 'web' })
        return
      }
      if (msg.type === 'error') {
        const error = msg.error || 'Execution error'
        interactiveRef.current.error += (interactiveRef.current.error ? '\n' : '') + error
        interactiveRef.current.transcript += (interactiveRef.current.transcript ? '\n' : '') + error
        setOutput({ ...interactiveRef.current, exitCode: 1, runner: 'web' })
        return
      }
      if (msg.type === 'exit') {
        setInteractiveRunning(false)
        setInteractivePhase('')
        setRunningRunner(null)
        const { transcript, ...streams } = interactiveRef.current
        const finalResult = {
          ...streams,
          exitCode: msg.exitCode ?? null,
          signal: msg.signal || null,
          stopped: msg.stopped === true,
          runner: 'web',
        }
        interactiveRef.current = null
        setOutput(current => current ? { ...finalResult, transcript } : null)
        if (!finalResult.stopped) socketRef.current?.emit('execution-result', { roomId, result: finalResult })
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
    window.addEventListener('pagehide', handleLeave)

    return () => {
      active = false
      if (kemTimer) clearTimeout(kemTimer)
      clearTimeout(typingTimeout.current)
      typingTimeout.current = null
      for (const timer of retryTimers) clearTimeout(timer)
      window.removeEventListener('pagehide', handleLeave)
      handleLeave()
      yjsBindingRef.current?.destroy()
      yjsBindingRef.current = null
      ydoc.destroy()
      ydocRef.current = null
      socket.disconnect()
      injectedStyles.clear()
    }
  }, [roomId, user, updateCursor, removeCursor]) // eslint-disable-line

  // ── Editor mount — bind Yjs ───────────────────────────────────────────────
  const handleEditorMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco
    chatCodeDecoration.current = editor.createDecorationsCollection()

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
    chatCodeDecoration.current?.clear()
    setYjsCode(DEFAULT_CODE[newLang] || '')
    socketRef.current?.emit('language-change', { roomId, language: newLang })
  }

  // ── Chat ──────────────────────────────────────────────────────────────────
  const handleSendMessage = async (message) => {
    const socket = socketRef.current
    if (!socket?.connected) throw new Error('Reconnect to send a message.')
    const key = pqKeyRef.current
    const payload = key ? {
      roomId, pq: true,
      box: encryptJsonBox(message, key, `codecollab-ws:${roomId}:chat-message`),
    } : { roomId, ...message }

    if (message.attachment || message.codeLink) {
      const error = await socket.timeout(5000).emitWithAck('chat-message', payload).catch(() => 'Could not confirm delivery. Try again.')
      if (error) throw new Error(error)
    } else {
      socket.emit('chat-message', payload)
    }
    handleChatTyping(false)
  }

  const handleChatTyping = (isTyping) => {
    if (!typingTimeout.current || !isTyping) {
      socketRef.current?.volatile.emit('typing', { roomId, isTyping })
    }
    clearTimeout(typingTimeout.current)
    typingTimeout.current = isTyping ? setTimeout(() => {
      typingTimeout.current = null
      socketRef.current?.volatile.emit('typing', { roomId, isTyping: false })
    }, 2000) : null
  }

  const captureChatCode = () => {
    const editor = editorRef.current
    const model = editor?.getModel()
    const cursor = editor?.getPosition()
    const ytext = ydocRef.current?.getText('monaco')
    if (!model || !cursor || !ytext) return null
    const index = model.getOffsetAt({ lineNumber: cursor.lineNumber, column: 1 })
    const anchor = Y.createRelativePositionFromTypeIndex(ytext, index)
    return {
      line: cursor.lineNumber,
      language: languageRef.current,
      position: btoa(String.fromCharCode(...Y.encodeRelativePosition(anchor))),
    }
  }

  const jumpToChatCode = ({ language, position }) => {
    const editor = editorRef.current
    const model = editor?.getModel()
    const doc = ydocRef.current
    if (!model || !doc) return 'The editor is still loading.'
    if (language !== languageRef.current) return 'This link points to a different language in this room.'
    let anchor
    try {
      const bytes = Uint8Array.from(atob(position), character => character.charCodeAt(0))
      anchor = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(bytes), doc)
    } catch {
      return 'This code link is unavailable.'
    }
    if (anchor?.type !== doc.getText('monaco')) return 'This code link is unavailable.'
    const target = model.getPositionAt(anchor.index)
    if (window.matchMedia('(max-width: 767px)').matches) setChatOpen(false)
    chatCodeDecoration.current?.set([{
      range: new monaco.Range(target.lineNumber, 1, target.lineNumber, 1),
      options: { isWholeLine: true, className: 'cc-chat-code-line' },
    }])
    editor.setPosition(target)
    editor.revealLineInCenter(target.lineNumber)
    editor.focus()
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(getCode())
      setCopied('Copied')
    } catch {
      setCopied('Copy failed')
    }
    setTimeout(() => setCopied(''), 1500)
  }

  // ── Run code ──────────────────────────────────────────────────────────────
  const runCode = async () => {
    if (!isEditor || runningRunner) return
    const code = getCode()

    if (runner === 'web' && !usesBatchInput) {
      if (!socketRef.current?.connected) {
        setOutput({ output: '', error: 'Connection lost. Run again after reconnecting.', exitCode: null, runner: 'web' })
        return
      }
      interactiveRef.current = { output: '', error: '', compilerMessage: '', transcript: '' }
      setRunningRunner('web')
      setInteractiveRunning(true)
      setInteractivePhase('connecting')
      setRuntimeInput('')
      setOutput({ ...interactiveRef.current, exitCode: null, runner: 'web' })
      socketRef.current.emit('interactive-run-start', { roomId, language, code })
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
    if (usesBatchInput && !interactiveRunning) {
      runCode()
      return
    }
    if (interactivePhase !== 'running' || !interactiveRef.current || !socketRef.current?.connected) return
    const data = `${runtimeInput}\n`
    interactiveRef.current.transcript += data
    const transcript = interactiveRef.current.transcript
    setOutput(current => current && { ...current, transcript })
    socketRef.current.emit('interactive-run-stdin', { data })
    setRuntimeInput('')
    runtimeInputRef.current?.focus()
  }

  const handleConsoleKeyDown = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    handleSendRuntimeInput(e)
  }

  const handleSendEof = () => {
    if (interactivePhase !== 'running') return
    socketRef.current?.emit('interactive-run-eof')
    setInteractivePhase('finishing')
  }

  const handleStopRun = () => {
    if (!interactiveRunning) return
    socketRef.current?.emit('interactive-run-kill')
  }

  const startPanelResize = (e, currentHeight, setHeight, minH, maxH) => {
    e.preventDefault()
    const startY = e.clientY
    const startHeight = currentHeight
    const prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'

    const onMove = (moveEvent) => {
      const delta = startY - moveEvent.clientY
      setHeight(Math.min(maxH, Math.max(minH, startHeight + delta)))
    }

    const onUp = () => {
      document.body.style.userSelect = prevUserSelect
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const printSource = useRef(null)
  useEffect(() => {
    const prepare = () => { if (printSource.current) printSource.current.textContent = getCode() }
    window.addEventListener('beforeprint', prepare)
    return () => window.removeEventListener('beforeprint', prepare)
  }, [getCode])

  if (socketError) {
    if (socketError.toLowerCase().includes('not found')) {
      return <NotFound title="Workspace Not Found" description={socketError} />
    }
    return (
      <div className="desk desk-loading" data-light={light}>
        <main data-main-content tabIndex={-1}>
          <h1>Can’t open this <span>room</span></h1>
          <p role="alert">{socketError}</p>
          <Link to="/dashboard" className="desk-back mt-6"><FiArrowLeft />Back to Dashboard</Link>
        </main>
      </div>
    )
  }

  if (!roomName) return <WorkspaceLoader />

  return (
    <div className="editor-room h-screen" data-light={light}>
      <RoomExitConfirmation />
      <pre className="print-source" ref={printSource} />
      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <header className="room-bar">
        <button type="button" className="room-back" aria-label="CodeCollab, back to Dashboard" title="Back to Dashboard" onClick={() => navigate('/dashboard')}>
          <FiArrowLeft /><span><FiCode />CodeCollab</span>
        </button>
        <div className="room-heading">
          <RoomTitle name={roomName} isEditor={isEditor} saveStatus={saveStatus} />
          <div className="room-people">
            {users.slice(0, 6).map((u, i) => (
              <span key={u.socketId || i} title={`${u.username} (${u.role})`}
                style={{ backgroundColor: getColorForSocket(u.socketId || `idx-${i}`) }}>
                {u.role === 'viewer' ? 'V' : u.username?.[0]?.toUpperCase()}
              </span>
            ))}
            {users.length > 6 && <span className="room-people-more">+{users.length - 6}</span>}
          </div>
        </div>
        <div className="room-tools">
          <div className="room-language">
            {isEditor
              ? <DesktopSelect label="Language" value={language} onChange={handleLanguageChange} options={LANGUAGE_OPTIONS}
                  caption={<><Book language={language} /><span className="truncate">{getLangDisplay(language)}</span></>} />
              : <span><Book language={language} />{getLangDisplay(language)}</span>}
          </div>
          <button type="button" className="room-button" aria-label={copied || 'Copy code'} title="Copy code" onClick={copyCode}>
            {copied === 'Copied' ? <FiCheck /> : copied ? <FiAlertCircle /> : <FiCopy />}<span>{copied || 'Copy'}</span>
          </button>
          <button type="button" className="room-button" aria-label="History" title="Version history" aria-expanded={showHistory} onClick={() => setShowHistory(h => !h)}>
            <FiClock /><span>History</span>
          </button>
          {isEditor && <button type="button" className="room-button room-primary room-run" disabled={Boolean(runningRunner)} onClick={runCode}>
            <FiPlay />{runningRunner ? 'Running…' : 'Run'}
          </button>}
        </div>
        <div className="room-tools room-tools-end">
          <button type="button" className="room-button" aria-label="Chat" title="Room chat" aria-expanded={chatOpen} aria-controls="room-chat" onClick={() => setChatOpen(c => !c)}>
            <FiMessageSquare /><span>Chat</span>
          </button>
          <button type="button" className="room-button room-theme" aria-label={light ? 'Use dark theme' : 'Use light theme'} onClick={toggleTheme}>{light ? <FiMoon /> : <FiSun />}</button>
        </div>
        <span role="status" className="sr-only">{copied}</span>
      </header>

      {/* ── Main area ────────────────────────────────────────────────────── */}
      <div data-main-content tabIndex={-1} role="main" className="room-main">

        {/* Editor + output */}
        <div className="room-work">
          <div className="room-editor">
            <Editor
              height="100%"
              language={getMonacoLang(language)}
              onMount={handleEditorMount}
              theme={light ? 'desk-light' : 'desk-dark'}
              options={{
                fontSize: compact ? 16 : 14,
                lineNumbersMinChars: compact ? 2 : 5,
                fontFamily: 'JetBrains Mono, Fira Code, monospace',
                fontLigatures: true,
                minimap: { enabled: !compact },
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

          {/* Output panel */}
          {(output || (isEditor && usesBatchInput)) && (
            <div
              aria-label="Output console"
              className="room-output"
              style={{ height: `${outputHeight}px` }}
            >
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize output panel"
                onPointerDown={(e) => startPanelResize(e, e.currentTarget.parentElement.offsetHeight, setOutputHeight, 110, Math.max(260, Math.floor(window.innerHeight * 0.7)))}
                className="room-resize"
              >
                <span />
              </div>
              <div className="room-output-bar">
                <div>
                  <h2>Output</h2>
                  {output && <span className="room-runner">
                    {output.runner === 'web' ? 'Runner: Web' : 'Runner: JDoodle'}
                  </span>}
                  {interactiveRunning && (
                    <span className="room-phase animate-pulse">
                      {phaseLabels[interactivePhase] || 'Running…'}
                    </span>
                  )}
                </div>
                <div>
                  {interactivePhase === 'running' && (
                    <button type="button" onClick={handleSendEof} title="End input">EOF</button>
                  )}
                  {interactiveRunning ? (
                    <button
                      onClick={handleStopRun}
                      className="room-stop"
                    >
                      Stop
                    </button>
                  ) : output && (
                    <span className={output.exitCode === 0 ? 'room-ok' : 'room-error'}>
                      {output.stopped ? 'Stopped' : output.exitCode == null ? 'Exit code unavailable' : `Exit: ${output.exitCode}`}
                    </span>
                  )}
                  {output && <button
                    onClick={() => {
                      if (interactiveRunning) handleStopRun()
                      setOutput(null)
                    }}
                    aria-label="Close output panel"
                    className="room-output-close"
                  >
                    <FiX />
                  </button>}
                </div>
              </div>
              <div ref={consoleRef} className="room-console">
                {output && <pre className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {output.compilerMessage && <span className="room-accent">{output.compilerMessage}{'\n'}</span>}
                  {transcript === undefined ? <>
                    {output.output && <span>{output.output}</span>}
                    {output.error && <span className="room-error">{output.error}</span>}
                  </> : transcript.slice(0, promptStart)}
                  {interactiveRunning && ['connecting', 'retrying'].includes(interactivePhase) && (
                    <span role="status" className="room-muted">
                      {interactivePhase === 'retrying'
                        ? 'Trying to reconnect. Your code hasn’t started yet.'
                        : 'Connecting to the Web Runner. Startup can take about a minute.'}
                    </span>
                  )}
                  {!output.compilerMessage && !output.output && !output.error && !transcript && !interactiveRunning && <span className="room-muted">(no output)</span>}
                </pre>}
                {isEditor && (interactivePhase === 'running' || (usesBatchInput && !runningRunner)) && (
                  <form onSubmit={handleSendRuntimeInput} className={`flex items-start ${consolePrompt ? '' : 'gap-2'}`}>
                    <span aria-hidden={!consolePrompt} className={consolePrompt ? 'max-w-[60%] whitespace-pre-wrap [overflow-wrap:anywhere]' : 'room-accent'}>{consolePrompt || '>'}</span>
                    <textarea
                      ref={runtimeInputRef}
                      aria-label="Console input"
                      aria-keyshortcuts="Enter Shift+Enter"
                      value={interactiveRunning ? runtimeInput : stdin}
                      onChange={e => (interactiveRunning ? setRuntimeInput : setStdin)(e.target.value)}
                      onKeyDown={handleConsoleKeyDown}
                      maxLength={9999}
                      rows={Math.min(5, (interactiveRunning ? runtimeInput : stdin).split('\n').length)}
                      placeholder={interactiveRunning ? 'Enter to send · Shift+Enter for a new line' : 'Enter to run · Shift+Enter for a new line'}
                      className="min-w-0 flex-1 resize-none bg-transparent"
                    />
                    <button type="submit" className="ml-2 room-accent">{interactiveRunning ? 'Send' : 'Run'}</button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Version History panel ────────────────────────────────────── */}
        {showHistory && (
          <VersionHistory
            roomId={roomId}
            isEditor={isEditor}
            getCode={getCode}
            watchCode={watchCode}
            onRestore={setYjsCode}
            onClose={() => setShowHistory(false)}
          />
        )}

        <RoomChat
          open={chatOpen}
          users={users}
          messages={messages}
          typingUsers={typingUsers}
          onClose={() => setChatOpen(false)}
          onTyping={handleChatTyping}
          onSend={handleSendMessage}
          onCaptureCode={captureChatCode}
          onJumpToCode={jumpToChatCode}
        />
      </div>
    </div>
  )
}
