import React, { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {
  NotesIcon,
  SparklesIcon,
  EditIcon,
  SpinnerIcon,
  CheckIcon,
  CloseIcon,
  PdfIcon,
} from './Icons'
import { useDialog } from './Dialog'

export default function NotesPane({
  notes,
  version,
  sessionId,
  isRecording,
  readOnly = false,
  noteFormat = 'academic',
  onNotesChange,
}) {
  const dialog = useDialog()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(null)
  const [selectedFormat, setSelectedFormat] = useState(noteFormat || 'academic')

  useEffect(() => {
    setEditing(false)
  }, [sessionId])

  useEffect(() => {
    if (noteFormat) setSelectedFormat(noteFormat)
  }, [noteFormat])

  const startEdit = () => {
    setDraft(notes || '')
    setEditing(true)
  }

  const save = async () => {
    setBusy('saving')
    try {
      const response = await fetch(`/api/session/${sessionId}/notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes_md: draft }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`)
      onNotesChange?.(data.notes_md, data.version)
      setEditing(false)
    } catch (err) {
      dialog.notice({ title: 'Could not save notes', message: err.message })
    } finally {
      setBusy(null)
    }
  }

  const regenerate = async () => {
    const ok = await dialog.confirm({
      title: 'Regenerate lecture notes?',
      message: `The notes will be rewritten from the full lecture transcript in "${selectedFormat.toUpperCase()}" format. Earlier versions remain saved in lecture history.`,
      confirmLabel: 'Regenerate Notes',
    })
    if (!ok) return

    setBusy('regenerating')
    try {
      const response = await fetch(
        `/api/session/${sessionId}/notes/regenerate?note_format=${selectedFormat}`,
        { method: 'POST' }
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`)
      onNotesChange?.(data.notes_md, data.version)
    } catch (err) {
      dialog.notice({ title: 'Could not regenerate', message: err.message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="pane notes-pane">
      <header className="pane-header">
        <div className="pane-title">
          <span className="pane-icon pane-icon-teal">
            <NotesIcon />
          </span>
          <h2>Lecture Notes</h2>
          {version > 0 && <span className="version-pill">v{version}</span>}
        </div>

        <div className="pane-actions">
          {busy === 'regenerating' ? (
            <span className="busy-indicator">
              <SpinnerIcon size={14} /> Regenerating notes...
            </span>
          ) : editing ? (
            <div className="edit-actions">
              <button
                className="btn-icon"
                onClick={() => setEditing(false)}
                disabled={busy === 'saving'}
                title="Discard changes"
              >
                <CloseIcon size={14} />
              </button>
              <button
                className="btn-icon btn-icon-active"
                onClick={save}
                disabled={busy === 'saving'}
                title="Save notes"
              >
                {busy === 'saving' ? <SpinnerIcon size={14} /> : <CheckIcon size={14} />}
              </button>
            </div>
          ) : (
            <div className="view-actions">
              {notes && (
                <a
                  className="btn-export-pdf"
                  href={`/api/session/${sessionId}/export/pdf`}
                  download
                  title="Export notes as PDF"
                >
                  <PdfIcon size={14} />
                  <span>PDF</span>
                </a>
              )}

              {notes && !readOnly && (
                <button
                  className="btn-icon"
                  onClick={startEdit}
                  title="Edit notes manually"
                >
                  <EditIcon size={14} />
                </button>
              )}

              {notes && !isRecording && !readOnly && (
                <div className="format-regenerate-group">
                  <select
                    className="select-format-inline"
                    value={selectedFormat}
                    onChange={(e) => setSelectedFormat(e.target.value)}
                    title="Choose note style"
                  >
                    <option value="academic">Academic</option>
                    <option value="cornell">Cornell</option>
                    <option value="detailed">Detailed</option>
                    <option value="executive">Executive</option>
                  </select>
                  <button
                    className="btn-icon"
                    onClick={regenerate}
                    title="Regenerate notes in selected format"
                  >
                    <SparklesIcon size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="pane-body">
        {editing ? (
          <textarea
            className="notes-editor"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck="true"
            placeholder="Type your lecture notes in Markdown format..."
          />
        ) : notes ? (
          <div className="notes-content markdown-body">
            <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{notes}</ReactMarkdown>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <SparklesIcon size={24} />
            </span>
            <strong>Notes will generate automatically</strong>
            <p>Start recording live speech, import a YouTube link, or upload an audio recording.</p>
          </div>
        )}
      </div>
    </section>
  )
}
