/**
 * LectureMind AI - Modern SaaS Application Shell & Workspace.
 *
 * Provides Sidebar navigation (Dashboard, My Lectures, AI Chat, Settings),
 * real-time audio recording, YouTube import, direct audio file upload,
 * automatic transcription, structured academic notes, interactive study suite
 * (flashcards & quizzes), context-aware AI Q&A, and PDF export.
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { v4 as uuidv4 } from 'uuid'

import Sidebar from './components/Sidebar'
import Dashboard from './components/Dashboard'
import MyLectures from './components/MyLectures'
import GlobalAIChat from './components/GlobalAIChat'
import StudySuite from './components/StudySuite'
import NotesPane from './components/NotesPane'
import TranscriptPane from './components/TranscriptPane'
import ChatPane from './components/ChatPane'
import FileUpload from './components/FileUpload'
import RecordingControls from './components/RecordingControls'
import SettingsPanel from './components/SettingsPanel'
import YouTubeImportDialog from './components/YouTubeImportDialog'
import AudioUploadDialog from './components/AudioUploadDialog'
import LectureDetailsDialog from './components/LectureDetailsDialog'
import NewLectureDialog from './components/NewLectureDialog'
import Login from './components/Login'
import ResetPassword from './components/ResetPassword'

import {
  MicIcon,
  NotesIcon,
  TranscriptIcon,
  QuizIcon,
  ChatIcon,
  UploadIcon,
  GearIcon,
  PlusIcon,
  PdfIcon,
  EditIcon,
  HelpIcon,
  ArrowLeftIcon,
  PlayIcon,
  PauseIcon,
} from './components/Icons'


import useAuth from './hooks/useAuth'
import useTheme from './hooks/useTheme'
import useWebSocket from './hooks/useWebSocket'
import { useDialog } from './components/Dialog'
import './App.css'

const canCaptureTab = typeof navigator.mediaDevices?.getDisplayMedia === 'function'

function LectureMindApp({ user, onLogout, onUserChange }) {
  const dialog = useDialog()
  const { theme, toggleTheme } = useTheme()

  // Main navigation view
  const [activeView, setActiveView] = useState('dashboard') // 'dashboard' | 'lectures' | 'chat' | 'workspace'
  const [workspaceTab, setWorkspaceTab] = useState('notes') // 'notes' | 'study' | 'transcript' | 'chat' | 'slides'

  // Modals state
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [newLectureOpen, setNewLectureOpen] = useState(false)
  const [youtubeOpen, setYoutubeOpen] = useState(false)
  const [audioUploadOpen, setAudioUploadOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)

  // Current active lecture session
  const [sessionId, setSessionId] = useState(() => uuidv4())
  const [title, setTitle] = useState('')
  const [viewingPast, setViewingPast] = useState(false)
  const [viewerReadOnly, setViewerReadOnly] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [transcript, setTranscript] = useState([])
  const [notes, setNotes] = useState('')
  const [notesVersion, setNotesVersion] = useState(0)
  const [noteFormat, setNoteFormat] = useState('academic')
  const [status, setStatus] = useState('Ready')
  const [vocabulary, setVocabulary] = useState('')
  const [notesFocus, setNotesFocus] = useState('')
  const [isPaused, setIsPaused] = useState(false)
  const isPausedRef = useRef(false)
  const [saveStorage, setSaveStorage] = useState(false)
  const [micMuted, setMicMuted] = useState(false)
  const [lectureCount, setLectureCount] = useState(0)

  // Audio capture & wake-lock
  const wakeLockRef = useRef(null)
  const [audioDevices, setAudioDevices] = useState([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [captureTabAudio, setCaptureTabAudio] = useState(false)
  const tabAudioActiveRef = useRef(false)
  const isConnectedRef = useRef(false)
  const isRecordingRef = useRef(false)
  isRecordingRef.current = isRecording

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const audioContextRef = useRef(null)
  const micTrackRef = useRef(null)
  const [micState, setMicState] = useState('unknown')
  const [noAudio, setNoAudio] = useState(false)
  const meterRef = useRef(null)
  const isInstalledApp = window.matchMedia?.('(display-mode: standalone)').matches

  // Refresh lecture count
  const refreshLectureCount = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions')
      if (res.ok) {
        const data = await res.json()
        setLectureCount(data?.length || 0)
      }
    } catch (_) {}
  }, [])

  useEffect(() => {
    refreshLectureCount()
  }, [refreshLectureCount])

  // Screen Wake Lock
  const acquireWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator) || wakeLockRef.current) return
    try {
      wakeLockRef.current = await navigator.wakeLock.request('screen')
      wakeLockRef.current.addEventListener('release', () => {
        wakeLockRef.current = null
      })
    } catch (_) {}
  }, [])

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release().catch(() => {})
    wakeLockRef.current = null
  }, [])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && isRecordingRef.current) acquireWakeLock()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [acquireWakeLock])

  // Audio device management
  const loadDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const inputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId)
      setAudioDevices(inputs)
      setSelectedDeviceId((prev) =>
        prev && inputs.some((d) => d.deviceId === prev) ? prev : inputs[0]?.deviceId || ''
      )
      if (inputs.some((d) => d.label)) setMicState('granted')
    } catch (_) {}
  }, [])

  useEffect(() => {
    loadDevices()
    navigator.mediaDevices?.addEventListener('devicechange', loadDevices)
    navigator.permissions
      ?.query({ name: 'microphone' })
      .then((p) => {
        const apply = () =>
          setMicState(p.state === 'granted' ? 'granted' : p.state === 'denied' ? 'denied' : 'unknown')
        apply()
        p.onchange = apply
      })
      .catch(() => {})
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', loadDevices)
    }
  }, [loadDevices])

  // Level meter
  const SILENCE_SECONDS = 15
  const stopLevelMeter = useCallback(() => {
    const m = meterRef.current
    if (!m) return
    clearInterval(m.timer)
    m.ctx.close().catch(() => {})
    meterRef.current = null
    setNoAudio(false)
  }, [])

  const startLevelMeter = useCallback(
    (stream) => {
      stopLevelMeter()
      try {
        const ctx = new AudioContext()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 2048
        ctx.createMediaStreamSource(stream).connect(analyser)
        const buf = new Float32Array(analyser.fftSize)
        let silentFor = 0
        const timer = setInterval(() => {
          analyser.getFloatTimeDomainData(buf)
          let sum = 0
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
          const rms = Math.sqrt(sum / buf.length)
          if (
            isPausedRef.current ||
            (micTrackRef.current && !micTrackRef.current.enabled && !tabAudioActiveRef.current)
          ) {
            silentFor = 0
            setNoAudio(false)
            return
          }
          silentFor = rms < 0.0005 ? silentFor + 1 : 0
          setNoAudio(silentFor >= SILENCE_SECONDS)
        }, 1000)
        meterRef.current = { ctx, timer }
      } catch (_) {}
    },
    [stopLevelMeter]
  )

  const enableMicrophone = useCallback(async () => {
    try {
      const temp = await navigator.mediaDevices.getUserMedia({ audio: true })
      temp.getTracks().forEach((t) => t.stop())
      setMicState('granted')
      await loadDevices()
      setStatus('Microphone ready')
    } catch (error) {
      setMicState(error?.name === 'NotAllowedError' ? 'denied' : micState)
    }
  }, [loadDevices, micState])

  // WebSocket messages handling
  const handleMessage = useCallback((message) => {
    if (message.type === 'transcript_delta') {
      const entry = {
        id: message.segment_id,
        text: message.text,
        chunk: message.chunk,
        tsStart: message.ts_start,
        tsEnd: message.ts_end,
      }
      setTranscript((prev) => {
        const next = [...prev, entry]
        next.sort((a, b) => a.chunk - b.chunk || a.tsStart - b.tsStart)
        return next
      })
    } else if (message.type === 'notes_update') {
      setNotes(message.notes_md)
      setNotesVersion(message.version)
    } else if (message.type === 'status') {
      setStatus(message.message)
    }
  }, [])

  const { isConnected, sendAudioChunk, sendControl } = useWebSocket(
    sessionId,
    handleMessage,
    (statusText) => setStatus(statusText)
  )
  isConnectedRef.current = isConnected

  // Start recording
  const startRecording = async () => {
    if (viewingPast) {
      startNewLecture()
    }
    try {
      setStatus('Accessing audio hardware...')
      let combinedStream

      if (captureTabAudio && canCaptureTab) {
        let tabStream
        try {
          tabStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          })
          tabStream.getVideoTracks().forEach((t) => t.stop())
        } catch (_) {
          setStatus('Tab audio was cancelled.')
          return
        }

        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })

        const audioCtx = new AudioContext()
        audioContextRef.current = audioCtx
        const dest = audioCtx.createMediaStreamDestination()
        audioCtx.createMediaStreamSource(micStream).connect(dest)
        audioCtx.createMediaStreamSource(tabStream).connect(dest)

        micTrackRef.current = micStream.getAudioTracks()[0]
        streamRef.current = { mic: micStream, tab: tabStream }
        combinedStream = dest.stream
        tabAudioActiveRef.current = true
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        micTrackRef.current = stream.getAudioTracks()[0]
        streamRef.current = stream
        combinedStream = stream
      }

      await enableMicrophone()
      startLevelMeter(combinedStream)

      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type)
      )

      const recorder = new MediaRecorder(combinedStream, mimeType ? { mimeType } : undefined)
      mediaRecorderRef.current = recorder

      sendControl('start', {
        title: title || undefined,
        vocabulary: vocabulary || undefined,
        notes_focus: notesFocus || undefined,
        save_storage: !saveStorage,
      })

      let chunkIndex = 0
      recorder.ondataavailable = async (e) => {
        if (e.data.size > 0 && isConnectedRef.current && !isPausedRef.current) {
          const buffer = await e.data.arrayBuffer()
          sendAudioChunk(buffer, chunkIndex++)
        }
      }

      recorder.start(5000)
      setIsRecording(true)
      setIsPaused(false)
      isPausedRef.current = false
      setStatus('Recording live lecture...')
      acquireWakeLock()
      setActiveView('workspace')
    } catch (err) {
      setStatus(`Recording failed: ${err.message}`)
    }
  }

  // Stop recording
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      sendControl('stop')
      setIsRecording(false)
      setIsPaused(false)
      isPausedRef.current = false
      stopLevelMeter()
      releaseWakeLock()

      if (streamRef.current) {
        if (streamRef.current.mic) {
          streamRef.current.mic.getTracks().forEach((t) => t.stop())
          streamRef.current.tab?.getTracks().forEach((t) => t.stop())
        } else {
          streamRef.current.getTracks().forEach((t) => t.stop())
        }
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {})
      }
      setStatus('Lecture recording finalized')
      refreshLectureCount()
    }
  }

  // Pause / Resume
  const pauseRecording = () => {
    if (!isRecording || isPaused) return
    isPausedRef.current = true
    setIsPaused(true)
    sendControl('pause')
    setStatus('Recording paused')
  }

  const resumeRecording = () => {
    if (!isRecording || !isPaused) return
    isPausedRef.current = false
    setIsPaused(false)
    sendControl('resume')
    setStatus('Recording live lecture...')
  }

  const toggleMicMute = () => {
    if (!micTrackRef.current) return
    const nextState = !micTrackRef.current.enabled
    micTrackRef.current.enabled = nextState
    setMicMuted(!nextState)
  }

  // Open a past lecture from history or dashboard
  const openPastLecture = useCallback(
    async (id) => {
      if (isRecording) return
      setSessionId(id)
      setViewingPast(true)
      setTitle('')
      setTranscript([])
      setNotes('')
      setNotesVersion(0)
      setStatus('Loading lecture...')
      setActiveView('workspace')

      try {
        const [t, n, d] = await Promise.all([
          fetch(`/api/session/${id}/transcript`),
          fetch(`/api/session/${id}/notes`),
          fetch(`/api/session/${id}`),
        ])

        if (d.ok) {
          const details = await d.json()
          setTitle(details.title || '')
          setVocabulary(details.vocabulary || '')
          setNotesFocus(details.notes_focus || '')
          setNoteFormat(details.note_format || 'academic')
          setViewerReadOnly(details.can_edit === false)
        }
        if (t.ok) {
          const data = await t.json()
          if (data.text) setTranscript([{ id: `${id}-full`, text: data.text }])
        }
        if (n.ok) {
          const data = await n.json()
          setNotes(data.notes_md || '')
          setNotesVersion(data.version || 0)
        }
        setStatus('Lecture loaded')
      } catch (err) {
        setStatus(`Error loading lecture: ${err.message}`)
      }
    },
    [isRecording]
  )

  // Start fresh lecture
  const startNewLecture = useCallback(() => {
    if (isRecording) return
    setSessionId(uuidv4())
    setViewingPast(false)
    setViewerReadOnly(false)
    setTitle('')
    setVocabulary('')
    setNotesFocus('')
    setTranscript([])
    setNotes('')
    setNotesVersion(0)
    setNoteFormat('academic')
    setStatus('Ready')
    setActiveView('workspace')
    setWorkspaceTab('notes')
  }, [isRecording])

  // Save metadata
  const saveDetails = useCallback(
    async ({ vocabulary: terms, notes_focus }) => {
      const response = await fetch(`/api/session/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vocabulary: terms, notes_focus }),
      })
      if (response.ok) {
        setVocabulary(terms || '')
        setNotesFocus(notes_focus || '')
      }
    },
    [sessionId]
  )

  const handleTitleChange = async (newTitle) => {
    setTitle(newTitle)
    if (viewingPast) {
      await fetch(`/api/session/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      })
    }
  }

  return (
    <div className="app-shell" data-theme={theme}>
      {/* ── Left Sidebar ───────────────────────────────────── */}
      <Sidebar
        activeTab={activeView}
        onSelectTab={(tab) => {
          if (tab === 'settings') {
            setSettingsOpen(true)
          } else {
            setActiveView(tab)
          }
        }}
        onNewLecture={() => setNewLectureOpen(true)}
        user={user}
        onLogout={onLogout}
        theme={theme}
        onToggleTheme={toggleTheme}
        lectureCount={lectureCount}
      />

      {/* ── Main Viewport ──────────────────────────────────── */}
      <main className="app-main-viewport">
        {activeView === 'dashboard' && (
          <Dashboard
            user={user}
            onStartRecording={() => {
              startNewLecture()
              setActiveView('workspace')
            }}
            onOpenUpload={() => setAudioUploadOpen(true)}
            onOpenYouTube={() => setYoutubeOpen(true)}
            onOpenLecture={(id) => openPastLecture(id)}
            onViewAllLectures={() => setActiveView('lectures')}
          />
        )}

        {activeView === 'lectures' && (
          <MyLectures
            user={user}
            onOpenLecture={(id) => openPastLecture(id)}
            onNewLecture={() => setNewLectureOpen(true)}
          />
        )}

        {activeView === 'chat' && (
          <GlobalAIChat
            initialSessionId={sessionId}
            onSelectSession={(id) => setSessionId(id)}
          />
        )}

        {activeView === 'workspace' && (
          <div className="workspace-container">
            {/* ── Workspace App Bar ────────────────────────────── */}
            <header className="workspace-header">
              <div className="workspace-title-box">
                <button
                  type="button"
                  className="btn-back-lectures"
                  onClick={() => setActiveView('lectures')}
                  title="Back to My Lectures"
                >
                  <ArrowLeftIcon size={16} />
                  <span>Lectures</span>
                </button>
                <input
                  type="text"
                  className="lecture-title-input"
                  placeholder="Lecture Title (e.g. CS50: Lecture 1 - Algorithms)"
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  disabled={viewerReadOnly}
                />
                <span className="status-pill">{status}</span>
              </div>

              <div className="workspace-header-actions">
                {notes && (
                  <a
                    className="btn-header-pdf"
                    href={`/api/session/${sessionId}/export/pdf`}
                    download
                    title="Export lecture notes as PDF"
                  >
                    <PdfIcon size={16} />
                    <span>Export PDF</span>
                  </a>
                )}

                <button
                  type="button"
                  className="btn-header-meta"
                  onClick={() => setDetailsOpen(true)}
                  title="Lecture spelling hints & focus"
                >
                  <EditIcon size={16} />
                  <span>Focus &amp; Hints</span>
                </button>
              </div>
            </header>

            {/* ── Live Recording Toolbar (Only when active/new recording) ── */}
            {!viewingPast && (
              <div className="workspace-recording-bar">
                <div className="rec-bar-left">
                  <span className={`rec-live-indicator ${isRecording ? (isPaused ? 'paused' : 'active') : 'idle'}`}>
                    <span className="rec-pulse-dot" />
                    <span>{isRecording ? (isPaused ? 'Recording Paused' : 'Live Recording...') : 'Microphone Ready'}</span>
                  </span>
                </div>

                <div className="rec-bar-right">
                  <div className="rec-source-controls">
                    {micState === 'granted' && audioDevices.length > 0 ? (
                      <div className="rec-select-wrapper">
                        <MicIcon size={14} />
                        <select
                          className="device-select-compact"
                          value={selectedDeviceId}
                          onChange={(e) => setSelectedDeviceId(e.target.value)}
                          disabled={isRecording}
                          title="Microphone input"
                        >
                          {audioDevices.map((d) => (
                            <option key={d.deviceId} value={d.deviceId}>
                              {d.label || `Mic (${d.deviceId.slice(0, 8)})`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-enable-mic"
                        onClick={enableMicrophone}
                        disabled={isRecording}
                      >
                        <MicIcon size={14} />
                        <span>Enable Mic</span>
                      </button>
                    )}

                    {canCaptureTab && (
                      <label className="switch-compact" title="Include Zoom / browser tab audio">
                        <input
                          type="checkbox"
                          checked={captureTabAudio}
                          onChange={(e) => setCaptureTabAudio(e.target.checked)}
                          disabled={isRecording}
                        />
                        <span>Tab Audio</span>
                      </label>
                    )}
                  </div>

                  <div className="rec-buttons-wrapper">
                    {!isRecording ? (
                      <button
                        type="button"
                        className="btn-record-main start"
                        onClick={startRecording}
                        disabled={user.is_demo}
                      >
                        <span className="record-red-dot" />
                        <span>{hasTranscript ? 'Resume Recording' : 'Start Recording'}</span>
                      </button>
                    ) : (
                      <>
                        {isPaused ? (
                          <button
                            type="button"
                            className="btn-record-main resume"
                            onClick={resumeRecording}
                          >
                            <PlayIcon size={14} />
                            <span>Resume</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-record-main pause"
                            onClick={pauseRecording}
                          >
                            <PauseIcon size={14} />
                            <span>Pause</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-record-main stop"
                          onClick={stopRecording}
                        >
                          <span className="record-stop-square" />
                          <span>Stop Recording</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── Workspace Tabs Bar ───────────────────────────── */}
            <div className="workspace-tabs-bar">
              <div className="workspace-tabs">
                <button
                  className={`ws-tab-btn ${workspaceTab === 'notes' ? 'active' : ''}`}
                  onClick={() => setWorkspaceTab('notes')}
                >
                  <NotesIcon size={16} />
                  <span>AI Notes</span>
                  {notesVersion > 0 && <span className="tab-pill">v{notesVersion}</span>}
                </button>
                <button
                  className={`ws-tab-btn ${workspaceTab === 'study' ? 'active' : ''}`}
                  onClick={() => setWorkspaceTab('study')}
                >
                  <QuizIcon size={16} />
                  <span>Study Suite (Cards &amp; Quizzes)</span>
                </button>
                <button
                  className={`ws-tab-btn ${workspaceTab === 'transcript' ? 'active' : ''}`}
                  onClick={() => setWorkspaceTab('transcript')}
                >
                  <TranscriptIcon size={16} />
                  <span>Transcript</span>
                  {transcript.length > 0 && (
                    <span className="tab-pill">{transcript.length}</span>
                  )}
                </button>
                <button
                  className={`ws-tab-btn ${workspaceTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setWorkspaceTab('chat')}
                >
                  <ChatIcon size={16} />
                  <span>Lecture Q&amp;A</span>
                </button>
                <button
                  className={`ws-tab-btn ${workspaceTab === 'slides' ? 'active' : ''}`}
                  onClick={() => setWorkspaceTab('slides')}
                >
                  <UploadIcon size={16} />
                  <span>Slide Attachments</span>
                </button>
              </div>
            </div>


            {/* ── Workspace Body ───────────────────────────────── */}
            <div className="workspace-body">
              {workspaceTab === 'notes' && (
                <NotesPane
                  notes={notes}
                  version={notesVersion}
                  sessionId={sessionId}
                  isRecording={isRecording}
                  readOnly={user.is_demo || viewerReadOnly}
                  noteFormat={noteFormat}
                  onNotesChange={(md, v) => {
                    setNotes(md)
                    setNotesVersion(v)
                  }}
                />
              )}

              {workspaceTab === 'study' && (
                <StudySuite
                  sessionId={sessionId}
                  hasContent={Boolean(notes || transcript.length > 0)}
                />
              )}

              {workspaceTab === 'transcript' && (
                <TranscriptPane transcript={transcript} />
              )}

              {workspaceTab === 'chat' && (
                <ChatPane
                  sessionId={sessionId}
                  readOnly={user.is_demo}
                />
              )}

              {workspaceTab === 'slides' && (
                <FileUpload sessionId={sessionId} />
              )}
            </div>
          </div>
        )}
      </main>

      {/* ── Dialog Modals ──────────────────────────────────── */}
      <YouTubeImportDialog
        isOpen={youtubeOpen}
        onClose={() => setYoutubeOpen(false)}
        onImportSuccess={(data) => {
          openPastLecture(data.session_id)
        }}
      />

      <AudioUploadDialog
        isOpen={audioUploadOpen}
        onClose={() => setAudioUploadOpen(false)}
        onUploadSuccess={(data) => {
          openPastLecture(data.session_id)
        }}
      />

      <NewLectureDialog
        isOpen={newLectureOpen}
        onClose={() => setNewLectureOpen(false)}
        onStartLive={() => {
          startNewLecture()
          setActiveView('workspace')
        }}
        onOpenUpload={() => {
          setAudioUploadOpen(true)
        }}
        onOpenYouTube={() => {
          setYoutubeOpen(true)
        }}
      />

      <SettingsPanel
        user={user}
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onUserChange={onUserChange}
        onLogout={onLogout}
      />

      <LectureDetailsDialog
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        title={title}
        vocabulary={vocabulary}
        notesFocus={notesFocus}
        onSave={saveDetails}
      />
    </div>
  )
}

const resetToken =
  window.location.pathname === '/reset-password'
    ? new URLSearchParams(window.location.search).get('token')
    : null

export default function App() {
  const { user, login, register, demo, logout, refresh } = useAuth()

  if (resetToken) {
    return (
      <ResetPassword
        token={resetToken}
        onDone={() => {
          window.history.replaceState(null, '', '/')
          window.location.reload()
        }}
      />
    )
  }

  if (user === undefined) return null
  if (user === null) return <Login onLogin={login} onRegister={register} onDemo={demo} />

  return <LectureMindApp user={user} onLogout={logout} onUserChange={refresh} />
}
