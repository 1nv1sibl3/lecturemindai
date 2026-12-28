// "Lecture details" dialog: optional per-lecture hints (key terms for transcriber
// and notes focus for notes generator). Usable before, during, and after a recording.
import { useState, useEffect, useRef } from 'react'
import { CloseIcon, SparklesIcon } from './Icons'

function LectureDetailsDialog({ open, isOpen, vocabulary, notesFocus, onSave, onClose }) {
  const visible = Boolean(open || isOpen)
  const [terms, setTerms] = useState(vocabulary || '')
  const [focus, setFocus] = useState(notesFocus || '')
  const [busy, setBusy] = useState(false)
  const firstRef = useRef(null)

  useEffect(() => {
    if (visible) {
      setTerms(vocabulary || '')
      setFocus(notesFocus || '')
      setTimeout(() => firstRef.current?.focus(), 50)
    }
  }, [visible, vocabulary, notesFocus])

  useEffect(() => {
    if (!visible) return
    const onKey = e => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, onClose])

  if (!visible) return null

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await onSave?.({ vocabulary: terms.trim(), notes_focus: focus.trim() })
      onClose?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <form
        className="dialog dialog-wide"
        role="dialog"
        aria-labelledby="details-title"
        onClick={e => e.stopPropagation()}
        onSubmit={submit}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 id="details-title" style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Lecture Details</h2>
            <span style={{
              fontSize: '11px',
              fontWeight: 500,
              padding: '2px 8px',
              borderRadius: '999px',
              background: 'var(--surface-2)',
              color: 'var(--muted)',
              border: '1px solid var(--border)',
            }}>
              Optional
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close"
            style={{ width: '32px', height: '32px', borderRadius: '8px' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 18px', fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
          Optional hints to help AI accurately transcribe technical terms and emphasize specific topics. You can leave these blank or modify them anytime.
        </p>

        <label className="dialog-field">
          <span style={{ fontWeight: 500 }}>Key terms — names, acronyms, course terms (comma separated)</span>
          <input
            ref={firstRef}
            type="text"
            value={terms}
            placeholder="e.g. Backpropagation, PyTorch, Euler's formula, Prof. Smith"
            onChange={e => setTerms(e.target.value)}
            autoComplete="off"
          />
          <small>Helps speech-to-text spell domain-specific vocabulary correctly.</small>
        </label>

        <label className="dialog-field" style={{ marginTop: '14px' }}>
          <span style={{ fontWeight: 500 }}>Notes focus — what the notes should emphasise</span>
          <input
            type="text"
            value={focus}
            placeholder="e.g. Mathematical formulas and proofs · Case studies · Exam topics"
            onChange={e => setFocus(e.target.value)}
            maxLength={500}
            autoComplete="off"
          />
          <small>AI prioritizes this focus when generating or regenerating lecture notes.</small>
        </label>

        <div className="dialog-actions" style={{ marginTop: '22px' }}>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Skip / Close
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save Details'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default LectureDetailsDialog
