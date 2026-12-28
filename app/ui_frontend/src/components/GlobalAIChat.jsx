import React, { useState, useEffect, useRef, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {
  ChatIcon,
  SendIcon,
  CloseIcon,
  TrashIcon,
  SparklesIcon,
  SpinnerIcon,
  FileIcon,
} from './Icons'
import { useDialog } from './Dialog'

export default function GlobalAIChat({ initialSessionId, onSelectSession }) {
  const dialog = useDialog()
  const [sessions, setSessions] = useState([])
  const [selectedSessionId, setSelectedSessionId] = useState(initialSessionId || '')
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [pendingImage, setPendingImage] = useState(null)
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)

  // Load session list for dropdown
  useEffect(() => {
    fetch('/api/sessions')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        setSessions(data || [])
        if (!selectedSessionId && data?.length > 0) {
          setSelectedSessionId(data[0].id)
        }
      })
      .catch(() => {})
  }, [selectedSessionId])

  // Load chat history for the active session
  useEffect(() => {
    if (!selectedSessionId) {
      setMessages([])
      return
    }
    let cancelled = false
    fetch(`/api/session/${selectedSessionId}/chat`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!cancelled && rows) {
          setMessages(
            rows.map((m) => ({
              id: m.id,
              role: m.role,
              text: m.text,
              provider: m.provider || undefined,
            }))
          )
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedSessionId])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Handle pasted images
  const handlePaste = useCallback((e) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault()
        const file = item.getAsFile()
        const reader = new FileReader()
        reader.onload = (ev) => {
          const dataUrl = ev.target.result
          const [header, base64] = dataUrl.split(',')
          const mediaType = header.match(/:(.*?);/)[1]
          setPendingImage({ base64, mediaType, previewUrl: dataUrl })
        }
        reader.readAsDataURL(file)
        break
      }
    }
  }, [])

  const sendMessage = async () => {
    const text = input.trim()
    if ((!text && !pendingImage) || isLoading || !selectedSessionId) return

    const userMsg = {
      role: 'user',
      text: text || '(image query)',
      imageUrl: pendingImage?.previewUrl || null,
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    const imageToSend = pendingImage
    setPendingImage(null)
    setIsLoading(true)

    try {
      const history = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }))
      const body = {
        message: text || 'Please analyze this slide/diagram in context of the lecture.',
        history,
      }
      if (imageToSend) {
        body.image_base64 = imageToSend.base64
        body.image_media_type = imageToSend.mediaType
      }

      const res = await fetch(`/api/session/${selectedSessionId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `Server error (HTTP ${res.status})`)
      }

      setMessages((prev) => [
        ...prev,
        {
          id: data.answer_id,
          role: 'assistant',
          text: data.answer,
          provider: data.provider,
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `⚠️ ${err.message || 'Could not reach AI assistant.'}`,
        },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleClearHistory = async () => {
    if (!selectedSessionId || messages.length === 0) return
    const confirmed = await dialog.confirm({
      title: 'Clear conversation?',
      message: 'This will erase saved chat questions and answers for this lecture.',
      confirmLabel: 'Clear',
      danger: true,
    })
    if (!confirmed) return
    try {
      await fetch(`/api/session/${selectedSessionId}/chat`, { method: 'DELETE' })
      setMessages([])
    } catch (_) {}
  }

  const activeLecture = sessions.find((s) => s.id === selectedSessionId)

  return (
    <div className="global-ai-chat-container">
      {/* ── Top Bar with Lecture Selection ─────────────────── */}
      <div className="chat-topbar">
        <div className="chat-lecture-selector">
          <label>Lecture Context:</label>
          <select
            value={selectedSessionId}
            onChange={(e) => {
              setSelectedSessionId(e.target.value)
              onSelectSession?.(e.target.value)
            }}
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title || 'Untitled Lecture'}
              </option>
            ))}
          </select>
        </div>

        {messages.length > 0 && (
          <button
            className="btn-clear-chat"
            onClick={handleClearHistory}
            title="Clear chat history"
          >
            <TrashIcon size={14} />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {/* ── Chat Messages Stream ───────────────────────────── */}
      <div className="chat-stream-body">
        {messages.length === 0 ? (
          <div className="chat-empty-state">
            <div className="empty-sparkle-icon">
              <SparklesIcon size={32} />
            </div>
            <h3>Ask anything about this lecture</h3>
            <p>
              LectureMind AI uses the full spoken transcript, generated study notes, and uploaded
              slides as ground-truth context.
            </p>
            <div className="suggested-prompts">
              <button
                className="btn-suggested"
                onClick={() => setInput('What are the 3 most important concepts from this lecture?')}
              >
                "What are the 3 most important concepts?"
              </button>
              <button
                className="btn-suggested"
                onClick={() => setInput('Explain the core formula/theory discussed in this lecture.')}
              >
                "Explain the core formula or theory"
              </button>
              <button
                className="btn-suggested"
                onClick={() => setInput('What potential exam questions could be asked based on this?')}
              >
                "What potential exam questions could be asked?"
              </button>
            </div>
          </div>
        ) : (
          <div className="message-list">
            {messages.map((m, idx) => (
              <div
                key={m.id || idx}
                className={`chat-bubble ${m.role === 'user' ? 'user' : 'assistant'}`}
              >
                <div className="bubble-header">
                  <span className="bubble-sender">
                    {m.role === 'user' ? 'You' : 'LectureMind AI'}
                  </span>
                  {m.provider && (
                    <span className="bubble-provider">
                      {m.provider.includes('gemini')
                        ? 'Google Gemini'
                        : m.provider.includes('groq')
                        ? 'Groq'
                        : m.provider}
                    </span>
                  )}
                </div>

                {m.imageUrl && (
                  <div className="bubble-image-preview">
                    <img src={m.imageUrl} alt="Attached slide screenshot" />
                  </div>
                )}

                <div className="bubble-text">
                  <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{m.text}</ReactMarkdown>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="chat-bubble assistant loading">
                <SpinnerIcon size={16} />
                <span>LectureMind AI is thinking...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* ── Input Box ──────────────────────────────────────── */}
      <div className="chat-input-container">
        {pendingImage && (
          <div className="pending-image-chip">
            <img src={pendingImage.previewUrl} alt="Pending thumbnail" />
            <span>Image attached</span>
            <button className="btn-remove-chip" onClick={() => setPendingImage(null)}>
              <CloseIcon size={12} />
            </button>
          </div>
        )}

        <div className="chat-input-bar">
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder="Ask a question about this lecture... (Paste Ctrl+V an image or slide diagram)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={isLoading || !selectedSessionId}
          />
          <button
            className="btn-send-chat"
            onClick={sendMessage}
            disabled={(!input.trim() && !pendingImage) || isLoading || !selectedSessionId}
            title="Send question (Enter)"
          >
            {isLoading ? <SpinnerIcon size={16} /> : <SendIcon size={16} />}
          </button>
        </div>
      </div>
    </div>
  )
}
