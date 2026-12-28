import React, { useState, useEffect } from 'react'
import {
  MicIcon,
  AudioIcon,
  YouTubeIcon,
  SparklesIcon,
  LibraryIcon,
  QuizIcon,
  PdfIcon,
  ChevronRightIcon,
  SpinnerIcon,
  PlusIcon,
} from './Icons'

export default function Dashboard({
  user,
  onStartRecording,
  onOpenUpload,
  onOpenYouTube,
  onOpenLecture,
  onViewAllLectures,
}) {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [usage, setUsage] = useState(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch('/api/sessions').then((r) => (r.ok ? r.json() : [])),
      fetch('/api/sessions/usage').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([sessionList, usageData]) => {
        if (!cancelled) {
          setSessions(sessionList || [])
          setUsage(usageData)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const recentSessions = sessions.slice(0, 4)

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
      })
    } catch (_) {
      return ''
    }
  }

  return (
    <div className="dashboard-container">
      {/* ── Welcome Banner ─────────────────────────────────── */}
      <div className="dashboard-banner">
        <div className="banner-content">
          <h1>Welcome to LectureMind AI</h1>
          <p>
            Your intelligent lecture companion. Record live audio, import YouTube videos,
            or upload lecture files to generate comprehensive notes, flashcards, and quizzes.
          </p>
          <div className="banner-buttons">
            <button className="btn-banner-primary" onClick={onStartRecording}>
              <MicIcon size={18} />
              <span>Record Live Lecture</span>
            </button>
            <button className="btn-banner-secondary" onClick={onOpenYouTube}>
              <YouTubeIcon size={18} />
              <span>Import YouTube</span>
            </button>
            <button className="btn-banner-secondary" onClick={onOpenUpload}>
              <AudioIcon size={18} />
              <span>Upload Audio</span>
            </button>
          </div>
        </div>
        <div className="banner-badge-decoration">
          <SparklesIcon size={56} />
        </div>
      </div>

      {/* ── Usage Statistics ───────────────────────────────── */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper blue">
            <LibraryIcon size={20} />
          </div>
          <div className="stat-details">
            <span className="stat-value">{sessions.length}</span>
            <span className="stat-label">Total Lectures</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper teal">
            <SparklesIcon size={20} />
          </div>
          <div className="stat-details">
            <span className="stat-value">
              {sessions.reduce((acc, s) => acc + (s.notes_version || 0), 0)}
            </span>
            <span className="stat-label">AI Notes Generated</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper purple">
            <QuizIcon size={20} />
          </div>
          <div className="stat-details">
            <span className="stat-value">
              {sessions.reduce((acc, s) => acc + (s.segment_count ? 1 : 0), 0)}
            </span>
            <span className="stat-label">Transcribed Lectures</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper orange">
            <AudioIcon size={20} />
          </div>
          <div className="stat-details">
            <span className="stat-value">
              {usage?.used_bytes ? `${Math.round(usage.used_bytes / 1048576)} MB` : '0 MB'}
            </span>
            <span className="stat-label">Audio Storage</span>
          </div>
        </div>
      </div>

      {/* ── Quick Actions Grid ─────────────────────────────── */}
      <div className="section-header">
        <h2>Quick Actions</h2>
      </div>

      <div className="quick-actions-grid">
        <div className="action-card" onClick={onStartRecording}>
          <div className="action-icon mic">
            <MicIcon size={22} />
          </div>
          <div className="action-info">
            <h3>Live Lecture Recording</h3>
            <p>Capture microphone audio with optional browser tab or Zoom sound in real-time.</p>
          </div>
          <span className="action-arrow">
            <ChevronRightIcon size={18} />
          </span>
        </div>

        <div className="action-card" onClick={onOpenYouTube}>
          <div className="action-icon youtube">
            <YouTubeIcon size={22} />
          </div>
          <div className="action-info">
            <h3>Import YouTube Video</h3>
            <p>Paste a YouTube lecture link to extract speech transcript and produce notes instantly.</p>
          </div>
          <span className="action-arrow">
            <ChevronRightIcon size={18} />
          </span>
        </div>

        <div className="action-card" onClick={onOpenUpload}>
          <div className="action-icon audio">
            <AudioIcon size={22} />
          </div>
          <div className="action-info">
            <h3>Upload Audio File</h3>
            <p>Upload an MP3, WAV, M4A, or WebM lecture audio recording for transcription.</p>
          </div>
          <span className="action-arrow">
            <ChevronRightIcon size={18} />
          </span>
        </div>

        <div
          className="action-card"
          onClick={() => {
            if (sessions.length > 0) onOpenLecture(sessions[0].id)
            else onStartRecording()
          }}
        >
          <div className="action-icon study">
            <QuizIcon size={22} />
          </div>
          <div className="action-info">
            <h3>Practice Quizzes & Cards</h3>
            <p>Test your knowledge with AI-generated multiple choice questions and flashcards.</p>
          </div>
          <span className="action-arrow">
            <ChevronRightIcon size={18} />
          </span>
        </div>
      </div>

      {/* ── Recent Lectures ────────────────────────────────── */}
      <div className="section-header">
        <h2>Recent Lectures</h2>
        {sessions.length > 4 && (
          <button className="btn-view-all" onClick={onViewAllLectures}>
            <span>View All ({sessions.length})</span>
            <ChevronRightIcon size={14} />
          </button>
        )}
      </div>

      {loading ? (
        <div className="loading-box">
          <SpinnerIcon size={24} />
          <p>Loading your lecture library...</p>
        </div>
      ) : recentSessions.length === 0 ? (
        <div className="empty-lecture-box">
          <LibraryIcon size={36} />
          <h3>No lectures recorded yet</h3>
          <p>Get started by recording a live lecture, uploading an audio file, or importing from YouTube.</p>
          <button className="btn-primary" onClick={onStartRecording}>
            <PlusIcon size={16} />
            <span>Record Your First Lecture</span>
          </button>
        </div>
      ) : (
        <div className="recent-lectures-grid">
          {recentSessions.map((session) => (
            <div
              key={session.id}
              className="lecture-card"
              onClick={() => onOpenLecture(session.id)}
            >
              <div className="lecture-card-header">
                <span className={`source-tag ${session.source_type || 'recording'}`}>
                  {session.source_type === 'youtube'
                    ? 'YouTube'
                    : session.source_type === 'upload'
                    ? 'Audio Upload'
                    : 'Live Recording'}
                </span>
                <span className="lecture-date">{formatDate(session.created_at)}</span>
              </div>

              <h4 className="lecture-card-title">{session.title || 'Untitled Lecture'}</h4>

              <div className="lecture-card-meta">
                <span>⏱️ {formatDuration(session.duration_seconds)}</span>
                <span>📝 {session.segment_count || 0} segments</span>
                {session.notes_version > 0 && <span>✨ v{session.notes_version}</span>}
              </div>

              <div className="lecture-card-footer">
                <button
                  className="btn-card-action"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenLecture(session.id)
                  }}
                >
                  Open Workspace
                </button>
                <a
                  className="btn-card-pdf"
                  href={`/api/session/${session.id}/export/pdf`}
                  download
                  onClick={(e) => e.stopPropagation()}
                  title="Export notes as PDF"
                >
                  <PdfIcon size={14} />
                  <span>PDF</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
