import React, { useState, useEffect, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {
  QuizIcon,
  FlashcardIcon,
  SparklesIcon,
  SpinnerIcon,
  CheckCircleIcon,
  XCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ShuffleIcon,
  TrashIcon,
} from './Icons'

function MathText({ text }) {
  if (!text) return null
  return (
    <span className="math-markdown-span">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) => <>{children}</>,
        }}
      >
        {String(text)}
      </ReactMarkdown>
    </span>
  )
}

export default function StudySuite({ sessionId, hasContent }) {
  const [activeTab, setActiveTab] = useState('flashcards') // 'flashcards' | 'quiz' | 'mcq'
  const [materials, setMaterials] = useState([])
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [generateCount, setGenerateCount] = useState(5)
  const [error, setError] = useState(null)

  // Flashcards state
  const [currentCardIndex, setCurrentCardIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [showHint, setShowHint] = useState(false)

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState({}) // { questionId: selectedOption }
  const [quizSubmitted, setQuizSubmitted] = useState(false)

  // Load saved study materials
  const loadMaterials = useCallback(async () => {
    if (!sessionId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/session/${sessionId}/study-material`)
      if (res.ok) {
        const data = await res.json()
        setMaterials(data)
      }
    } catch (_) {
    } finally {
      setLoading(false)
    }
  }, [sessionId])

  useEffect(() => {
    loadMaterials()
    setCurrentCardIndex(0)
    setIsFlipped(false)
    setShowHint(false)
    setQuizAnswers({})
    setQuizSubmitted(false)
  }, [loadMaterials])

  // Extract items for current tab
  const activeMaterial = materials.find((m) => m.material_type === activeTab)
  let items = []
  if (activeMaterial?.content_json) {
    try {
      items = JSON.parse(activeMaterial.content_json)
      if (!Array.isArray(items)) items = []
    } catch (_) {
      items = []
    }
  }

  // Generate study material
  const handleGenerate = async (type) => {
    setGenerating(true)
    setError(null)
    try {
      const res = await fetch(`/api/session/${sessionId}/study-material`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          material_type: type,
          count: generateCount,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to generate study materials.')
      }

      await loadMaterials()
      setActiveTab(type)
      setCurrentCardIndex(0)
      setIsFlipped(false)
      setShowHint(false)
      setQuizAnswers({})
      setQuizSubmitted(false)
    } catch (err) {
      setError(err.message || 'Generation error.')
    } finally {
      setGenerating(false)
    }
  }

  // Delete current study material
  const handleDeleteCurrent = async () => {
    if (!activeMaterial) return
    try {
      const res = await fetch(
        `/api/session/${sessionId}/study-material/${activeMaterial.id}`,
        { method: 'DELETE' }
      )
      if (res.ok) {
        setMaterials((prev) => prev.filter((m) => m.id !== activeMaterial.id))
        setCurrentCardIndex(0)
        setIsFlipped(false)
        setShowHint(false)
      }
    } catch (_) {}
  }

  // Flashcards helpers
  const handleNextCard = () => {
    if (items.length === 0) return
    setIsFlipped(false)
    setShowHint(false)
    setCurrentCardIndex((prev) => (prev + 1) % items.length)
  }

  const handlePrevCard = () => {
    if (items.length === 0) return
    setIsFlipped(false)
    setShowHint(false)
    setCurrentCardIndex((prev) => (prev - 1 + items.length) % items.length)
  }

  const handleShuffle = () => {
    if (items.length <= 1) return
    setIsFlipped(false)
    setShowHint(false)
    setCurrentCardIndex(Math.floor(Math.random() * items.length))
  }

  // Quiz helpers
  const handleSelectQuizOption = (qIndex, option) => {
    if (quizSubmitted) return
    setQuizAnswers((prev) => ({ ...prev, [qIndex]: option }))
  }

  const calculateScore = () => {
    let score = 0
    items.forEach((item, idx) => {
      if (quizAnswers[idx] === item.answer) score++
    })
    return score
  }

  const currentCard = items[currentCardIndex]

  return (
    <div className="study-suite-container">
      <div className="study-suite-header">
        <div className="study-tabs">
          <button
            className={`study-tab-btn ${activeTab === 'flashcards' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('flashcards')
              setIsFlipped(false)
              setShowHint(false)
            }}
          >
            <FlashcardIcon size={16} />
            <span>Flashcards</span>
          </button>
          <button
            className={`study-tab-btn ${activeTab === 'quiz' ? 'active' : ''}`}
            onClick={() => setActiveTab('quiz')}
          >
            <QuizIcon size={16} />
            <span>Interactive Quiz</span>
          </button>
          <button
            className={`study-tab-btn ${activeTab === 'mcq' ? 'active' : ''}`}
            onClick={() => setActiveTab('mcq')}
          >
            <CheckCircleIcon size={16} />
            <span>MCQ Review</span>
          </button>
        </div>

        <div className="study-actions">
          <select
            className="count-select"
            value={generateCount}
            onChange={(e) => setGenerateCount(Number(e.target.value))}
            disabled={generating}
          >
            <option value={5}>5 Items</option>
            <option value={10}>10 Items</option>
            <option value={15}>15 Items</option>
          </select>

          <button
            className="btn-generate-study"
            onClick={() => handleGenerate(activeTab)}
            disabled={generating || !hasContent}
            title={!hasContent ? 'Record or import lecture content first' : ''}
          >
            {generating ? (
              <>
                <SpinnerIcon size={14} />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <SparklesIcon size={14} />
                <span>Generate {activeTab === 'flashcards' ? 'Cards' : activeTab === 'quiz' ? 'Quiz' : 'MCQs'}</span>
              </>
            )}
          </button>

          {activeMaterial && (
            <button
              className="btn-delete-study"
              onClick={handleDeleteCurrent}
              title="Delete this study set"
            >
              <TrashIcon size={14} />
            </button>
          )}
        </div>
      </div>

      {error && <div className="study-error-bar">{error}</div>}

      <div className="study-suite-body">
        {loading ? (
          <div className="study-empty-state">
            <SpinnerIcon size={24} />
            <p>Loading study aids...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="study-empty-state">
            <span className="empty-icon">
              {activeTab === 'flashcards' ? <FlashcardIcon size={32} /> : <QuizIcon size={32} />}
            </span>
            <h3>No {activeTab === 'flashcards' ? 'Flashcards' : activeTab === 'quiz' ? 'Quiz' : 'MCQs'} Generated Yet</h3>
            <p>
              Transform your lecture notes into interactive flashcards and practice test questions.
            </p>
            <button
              className="btn-primary"
              onClick={() => handleGenerate(activeTab)}
              disabled={generating || !hasContent}
            >
              {generating ? <SpinnerIcon size={16} /> : <SparklesIcon size={16} />}
              <span>Generate Now</span>
            </button>
          </div>
        ) : activeTab === 'flashcards' ? (
          /* ── Flashcards View ────────────────────────────────── */
          <div className="flashcards-view">
            <div className="flashcards-topbar">
              <span className="card-counter">
                Card {currentCardIndex + 1} of {items.length}
              </span>
              <button
                className="btn-shuffle"
                onClick={handleShuffle}
                title="Shuffle flashcards"
              >
                <ShuffleIcon size={15} />
                <span>Shuffle</span>
              </button>
            </div>

            <div
              className={`flashcard-card ${isFlipped ? 'flipped' : ''}`}
              onClick={() => setIsFlipped((prev) => !prev)}
            >
              <div className="card-inner">
                <div className="card-front">
                  <span className="card-badge">Concept / Prompt</span>
                  <div className="card-content">
                    <MathText text={currentCard?.front || currentCard?.question || 'Concept'} />
                  </div>
                  {currentCard?.hint && (
                    <div
                      className="card-hint-trigger"
                      onClick={(e) => {
                        e.stopPropagation()
                        setShowHint((prev) => !prev)
                      }}
                    >
                      💡 Hint: <MathText text={currentCard.hint} />
                    </div>
                  )}
                  <div className="card-flip-prompt">Click or tap to reveal answer</div>
                </div>

                <div className="card-back">
                  <span className="card-badge answer">Definition & Explanation</span>
                  <div className="card-content">
                    <MathText text={currentCard?.back || currentCard?.answer || 'Definition'} />
                  </div>
                  <div className="card-flip-prompt">Click or tap to flip back</div>
                </div>
              </div>
            </div>

            <div className="flashcards-controls">
              <button
                className="btn-card-nav"
                onClick={handlePrevCard}
                title="Previous card"
              >
                <ChevronLeftIcon size={18} />
                <span>Previous</span>
              </button>
              <button
                className="btn-card-flip"
                onClick={() => setIsFlipped((prev) => !prev)}
              >
                {isFlipped ? 'Show Concept' : 'Show Answer'}
              </button>
              <button
                className="btn-card-nav"
                onClick={handleNextCard}
                title="Next card"
              >
                <span>Next</span>
                <ChevronRightIcon size={18} />
              </button>
            </div>
          </div>
        ) : activeTab === 'quiz' ? (
          /* ── Interactive Quiz View ──────────────────────────── */
          <div className="quiz-view">
            <div className="quiz-summary-bar">
              <span className="quiz-total-info">
                {items.length} Questions
              </span>
              {quizSubmitted ? (
                <div className="quiz-score-badge">
                  <span>
                    Score: {calculateScore()} / {items.length} (
                    {Math.round((calculateScore() / items.length) * 100)}%)
                  </span>
                  <button
                    className="btn-retake"
                    onClick={() => {
                      setQuizAnswers({})
                      setQuizSubmitted(false)
                    }}
                  >
                    Retake Quiz
                  </button>
                </div>
              ) : (
                <button
                  className="btn-submit-quiz"
                  onClick={() => setQuizSubmitted(true)}
                  disabled={Object.keys(quizAnswers).length === 0}
                >
                  Submit & Score
                </button>
              )}
            </div>

            <div className="quiz-list">
              {items.map((q, qIdx) => {
                const selected = quizAnswers[qIdx]
                const isCorrect = selected === q.answer

                return (
                  <div key={q.id || qIdx} className="quiz-item-card">
                    <div className="quiz-question-header">
                      <span className="question-number">Question {qIdx + 1}</span>
                      <div className="question-text"><MathText text={q.question} /></div>
                    </div>

                    <div className="quiz-options-grid">
                      {(q.options || []).map((opt, optIdx) => {
                        const isSelected = selected === opt
                        let optionClass = 'quiz-option'
                        if (quizSubmitted) {
                          if (opt === q.answer) optionClass += ' correct'
                          else if (isSelected && !isCorrect) optionClass += ' incorrect'
                        } else if (isSelected) {
                          optionClass += ' selected'
                        }

                        return (
                          <button
                            key={optIdx}
                            className={optionClass}
                            onClick={() => handleSelectQuizOption(qIdx, opt)}
                            disabled={quizSubmitted}
                          >
                            <span className="option-letter">
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <span className="option-text"><MathText text={opt} /></span>
                            {quizSubmitted && opt === q.answer && (
                              <CheckCircleIcon size={16} className="status-icon-correct" />
                            )}
                            {quizSubmitted && isSelected && !isCorrect && (
                              <XCircleIcon size={16} className="status-icon-wrong" />
                            )}
                          </button>
                        )
                      })}
                    </div>

                    {quizSubmitted && q.explanation && (
                      <div className="quiz-explanation">
                        <strong>Explanation:</strong> <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          /* ── MCQ Bank View ──────────────────────────────────── */
          <div className="mcq-bank-view">
            <div className="mcq-list">
              {items.map((m, mIdx) => (
                <div key={m.id || mIdx} className="mcq-item">
                  <div className="mcq-question">
                    <strong>{mIdx + 1}.</strong> <MathText text={m.question} />
                  </div>
                  <ul className="mcq-options-list">
                    {(m.options || []).map((opt, optIdx) => (
                      <li
                        key={optIdx}
                        className={opt === m.answer ? 'correct-answer' : ''}
                      >
                        <span className="mcq-letter">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        <span><MathText text={opt} /></span>
                        {opt === m.answer && <span className="answer-tag">Correct Answer</span>}
                      </li>
                    ))}
                  </ul>
                  {m.explanation && (
                    <div className="mcq-explanation">
                      💡 <em><MathText text={m.explanation} /></em>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
