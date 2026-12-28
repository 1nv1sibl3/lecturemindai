import React, { useState, useRef } from 'react'
import { AudioIcon, CloseIcon, UploadIcon, SpinnerIcon, SparklesIcon, FileIcon } from './Icons'

export default function AudioUploadDialog({ isOpen, onClose, onUploadSuccess }) {
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [noteFormat, setNoteFormat] = useState('academic')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef(null)

  if (!isOpen) return null

  const handleFileDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    if (e.dataTransfer.files?.[0]) {
      const selected = e.dataTransfer.files[0]
      setFile(selected)
      if (!title) {
        setTitle(selected.name.replace(/\.[^/.]+$/, ''))
      }
    }
  }

  const handleFileSelect = (e) => {
    if (e.target.files?.[0]) {
      const selected = e.target.files[0]
      setFile(selected)
      if (!title) {
        setTitle(selected.name.replace(/\.[^/.]+$/, ''))
      }
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!file) return

    setLoading(true)
    setError(null)

    const formData = new FormData()
    formData.append('file', file)
    if (title.trim()) formData.append('title', title.trim())
    formData.append('note_format', noteFormat)

    try {
      const response = await fetch('/api/session/upload-audio', {
        method: 'POST',
        body: formData,
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.detail || `Upload failed (HTTP ${response.status})`)
      }

      setFile(null)
      setTitle('')
      onUploadSuccess?.(data)
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to process audio file.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon audio">
              <AudioIcon size={20} />
            </span>
            <h3>Upload Lecture Audio</h3>
          </div>
          <button className="btn-close" onClick={onClose} disabled={loading}>
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <p className="modal-desc">
            Upload pre-recorded lecture audio in MP3, WAV, M4A, or WebM format.
            LectureMind AI transcribes the lecture and generates structured notes.
          </p>

          <div
            className={`dropzone-box ${isDragging ? 'dragging' : ''} ${file ? 'has-file' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.webm,.ogg,.aac"
              style={{ display: 'none' }}
              onChange={handleFileSelect}
              disabled={loading}
            />
            {file ? (
              <div className="dropzone-file-selected">
                <FileIcon size={24} />
                <div className="file-meta">
                  <span className="file-name">{file.name}</span>
                  <span className="file-size">{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
                </div>
                <button
                  type="button"
                  className="btn-replace-file"
                  onClick={(e) => {
                    e.stopPropagation()
                    fileInputRef.current?.click()
                  }}
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="dropzone-empty">
                <UploadIcon size={28} />
                <strong>Drop audio file here or click to browse</strong>
                <span>Supports MP3, WAV, M4A, WebM (up to 50 MB)</span>
              </div>
            )}
          </div>

          <label className="form-field">
            <span className="field-label">Lecture Title</span>
            <input
              type="text"
              placeholder="e.g. CS101: Operating Systems - Virtual Memory"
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
              disabled={loading || !file}
            >
              {loading ? (
                <>
                  <SpinnerIcon size={16} />
                  <span>Transcribing & Generating...</span>
                </>
              ) : (
                <>
                  <SparklesIcon size={16} />
                  <span>Process Audio</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
