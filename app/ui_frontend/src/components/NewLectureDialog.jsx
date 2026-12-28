import React from 'react'
import {
  MicIcon,
  AudioIcon,
  YouTubeIcon,
  CloseIcon,
  SparklesIcon,
} from './Icons'

export default function NewLectureDialog({
  isOpen,
  onClose,
  onStartLive,
  onOpenUpload,
  onOpenYouTube,
}) {
  if (!isOpen) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card new-lecture-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon sparkles">
              <SparklesIcon size={20} />
            </span>
            <h3>Start New Lecture</h3>
          </div>
          <button className="btn-close" onClick={onClose} title="Close dialog">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="new-lecture-body">
          <p className="modal-desc">
            Choose how you would like to bring your lecture content into LectureMind AI:
          </p>

          <div className="new-lecture-options-grid">
            <button
              className="new-lecture-card"
              onClick={() => {
                onClose()
                onStartLive()
              }}
            >
              <div className="card-icon-box live">
                <MicIcon size={24} />
              </div>
              <div className="card-info">
                <h4>Live Recording</h4>
                <p>Record your microphone or tab audio in real-time with live transcription.</p>
              </div>
            </button>

            <button
              className="new-lecture-card"
              onClick={() => {
                onClose()
                onOpenUpload()
              }}
            >
              <div className="card-icon-box audio">
                <AudioIcon size={24} />
              </div>
              <div className="card-info">
                <h4>Upload Audio File</h4>
                <p>Upload pre-recorded MP3, WAV, M4A, or WebM audio from class or seminars.</p>
              </div>
            </button>

            <button
              className="new-lecture-card"
              onClick={() => {
                onClose()
                onOpenYouTube()
              }}
            >
              <div className="card-icon-box youtube">
                <YouTubeIcon size={24} />
              </div>
              <div className="card-info">
                <h4>Import YouTube Video</h4>
                <p>Paste any YouTube lecture link to auto-extract transcript and notes.</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
