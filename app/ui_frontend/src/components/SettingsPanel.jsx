import React, { useState, useEffect, useCallback } from 'react'
import useTheme from '../hooks/useTheme'
import {
  GearIcon,
  CloseIcon,
  CheckIcon,
  AlertIcon,
  KeyIcon,
  MonitorIcon,
  SunIcon,
  MoonIcon,
  SparklesIcon,
  SpinnerIcon,
} from './Icons'
import UsersSection from './UsersSection'
import PasswordSection from './PasswordSection'
import DriveSection from './DriveSection'

const GEMINI_MODELS = [
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Fastest, Recommended)' },
  { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash (Balanced)' },
  { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro (In-depth Reasoning)' },
]

const GROQ_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (Recommended)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Ultra-fast)' },
  { id: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B (32k context)' },
]

const WHISPER_LANGUAGES = [
  { id: 'auto', label: 'Auto-detect' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
  { id: 'pt', label: 'Portuguese' },
  { id: 'zh', label: 'Chinese' },
  { id: 'ja', label: 'Japanese' },
  { id: 'ko', label: 'Korean' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ar', label: 'Arabic' },
  { id: 'ru', label: 'Russian' },
]

const THEME_OPTIONS = [
  { id: 'system', label: 'System', icon: <MonitorIcon size={20} /> },
  { id: 'light', label: 'Light', icon: <SunIcon size={20} /> },
  { id: 'dark', label: 'Dark', icon: <MoonIcon size={20} /> },
]

function ProviderKey({
  label,
  keyMasked,
  keyInput,
  onKeyInput,
  onSaveKey,
  onClearKey,
  test,
  onTest,
  saving,
  help,
}) {
  return (
    <div className="provider-key-box">
      <label className="settings-field">
        <span>{label} API Key</span>
        <input
          type="password"
          placeholder={keyMasked ? `Saved (${keyMasked}) — enter to replace` : 'Paste API key...'}
          value={keyInput}
          onChange={(e) => onKeyInput(e.target.value)}
          autoComplete="off"
        />
      </label>
      <p className="settings-note">{help}</p>
      <div className="settings-actions">
        <button
          className="btn-primary"
          disabled={saving || !keyInput.trim()}
          onClick={onSaveKey}
        >
          Save {label} Key
        </button>
        {keyMasked && (
          <button className="btn-secondary" disabled={saving} onClick={onClearKey}>
            Clear Key
          </button>
        )}
        {keyMasked && (
          <button
            className="btn-secondary"
            disabled={saving || test?.pending}
            onClick={onTest}
          >
            {test?.pending ? 'Testing...' : 'Test Connection'}
          </button>
        )}
      </div>
      {test && !test.pending && (
        <p className={test.ok ? 'settings-inline-ok' : 'settings-inline-error'}>
          {test.detail}
        </p>
      )}
    </div>
  )
}

export default function SettingsPanel({
  user,
  isOpen,
  onClose,
  onUserChange,
  onLogout,
}) {
  const isAdmin = user?.is_admin
  const isDemo = Boolean(user?.is_demo)
  const [internalOpen, setInternalOpen] = useState(false)
  const open = isOpen !== undefined ? isOpen : internalOpen
  const setOpen = onClose ? (val) => (!val ? onClose() : null) : setInternalOpen

  const [activeTab, setActiveTab] = useState('ai') // 'ai' | 'notes' | 'appearance' | 'account'
  const [settings, setSettings] = useState(null)
  const [draft, setDraft] = useState({})
  const [providerKeys, setProviderKeys] = useState({ gemini: '', groq: '' })
  const [providerTest, setProviderTest] = useState({})
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)
  const { theme, setTheme } = useTheme()

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/settings')
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      setSettings(data)
      setDraft({
        text_provider: data.text_provider || 'gemini',
        gemini_model: data.gemini_model || 'gemini-2.0-flash',
        groq_model: data.groq_model || 'llama-3.3-70b-versatile',
        default_note_format: data.default_note_format || 'academic',
        custom_system_prompt: data.custom_system_prompt || '',
        whisper_language: data.whisper_language || 'en',
        whisper_vocabulary: data.whisper_vocabulary || '',
        registration_open: data.registration_open,
        registration_approval: data.registration_approval,
        storage_quota_mb: data.storage_quota_mb,
      })
      setError(null)
    } catch (err) {
      setError(`Could not load settings: ${err.message}`)
    }
  }, [])

  useEffect(() => {
    if (open) load()
  }, [open, load])

  const save = async (patch, successMsg = 'Settings saved.') => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`)
      setSettings(data)
      setMessage(successMsg)
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setSaving(false)
    }
  }

  const testProvider = async (name) => {
    setProviderTest((prev) => ({ ...prev, [name]: { pending: true } }))
    try {
      const res = await fetch(`/api/settings/test-provider/${name}`, { method: 'POST' })
      const data = await res.json()
      setProviderTest((prev) => ({ ...prev, [name]: { pending: false, ...data } }))
    } catch (err) {
      setProviderTest((prev) => ({
        ...prev,
        [name]: { pending: false, ok: false, detail: err.message },
      }))
    }
  }

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal-card settings-dialog-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon">
              <GearIcon size={20} />
            </span>
            <h3>LectureMind AI Settings</h3>
          </div>
          <button className="btn-close" onClick={() => setOpen(false)}>
            <CloseIcon size={16} />
          </button>
        </div>

        {/* ── Settings Subnav ────────────────────────────────── */}
        <div className="settings-nav-tabs">
          <button
            className={`settings-nav-tab ${activeTab === 'ai' ? 'active' : ''}`}
            onClick={() => setActiveTab('ai')}
          >
            <SparklesIcon size={16} />
            <span>AI Providers</span>
          </button>
          <button
            className={`settings-nav-tab ${activeTab === 'notes' ? 'active' : ''}`}
            onClick={() => setActiveTab('notes')}
          >
            <span>Notes & Study</span>
          </button>
          <button
            className={`settings-nav-tab ${activeTab === 'appearance' ? 'active' : ''}`}
            onClick={() => setActiveTab('appearance')}
          >
            <SunIcon size={16} />
            <span>Appearance</span>
          </button>
          <button
            className={`settings-nav-tab ${activeTab === 'account' ? 'active' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            <span>Account</span>
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}
        {message && <div className="modal-success">{message}</div>}

        <div className="settings-body-scroll">
          {activeTab === 'ai' && (
            <div className="settings-section">
              <h4>Supported AI Providers</h4>
              <p className="settings-note">
                LectureMind AI supports <strong>Google Gemini API</strong> (primary) and{' '}
                <strong>Groq API</strong> (alternative fast inference & cloud whisper).
              </p>

              <label className="settings-field">
                <span>Active Text & Study Provider</span>
                <select
                  value={draft.text_provider}
                  onChange={async (e) => {
                    const val = e.target.value
                    setDraft({ ...draft, text_provider: val })
                    await save({ text_provider: val }, `Switched provider to ${val.toUpperCase()}`)
                  }}
                >
                  <option value="gemini">Google Gemini API (Primary)</option>
                  <option value="groq">Groq API (Alternative / Ultra-fast)</option>
                </select>
              </label>

              <div className="provider-block">
                <h5>1. Google Gemini API (Primary)</h5>
                <ProviderKey
                  label="Google Gemini"
                  keyMasked={settings?.gemini_key_masked}
                  keyInput={providerKeys.gemini}
                  onKeyInput={(v) => setProviderKeys({ ...providerKeys, gemini: v })}
                  onSaveKey={async () => {
                    if (
                      await save(
                        { gemini_api_key: providerKeys.gemini.trim() },
                        'Gemini API key saved securely.'
                      )
                    ) {
                      setProviderKeys({ ...providerKeys, gemini: '' })
                    }
                  }}
                  onClearKey={() => save({ gemini_api_key: '' }, 'Gemini key cleared.')}
                  test={providerTest.gemini}
                  onTest={() => testProvider('gemini')}
                  saving={saving}
                  help="Get a free API key at aistudio.google.com. Powers comprehensive lecture notes, slide vision, and lecture Q&A."
                />

                <label className="settings-field" style={{ marginTop: '12px' }}>
                  <span>Gemini Model</span>
                  <select
                    value={draft.gemini_model}
                    onChange={async (e) => {
                      const val = e.target.value
                      setDraft({ ...draft, gemini_model: val })
                      await save({ gemini_model: val })
                    }}
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="provider-block" style={{ marginTop: '20px' }}>
                <h5>2. Groq API (Alternative / Ultra-fast STT)</h5>
                <ProviderKey
                  label="Groq"
                  keyMasked={settings?.groq_key_masked}
                  keyInput={providerKeys.groq}
                  onKeyInput={(v) => setProviderKeys({ ...providerKeys, groq: v })}
                  onSaveKey={async () => {
                    if (
                      await save(
                        { groq_api_key: providerKeys.groq.trim() },
                        'Groq API key saved securely.'
                      )
                    ) {
                      setProviderKeys({ ...providerKeys, groq: '' })
                    }
                  }}
                  onClearKey={() => save({ groq_api_key: '' }, 'Groq key cleared.')}
                  test={providerTest.groq}
                  onTest={() => testProvider('groq')}
                  saving={saving}
                  help="Get a key at console.groq.com. Powers ultra-fast speech-to-text with Whisper Large v3 and fast Llama 3.3 70B reasoning."
                />

                <label className="settings-field" style={{ marginTop: '12px' }}>
                  <span>Groq Model</span>
                  <select
                    value={draft.groq_model}
                    onChange={async (e) => {
                      const val = e.target.value
                      setDraft({ ...draft, groq_model: val })
                      await save({ groq_model: val })
                    }}
                  >
                    {GROQ_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="settings-section">
              <h4>Notes & Study Preferences</h4>

              <label className="settings-field">
                <span>Default Note Format</span>
                <select
                  value={draft.default_note_format}
                  onChange={async (e) => {
                    const val = e.target.value
                    setDraft({ ...draft, default_note_format: val })
                    await save({ default_note_format: val })
                  }}
                >
                  <option value="academic">Academic (Executive summary, concepts, terms, examples)</option>
                  <option value="cornell">Cornell Notes (Cue keywords, notes column, summary)</option>
                  <option value="detailed">Comprehensive Study Guide (In-depth analysis & pointers)</option>
                  <option value="executive">Executive Summary (High-impact key takeaways & actions)</option>
                </select>
              </label>

              <label className="settings-field settings-field-top">
                <span>Custom Academic System Prompt</span>
                <textarea
                  rows={4}
                  placeholder="Optional custom instructions for note generation (e.g. emphasize mathematical proofs, include LaTeX formulas)..."
                  value={draft.custom_system_prompt || ''}
                  onChange={(e) => setDraft({ ...draft, custom_system_prompt: e.target.value })}
                />
              </label>
              <button
                className="btn-secondary"
                style={{ marginTop: '8px' }}
                onClick={() =>
                  save(
                    { custom_system_prompt: draft.custom_system_prompt },
                    'Custom system prompt updated.'
                  )
                }
              >
                Save Prompt
              </button>

              <h4 style={{ marginTop: '24px' }}>Speech Recognition & Vocabulary</h4>
              <label className="settings-field">
                <span>Transcription Language</span>
                <select
                  value={draft.whisper_language || 'en'}
                  onChange={async (e) => {
                    const val = e.target.value
                    setDraft({ ...draft, whisper_language: val })
                    await save({ whisper_language: val })
                  }}
                >
                  {WHISPER_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="settings-field settings-field-top">
                <span>Spelling Hints & Key Terms</span>
                <textarea
                  rows={2}
                  placeholder="Comma-separated course codes, professor names, or acronyms: CS50, Dijkstra, Newton-Raphson..."
                  value={draft.whisper_vocabulary || ''}
                  onChange={(e) => setDraft({ ...draft, whisper_vocabulary: e.target.value })}
                />
              </label>
              <button
                className="btn-secondary"
                style={{ marginTop: '8px' }}
                onClick={() =>
                  save(
                    { whisper_vocabulary: draft.whisper_vocabulary },
                    'Spelling hints saved.'
                  )
                }
              >
                Save Vocabulary
              </button>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="settings-section">
              <h4>Theme & Appearance</h4>
              <p className="settings-note">
                Select your preferred interface theme. Responsive on desktop, tablet, and mobile.
              </p>
              <div className="theme-options-grid">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    className={`theme-option-card ${theme === opt.id ? 'active' : ''}`}
                    onClick={() => setTheme(opt.id)}
                  >
                    <span className="theme-icon">{opt.icon}</span>
                    <span className="theme-name">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="settings-section">
              <h4>Your Account</h4>
              <p>
                Signed in as <strong>{user?.username}</strong> ({user?.is_admin ? 'Administrator' : 'Student'})
              </p>
              <PasswordSection />
              {isAdmin && <UsersSection />}
              <DriveSection />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
