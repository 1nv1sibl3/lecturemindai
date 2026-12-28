import React, { useState } from 'react'
import { YouTubeIcon, CloseIcon, SpinnerIcon, SparklesIcon } from './Icons'

export default function YouTubeImportDialog({ isOpen, onClose, onImportSuccess }) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [noteFormat, setNoteFormat] = useState('academic')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  if (!isOpen) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!url.trim()) return

    setLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/session/import-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          title: title.trim() || undefined,
          note_format: noteFormat,
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.detail || `Import failed (HTTP ${response.status})`)
      }

      setUrl('')
      setTitle('')
      onImportSuccess?.(data)
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to import YouTube lecture.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon youtube">
              <YouTubeIcon size={20} />
            </span>
            <h3>Import YouTube Lecture</h3>
          </div>
          <button className="btn-close" onClick={onClose} disabled={loading}>
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <p className="modal-desc">
            Paste any YouTube video lecture URL. LectureMind AI extracts the speech transcript
            and automatically generates structured academic study notes.
          </p>

          <label className="form-field">
            <span className="field-label">YouTube URL *</span>
            <input
              type="url"
              placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
              disabled={loading}
              autoFocus
            />
          </label>

          <label className="form-field">
            <span className="field-label">Custom Title (Optional)</span>
            <input
              type="text"
              placeholder="Defaults to YouTube video title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
            />
          </label>

          <label className="form-field">
            <span className="field-label">Notes Format</span>
            <select
              value={noteFormat}
              onChange={(e) => setNoteFormat(e.target.value)}
              disabled={loading}
            >
              <option value="academic">Academic (Executive summary, concepts, terms, examples)</option>
              <option value="cornell">Cornell Notes (Cue keywords, notes column, summary)</option>
              <option value="detailed">Comprehensive Study Guide (In-depth analysis & pointers)</option>
              <option value="executive">Executive Summary (High-impact key takeaways & actions)</option>
            </select>
          </label>

          {error && <div className="modal-error">{error}</div>}

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !url.trim()}
            >
              {loading ? (
                <>
                  <SpinnerIcon size={16} />
                  <span>Importing & Generating...</span>
                </>
              ) : (
                <>
                  <SparklesIcon size={16} />
                  <span>Import Lecture</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
