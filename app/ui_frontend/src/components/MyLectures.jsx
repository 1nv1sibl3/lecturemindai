import React, { useState, useEffect, useCallback } from 'react'
import {
  LibraryIcon,
  SearchIcon,
  PlusIcon,
  PdfIcon,
  DocIcon,
  DownloadIcon,
  NotesIcon,
  TranscriptIcon,
  TrashIcon,
  EditIcon,
  LockIcon,
  UnlockIcon,
  SpinnerIcon,
  ChevronRightIcon,
} from './Icons'
import { useDialog } from './Dialog'
import ShareDialog from './ShareDialog'

export default function MyLectures({
  user,
  onOpenLecture,
  onNewLecture,
}) {
  const dialog = useDialog()
  const [lectures, setLectures] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterSource, setFilterSource] = useState('all') // 'all' | 'recording' | 'youtube' | 'upload'
  const [shareItem, setShareItem] = useState(null)
  const [busySession, setBusySession] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions')
      if (res.ok) {
        const data = await res.json()
        setLectures(data || [])
      }
    } catch (_) {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const formatDuration = (s) => {
    if (!s || s < 60) return `${s || 0}s`
    const m = Math.round(s / 60)
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`
  }

  const formatDate = (iso) => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    } catch (_) {
      return ''
    }
  }

  const handleRename = async (item, e) => {
    e.stopPropagation()
    const newTitle = await dialog.prompt({
      title: 'Rename Lecture',
      label: 'Lecture Title',
      defaultValue: item.title || '',
      confirmLabel: 'Save',
    })
    if (newTitle === null) return
    const res = await fetch(`/api/sessions/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newTitle }),
    })
    if (res.ok) load()
  }

  const handleToggleLock = async (item, e) => {
    e.stopPropagation()
    const targetLocked = !item.locked
    const res = await fetch(`/api/sessions/${item.id}/lock`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: targetLocked }),
    })
    if (res.ok) {
      setLectures((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, locked: targetLocked } : s))
      )
    }
  }

  const handleDelete = async (item, e) => {
    e.stopPropagation()
    const confirmed = await dialog.confirm({
      title: 'Delete lecture?',
      message: `Are you sure you want to delete "${item.title || 'Untitled Lecture'}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!confirmed) return
    setBusySession(item.id)
    try {
      const res = await fetch(`/api/sessions/${item.id}`, { method: 'DELETE' })
      if (res.ok) {
        setLectures((prev) => prev.filter((s) => s.id !== item.id))
      }
    } finally {
      setBusySession(null)
    }
  }

  const filteredLectures = lectures.filter((lecture) => {
    const matchesSearch =
      !searchQuery.trim() ||
      (lecture.title || '').toLowerCase().includes(searchQuery.toLowerCase())
    const matchesSource =
      filterSource === 'all' ||
      (lecture.source_type || 'recording') === filterSource
    return matchesSearch && matchesSource
  })

  return (
    <div className="my-lectures-container">
      {/* ── Top Bar ────────────────────────────────────────── */}
      <div className="lectures-topbar">
        <div>
          <h2>My Lecture Library</h2>
          <p className="lectures-subtitle">
            All your transcribed lectures, AI-generated notes, and study sets.
          </p>
        </div>
        <button className="btn-primary" onClick={onNewLecture}>
          <PlusIcon size={16} />
          <span>New Lecture</span>
        </button>
      </div>

      {/* ── Search & Filter Controls ───────────────────────── */}
      <div className="lectures-filter-bar">
        <div className="search-input-box">
          <SearchIcon size={18} />
          <input
            type="text"
            placeholder="Search lectures by title or topic..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              className="btn-clear-search"
              onClick={() => setSearchQuery('')}
            >
              ×
            </button>
          )}
        </div>

        <div className="filter-pills">
          <button
            className={`pill-btn ${filterSource === 'all' ? 'active' : ''}`}
            onClick={() => setFilterSource('all')}
          >
            All ({lectures.length})
          </button>
          <button
            className={`pill-btn ${filterSource === 'recording' ? 'active' : ''}`}
            onClick={() => setFilterSource('recording')}
          >
            Live Recordings
          </button>
          <button
            className={`pill-btn ${filterSource === 'youtube' ? 'active' : ''}`}
            onClick={() => setFilterSource('youtube')}
          >
            YouTube
          </button>
          <button
            className={`pill-btn ${filterSource === 'upload' ? 'active' : ''}`}
            onClick={() => setFilterSource('upload')}
          >
            Audio Uploads
          </button>
        </div>
      </div>

      {/* ── Lectures Table / Cards ─────────────────────────── */}
      {loading ? (
        <div className="loading-box">
          <SpinnerIcon size={24} />
          <p>Loading lectures...</p>
        </div>
      ) : filteredLectures.length === 0 ? (
        <div className="empty-lecture-box">
          <LibraryIcon size={36} />
          <h3>
            {searchQuery || filterSource !== 'all'
              ? 'No matching lectures found'
              : 'Your library is empty'}
          </h3>
          <p>
            {searchQuery || filterSource !== 'all'
              ? 'Try adjusting your search query or filter tags.'
              : 'Start by recording live lecture speech or importing a YouTube video.'}
          </p>
          {!searchQuery && filterSource === 'all' && (
            <button className="btn-primary" onClick={onNewLecture}>
              <PlusIcon size={16} />
              <span>Record a Lecture</span>
            </button>
          )}
        </div>
      ) : (
        <div className="lectures-table-wrapper">
          <table className="lectures-table">
            <thead>
              <tr>
                <th>Lecture</th>
                <th>Source</th>
                <th>Duration</th>
                <th>Notes Version</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLectures.map((item) => {
                const isBusy = busySession === item.id
                return (
                  <tr
                    key={item.id}
                    className="lecture-row"
                    onClick={() => onOpenLecture(item.id)}
                  >
                    <td className="col-title">
                      <div className="title-cell">
                        <span className="lecture-title-text">
                          {item.title || 'Untitled Lecture'}
                        </span>
                        {item.locked && (
                          <span className="lock-pill" title="Saved & exempt from cleanup">
                            <LockIcon size={12} /> Kept
                          </span>
                        )}
                        {item.owner && user?.is_admin && (
                          <span className="owner-badge">@{item.owner}</span>
                        )}
                      </div>
                    </td>
                    <td className="col-source">
                      <span className={`source-tag ${item.source_type || 'recording'}`}>
                        {item.source_type === 'youtube'
                          ? 'YouTube'
                          : item.source_type === 'upload'
                          ? 'Audio Upload'
                          : 'Live Recording'}
                      </span>
                    </td>
                    <td className="col-duration">
                      {formatDuration(item.duration_seconds)}
                    </td>
                    <td className="col-notes">
                      {item.notes_version > 0 ? (
                        <span className="notes-badge">v{item.notes_version}</span>
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </td>
                    <td className="col-date">{formatDate(item.created_at)}</td>
                    <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                      <div className="action-button-group">
                        <button
                          className="btn-action-icon"
                          onClick={(e) => handleToggleLock(item, e)}
                          title={item.locked ? 'Unlock (allow cleanup)' : 'Lock (exempt from cleanup)'}
                        >
                          {item.locked ? <LockIcon size={15} /> : <UnlockIcon size={15} />}
                        </button>

                        <button
                          className="btn-action-icon"
                          onClick={(e) => handleRename(item, e)}
                          title="Rename lecture"
                        >
                          <EditIcon size={15} />
                        </button>

                        <details className="download-dropdown">
                          <summary className="btn-action-icon" title="Export & download options">
                            <DownloadIcon size={15} />
                          </summary>
                          <div className="dropdown-menu">
                            <a
                              href={`/api/session/${item.id}/export/pdf`}
                              download
                              className="dropdown-item"
                            >
                              <PdfIcon size={14} /> PDF Notes
                            </a>
                            <a
                              href={`/api/session/${item.id}/export/docx`}
                              download
                              className="dropdown-item"
                            >
                              <DocIcon size={14} /> Word (DOCX)
                            </a>
                            <a
                              href={`/api/session/${item.id}/export/notes.md`}
                              download
                              className="dropdown-item"
                            >
                              <NotesIcon size={14} /> Markdown (.md)
                            </a>
                            <a
                              href={`/api/session/${item.id}/export/transcript.txt`}
                              download
                              className="dropdown-item"
                            >
                              <TranscriptIcon size={14} /> Transcript (.txt)
                            </a>
                          </div>
                        </details>

                        <button
                          className="btn-action-icon danger"
                          onClick={(e) => handleDelete(item, e)}
                          disabled={isBusy}
                          title="Delete lecture"
                        >
                          {isBusy ? <SpinnerIcon size={15} /> : <TrashIcon size={15} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {shareItem && (
        <ShareDialog
          sessionId={shareItem.id}
          title={shareItem.title}
          onClose={() => setShareItem(null)}
        />
      )}
    </div>
  )
}
