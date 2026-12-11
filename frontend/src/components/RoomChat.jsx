import { useEffect, useRef, useState } from 'react'
import { LuArrowUp, LuDownload, LuFile, LuImage, LuLink2, LuMessageSquare, LuPaperclip, LuX } from 'react-icons/lu'
import { getLangDisplay } from '../utils/languages'
import { attachmentBytes, imageType, loadRoomImage } from '../utils/roomImages'
import './RoomChat.css'

const MAX_FILE_SIZE = 256 * 1024
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })

function codeLabel({ line, language }) {
  return language === 'cpp' ? `main.cpp:${line}` : `${getLangDisplay(language)} · line ${line}`
}

function downloadFile({ name, data, blob }) {
  const url = URL.createObjectURL(new Blob([blob ?? attachmentBytes(data)], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function RoomChatImage({ id, attachment }) {
  const [image, setImage] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let url
    async function showImage() {
      const blob = attachment.blob ?? await loadRoomImage(id)
      if (!active || !blob) return
      url = URL.createObjectURL(blob)
      setImage({ blob, url })
    }
    showImage()
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, attachment.blob])

  return (
    <div className="room-chat-image">
      {image && !failed && <img src={image.url} alt={attachment.name} loading="lazy" onError={() => setFailed(true)} />}
      {image ? (
        <button type="button" className="room-chat-chip" onClick={() => downloadFile({ name: attachment.name, blob: image.blob })} aria-label={`Download ${attachment.name}`}>
          <LuImage aria-hidden="true" /><span>{attachment.name}{failed && ' · Preview unavailable'}</span><LuDownload aria-hidden="true" />
        </button>
      ) : (
        <span className="room-chat-chip"><LuImage aria-hidden="true" /><span>{attachment.name} · Image unavailable on this device</span></span>
      )}
    </div>
  )
}

export default function RoomChat({ open, users, messages, typingUsers, onClose, onTyping, onSend, onCaptureCode, onJumpToCode }) {
  const [draft, setDraft] = useState('')
  const [file, setFile] = useState(null)
  const [codeLink, setCodeLink] = useState(null)
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const fileInput = useRef(null)
  const feed = useRef(null)
  const composer = useRef(null)

  useEffect(() => {
    if (open && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [open, messages])

  const attach = (event) => {
    const selected = event.target.files[0]
    event.target.value = ''
    if (!selected) return
    if (!selected.size || selected.size > MAX_FILE_SIZE) {
      setNotice('Choose a non-empty file up to 256 KB.')
      return
    }
    setNotice('')
    setFile(selected)
  }

  const attachCode = () => {
    const link = onCaptureCode()
    if (!link) {
      setNotice('Open the editor before linking a line.')
      return
    }
    setNotice('')
    setCodeLink(link)
    composer.current?.focus()
  }

  const submit = async (event) => {
    event.preventDefault()
    const message = draft.trim()
    if (sending || (!message && !file && !codeLink)) return
    setSending(true)
    setNotice('')
    try {
      const payload = { message }
      if (codeLink) payload.codeLink = codeLink
      if (file) {
        const data = new Uint8Array(await file.arrayBuffer())
        let binary = ''
        for (const byte of data) binary += String.fromCharCode(byte)
        payload.attachment = { name: file.name, data: btoa(binary) }
        const type = imageType(file)
        if (type) payload.attachment.type = type
      }
      await onSend(payload)
      setDraft('')
      setFile(null)
      setCodeLink(null)
    } catch (error) {
      setNotice(error.message || 'Could not send the message.')
    } finally {
      setSending(false)
      requestAnimationFrame(() => composer.current?.focus())
    }
  }

  const jump = (link) => {
    setNotice(onJumpToCode(link) || '')
  }

  return (
    <aside id="room-chat" className="room-chat" aria-labelledby="room-chat-title" hidden={!open}>
      <header className="room-chat-header">
        <div className="room-chat-heading">
          <LuMessageSquare aria-hidden="true" />
          <h2 id="room-chat-title">Room chat</h2>
          <span>{users.length} online</span>
        </div>
        <button type="button" className="room-chat-icon" onClick={onClose} aria-label="Close chat"><LuX /></button>
      </header>
      <div ref={feed} className="room-chat-feed" role="log" aria-label="Conversation">
        {messages.length === 0 && <p className="room-chat-system">No messages yet</p>}
        {messages.map(msg => msg.type === 'system'
          ? <p key={msg.id} className="room-chat-system">{msg.text}</p>
          : <article key={msg.id} className="room-chat-message">
            <span className="room-chat-avatar" aria-hidden="true">{msg.isMe ? 'Y' : msg.username?.slice(0, 1).toUpperCase()}</span>
            <div>
              <div className="room-chat-meta">
                <strong>{msg.isMe ? 'You' : msg.username}</strong>
                {msg.timestamp && <time dateTime={msg.timestamp}>{timeFormat.format(new Date(msg.timestamp))}</time>}
              </div>
              {msg.message && <p>{msg.message}</p>}
              {msg.codeLink && <button type="button" className="room-chat-chip room-chat-code" onClick={() => jump(msg.codeLink)}><LuLink2 />{codeLabel(msg.codeLink)}</button>}
              {msg.attachment && (msg.attachment.type
                ? <RoomChatImage id={msg.id} attachment={msg.attachment} />
                : <button type="button" className="room-chat-chip" onClick={() => downloadFile(msg.attachment)} aria-label={`Download ${msg.attachment.name}`}><LuFile /><span>{msg.attachment.name}</span><LuDownload /></button>)}
            </div>
          </article>)}
      </div>
      <footer className="room-chat-footer">
        {typingUsers.length > 0 && <p className="room-chat-status">{typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing…</p>}
        {notice && <p className="room-chat-notice" role="status">{notice}</p>}
        <form className="room-chat-form" onSubmit={submit}>
          {(file || codeLink) && <div className="room-chat-drafts">
            {codeLink && <div className="room-chat-chip room-chat-code"><LuLink2 /><span>{codeLabel(codeLink)}</span><button type="button" aria-label="Remove code link" onClick={() => setCodeLink(null)} disabled={sending}><LuX /></button></div>}
            {file && <div className="room-chat-chip"><LuFile /><span>{file.name}</span><button type="button" aria-label="Remove attachment" onClick={() => setFile(null)} disabled={sending}><LuX /></button></div>}
          </div>}
          <textarea
            ref={composer}
            value={draft}
            onChange={event => {
              setDraft(event.target.value)
              onTyping(Boolean(event.target.value.trim()))
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.currentTarget.form.requestSubmit()
              }
            }}
            placeholder="Type a message…"
            aria-label="Type a message"
            rows={Math.min(4, draft.split('\n').length)}
            maxLength={500}
            disabled={sending}
          />
          <div className="room-chat-actions">
            <input ref={fileInput} type="file" hidden onChange={attach} />
            <button type="button" className="room-chat-icon" title="Attach a file up to 256 KB" aria-label="Attach file" onClick={() => fileInput.current?.click()} disabled={sending}><LuPaperclip /></button>
            <button type="button" className="room-chat-icon" title="Link the current editor line" aria-label="Link current line" onClick={attachCode} disabled={sending}><LuLink2 /></button>
            <button type="submit" className="room-chat-icon room-chat-send" aria-label="Send message" disabled={sending || (!draft.trim() && !file && !codeLink)}><LuArrowUp /></button>
          </div>
        </form>
        <p className="room-chat-hint"><kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</p>
      </footer>
    </aside>
  )
}
