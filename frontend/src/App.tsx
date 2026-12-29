import { useCallback, useEffect, useRef, useState } from 'react'
import { CalibrationModal } from './components/CalibrationModal'
import { CandidateBar } from './components/CandidateBar'
import { DwellKeyboard } from './components/DwellKeyboard'
import { ModelPicker } from './components/ModelPicker'
import { LanguagePicker } from './components/LanguagePicker'
import { VocabularyDrawer } from './components/VocabularyDrawer'
import { useWebGazer } from './hooks/useWebGazer'
import { expandKeys, speakText, transcribePartner } from './lib/api'
import { startLiveSpeech } from './lib/liveSpeech'
import { ensureLocalModel, expandLocal, unloadLocalModel, type ExpandMode } from './lib/localExpand'
import { LANGUAGES, QUICK_PHRASES, languageOption } from './lib/phrases'
import type { Candidate, LanguageMode } from './lib/types'
import type { Point } from './lib/calibration'
import { afterSpeech, emptyConversation, expansionInput } from './lib/conversation'
import './App.css'

const VOCAB_KEY = 'iksha.vocabulary'
const MODE_KEY = 'iksha.expandMode'
// Leave time for the recorder to stop before Sarvam's 30-second REST limit.
const RECORDING_LIMIT_MS = 29_000

function loadVocabulary(): string[] {
  try {
    const raw = localStorage.getItem(VOCAB_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

function loadExpandMode(): ExpandMode {
  return localStorage.getItem(MODE_KEY) === 'local' ? 'local' : 'hosted'
}

export default function App() {
  const [language, setLanguage] = useState<LanguageMode>('hindi')
  const [turn, setTurn] = useState(emptyConversation)
  const { partner, alreadySaid } = turn
  const setPartner = (value: string) => setTurn((current) => ({ ...current, partner: value }))
  const spelledFirstWord = useRef(false)
  const speaking = useRef(false)
  const [keys, setKeys] = useState('')
  const [spellMode, setSpellMode] = useState(false)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const [vocabulary, setVocabulary] = useState<string[]>(loadVocabulary)
  const [vocabOpen, setVocabOpen] = useState(false)
  const [dwellMs, setDwellMs] = useState(900)
  const [gazePaused, setGazePaused] = useState(false)
  const [calibrationOpen, setCalibrationOpen] = useState(false)
  const [started, setStarted] = useState(false)
  const [offset, setOffset] = useState<Point | null>(null)
  const calibrated = offset !== null
  const [view, setView] = useState<'keys' | 'phrases' | 'suggestions' | 'settings'>('keys')
  const readout = useRef<HTMLSpanElement>(null)
  const [micState, setMicState] = useState<'idle' | 'starting' | 'recording' | 'processing'>('idle')
  const listening = micState === 'recording'
  const micBusy = micState !== 'idle'
  const partnerLanguage = turn.partnerLanguage && languageOption(turn.partnerLanguage)
  const [preview, setPreview] = useState<{ words: string; code: string } | null>(null)
  const transcript = preview?.words || (view === 'keys' ? partner.trim() : '')
  const transcriptRef = useRef<HTMLDivElement>(null)
  const [languageOpen, setLanguageOpen] = useState(false)
  const selectedLanguage = languageOption(language)
  const [expandMode, setExpandMode] = useState<ExpandMode>(loadExpandMode)
  const [modelStep, setModelStep] = useState<'choose' | 'loading' | 'failed' | 'ready'>('choose')
  const [progress, setProgress] = useState({ text: '', percent: 0 })
  const modelOpen = modelStep !== 'ready'

  const recorderRef = useRef<MediaRecorder | null>(null)
  const listenInProgress = useRef(false)
  const expandSeq = useRef(0)

  useEffect(() => {
    localStorage.setItem(VOCAB_KEY, JSON.stringify(vocabulary))
  }, [vocabulary])

  const chooseHosted = () => {
    void unloadLocalModel()
    setExpandMode('hosted')
    localStorage.setItem(MODE_KEY, 'hosted')
    setModelStep('ready')
  }

  const chooseLocal = () => {
    setProgress({ text: 'Checking device…', percent: 0 })
    setModelStep('loading')
  }

  useEffect(() => {
    if (modelStep !== 'loading') return
    let cancelled = false
    void ensureLocalModel((text, percent) => {
      if (!cancelled) setProgress({ text, percent })
    })
      .then(() => {
        if (cancelled) return
        setLanguage('english')
        setExpandMode('local')
        localStorage.setItem(MODE_KEY, 'local')
        setModelStep('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const text = error instanceof Error ? error.message : 'Could not load the local model.'
        setProgress((current) => ({ ...current, text }))
        setModelStep('failed')
      })
    return () => { cancelled = true }
  }, [modelStep])

  const runExpand = useCallback(
    async (sequence: string) => {
      const trimmed = sequence.trim()
      if (!trimmed) {
        setCandidates([])
        return
      }
      const seq = ++expandSeq.current
      setLoading(true)
      setStatus('')
      try {
        const input = {
          ...expansionInput(turn, trimmed, spelledFirstWord.current),
          vocabulary,
          language,
        }
        const result =
          expandMode === 'local'
            ? await expandLocal({
                ...input,
                status: (text) => {
                  if (seq === expandSeq.current) {
                    setStatus(text)
                  }
                },
              })
            : await expandKeys(input)
        if (seq !== expandSeq.current) return
        setCandidates(result.candidates.slice(0, 3))
        if (expandMode === 'local') setStatus('')
      } catch (error) {
        if (seq !== expandSeq.current) return
        setCandidates([])
        setStatus(error instanceof Error ? error.message : 'Expansion failed')
      } finally {
        if (seq === expandSeq.current) setLoading(false)
      }
    },
    [turn, language, vocabulary, expandMode],
  )

  useEffect(() => {
    if (readout.current) readout.current.scrollLeft = readout.current.scrollWidth
  }, [keys, view])

  useEffect(() => {
    const element = transcriptRef.current
    if (element) element.scrollTop = preview ? element.scrollHeight : 0
  }, [preview, keys])

  const speak = useCallback(
    async (text: string) => {
      if (speaking.current || listenInProgress.current) return
      speaking.current = true
      setStatus('Speaking…')
      try {
        await speakText(text, language, turn.partnerLanguage)
        setTurn((current) => afterSpeech(current, turn, text))
        spelledFirstWord.current = false
        setView('keys')
        setKeys('')
        setCandidates([])
        setSpellMode(false)
        setStatus('')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not speak')
      } finally {
        speaking.current = false
      }
    },
    [language, turn],
  )

  const pickCandidate = useCallback(
    (candidate: Candidate) => {
      void speak(candidate.native_text)
    },
    [speak],
  )

  const appendLetter = useCallback((letter: string) => {
    setStatus('')
    setKeys((current) => current + letter.toLowerCase())
  }, [])

  const addSpace = useCallback(() => {
    setKeys((current) => (current && !current.endsWith(' ') ? current + ' ' : current))
    setSpellMode(false)
  }, [])

  const backspace = useCallback(() => {
    if (keys.length <= 1 && !spellMode) spelledFirstWord.current = false
    setKeys((current) => current.slice(0, -1))
  }, [keys, spellMode])

  const clearKeys = useCallback(() => {
    spelledFirstWord.current = false
    setKeys('')
    setCandidates([])
    setSpellMode(false)
  }, [])

  const startSpellHint = useCallback(() => {
    if (!keys) spelledFirstWord.current = true
    setSpellMode(true)
    setKeys((current) => {
      if (!current || current.endsWith(' ')) return current
      return current + ' '
    })
  }, [keys])

  useEffect(() => {
    if (!calibrated || calibrationOpen) return
    const invalidate = () => {
      setOffset(null)
      setStatus('Window size changed. Calibrate gaze again.')
    }
    window.addEventListener('resize', invalidate)
    return () => window.removeEventListener('resize', invalidate)
  }, [calibrated, calibrationOpen])

  const gaze = useWebGazer({
    dwellMs,
    start: started,
    offset,
    enabled:
      calibrated && !gazePaused && !calibrationOpen && !vocabOpen && (view !== 'settings' || languageOpen),
    targetScope: languageOpen ? '.language-overlay' : undefined,
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (modelOpen) {
        if (event.key === 'Escape') event.preventDefault()
        return
      }
      if (languageOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          setLanguageOpen(false)
        }
        return
      }
      if (
        (calibrationOpen && gaze.ready) ||
        vocabOpen ||
        view === 'settings' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return
      if (view !== 'keys' && event.key === 'Escape') {
        setView('keys')
        return
      }
      if (view !== 'keys' && !(view === 'suggestions' && /^[123]$/.test(event.key))) return
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        clearKeys()
        return
      }
      if (event.key === 'Backspace') {
        event.preventDefault()
        backspace()
        return
      }
      if (event.key === ' ' && target instanceof HTMLButtonElement && target.matches('.mic')) return
      if (event.key === ' ') {
        event.preventDefault()
        addSpace()
        return
      }
      if (event.key === '1' || event.key === '2' || event.key === '3') {
        const candidate = candidates[Number(event.key) - 1]
        if (candidate) {
          event.preventDefault()
          pickCandidate(candidate)
        }
        return
      }
      if (/^[a-zA-Z]$/.test(event.key)) {
        event.preventDefault()
        appendLetter(event.key)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    calibrationOpen,
    gaze.ready,
    modelOpen,
    languageOpen,
    vocabOpen,
    view,
    addSpace,
    appendLetter,
    backspace,
    candidates,
    clearKeys,
    pickCandidate,
  ])

  const toggleListen = async () => {
    const activeRecorder = recorderRef.current
    if (activeRecorder?.state === 'recording') {
      activeRecorder.stop()
      return
    }
    if (listenInProgress.current || speaking.current) return
    listenInProgress.current = true
    setMicState('starting')
    setStatus('Waiting for microphone…')
    expandSeq.current++
    setLoading(false)
    setCandidates([])
    setView('keys')
    let stream: MediaStream | undefined

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      let stopTimer: number | undefined
      const finishRecording = () => {
        window.clearTimeout(stopTimer)
        recorder.stream.getTracks().forEach((track) => track.stop())
        recorderRef.current = null
      }
      recorder.start()
      const live = startLiveSpeech(
        stream,
        language,
        (words, code) => setPreview({ words, code }),
        () => {
          setPreview(null)
          setStatus('Live text unavailable. Stop to transcribe the recording.')
        },
      )
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => {
        recorder.onstop = null
        live.cancel()
        setPreview(null)
        finishRecording()
        listenInProgress.current = false
        setMicState('idle')
        setStatus('Audio recording failed. Try again.')
      }
      recorder.onstop = async () => {
        finishRecording()
        setMicState('processing')
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })
        setStatus('Processing speech…')
        try {
          const result = (await live.finish()) ?? await transcribePartner(blob, language)
          if (result.transcript.trim()) {
            const detected = LANGUAGES.find((item) => item.code === result.language_code)
            if (!detected) throw new Error('Language unknown. Record again.')
            setTurn((current) => ({ ...current, partner: result.transcript, partnerLanguage: detected.id }))
            setStatus('')
          } else {
            setStatus('No speech was detected. Try again.')
          }
        } catch (error) {
          setStatus(error instanceof Error ? error.message : 'Transcription failed')
        } finally {
          setPreview(null)
          listenInProgress.current = false
          setMicState('idle')
        }
      }
      recorderRef.current = recorder
      stopTimer = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, RECORDING_LIMIT_MS)
      setTurn((current) => ({ alreadySaid: current.alreadySaid, partner: '' }))
      setMicState('recording')
      setStatus('Listening to partner… press again to stop.')
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      listenInProgress.current = false
      setMicState('idle')
      setStatus('Could not start recording. Check microphone access and try again.')
    }
  }

  if (calibrationOpen && gaze.ready)
    return (
      <CalibrationModal
        dwellMs={dwellMs}
        onClose={(correction) => {
          setCalibrationOpen(false)
          setOffset(correction)
          if (correction) setView('keys')
          setGazePaused(false)
        }}
      />
    )

  return (
    <div className="app">
      <div className="gaze-dot" ref={gaze.dot} hidden aria-hidden="true" />
      {modelOpen && (
        <ModelPicker
          mode={expandMode}
          step={modelStep}
          progress={progress}
          onHosted={chooseHosted}
          onLocal={chooseLocal}
        />
      )}
      <header className="topbar">
        <h1>Iksha</h1>
        <div className="header-actions">
          <button
            type="button"
            className={'mic' + (listening ? ' live' : '')}
            data-gaze-id="mic"
            aria-pressed={listening}
            disabled={micBusy && !listening}
            onClick={() => void toggleListen()}
          >
            <span className="dwell-fill" style={{ transform: 'scaleX(' + (gaze.target?.id === 'mic' ? gaze.target.progress : 0) + ')' }} />
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {listening ? <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /> : (
                <>
                  <rect x="9" y="2" width="6" height="13" rx="3" />
                  <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3" />
                </>
              )}
            </svg>
            <span>{listening ? 'Stop' : micBusy ? 'Please wait…' : 'Push to talk'}</span>
          </button>
          <button
            type="button"
            disabled={micBusy}
            data-gaze-id="lang-open"
            aria-label={`Change language, current language ${selectedLanguage.label}`}
            aria-haspopup="dialog"
            aria-expanded={languageOpen}
            onClick={() => setLanguageOpen(true)}
          >
            <span
              className="dwell-fill"
              style={{
                transform: 'scaleX(' + (gaze.target?.id === 'lang-open' ? gaze.target.progress : 0) + ')',
              }}
            />
            <span lang={selectedLanguage.code}>{selectedLanguage.native}</span>
          </button>
          {calibrated && (
            <button onClick={() => setGazePaused(!gazePaused)}>
              <span>{gazePaused ? 'Resume gaze' : 'Pause gaze'}</span>
            </button>
          )}
          <button
            disabled={micBusy || (started && !gaze.ready && !gaze.error)}
            onClick={() => {
              if (gaze.error) {
                setStatus('Allow camera access, then reload the page.')
                return
              }
              setStatus('')
              setStarted(true)
              setCalibrationOpen(true)
            }}
          >
            <span>{gaze.error ? 'Camera off' : calibrated ? 'Recalibrate' : 'Calibrate gaze'}</span>
          </button>
          <button
            disabled={micBusy}
            onClick={() => {
              expandSeq.current++
              setView(view === 'settings' ? 'keys' : 'settings')
            }}
          >
            <span>{view === 'settings' ? 'Keyboard' : 'Settings'}</span>
          </button>
        </div>
      </header>
      <div className="keys-readout" aria-live="polite">
        {view === 'settings' ? (
          <h2>Settings</h2>
        ) : transcript && !keys ? (
          <div ref={transcriptRef} className="transcript" lang={preview?.code ?? selectedLanguage.code}>{transcript}</div>
        ) : (
          <span ref={readout}>{keys || (view === 'keys' ? 'Choose a group, then a letter' : 'Quick phrases')}</span>
        )}
        {spellMode && view === 'keys' && <small>Space ends word</small>}
      </div>
      {transcript && keys && <div ref={transcriptRef} className="transcript" lang={preview?.code ?? selectedLanguage.code}>{transcript}</div>}
      <div className="status" role="status">
        {partnerLanguage && <strong className="reply-language">Voice · {partnerLanguage.label}</strong>}
        {status ||
          gaze.error ||
          (started && !gaze.ready
            ? 'Waiting for camera…'
            : gazePaused
              ? 'Gaze paused'
              : view === 'keys'
                ? keys
                  ? 'More → Expand for suggestions'
                  : transcript
                    ? 'Choose a group, then a letter'
                    : 'Try HI · FGHIJ → H, then FGHIJ → I'
                : view === 'settings'
                  ? 'Gaze selection is off in settings.'
                  : 'Choose a phrase to speak')}
      </div>
      {view === 'settings' && (
        <div className="settings">
          <section>
            <label htmlFor="dwell">Gaze dwell time <output>{dwellMs} ms</output></label>
            <input
              id="dwell"
              type="range"
              min={600}
              max={1500}
              step={50}
              value={dwellMs}
              onChange={(event) => setDwellMs(Number(event.target.value))}
            />
            <p>Look at a key for this long to select it.</p>
          </section>
          <section aria-label="Suggestion source">
            <h3>Suggestions</h3>
            <div className="expand-mode-buttons">
              <button
                type="button"
                aria-pressed={expandMode === 'hosted'}
                onClick={chooseHosted}
              >
                Hosted API
              </button>
              <button
                type="button"
                aria-pressed={expandMode === 'local'}
                onClick={() => { if (expandMode !== 'local') chooseLocal() }}
              >
                Local model
              </button>
            </div>
            <p>Local mode downloads a 1.55 GB English model once and stores it in this browser.</p>
            {expandMode === 'local' && <p role="status">Local model ready. English only.</p>}
          </section>
          <section>
            <label htmlFor="partner">Partner · next reply only</label>
            <input
              id="partner"
              disabled={micBusy}
              value={partner}
              onChange={(event) => setPartner(event.target.value)}
              placeholder="What the other person said"
            />
            <p>Use push to talk or type the words here.</p>
          </section>
          <section>
            <h3>Already said</h3>
            <p>{alreadySaid.length ? alreadySaid.join(' · ') : 'Nothing spoken yet'}</p>
            <div className="turn-actions">
              <button type="button" onClick={() => setVocabOpen(true)}>Personal vocabulary</button>
              <button type="button" disabled={micBusy} onClick={() => setTurn(emptyConversation())}>
                Reset turn
              </button>
            </div>
          </section>
        </div>
      )}
      {view === 'suggestions' && (
        <CandidateBar candidates={candidates} loading={loading} target={gaze.target} onPick={pickCandidate} />
      )}
      {view === 'phrases' && (
        <section className="quick" aria-label="Quick phrases">
          {QUICK_PHRASES[language].map((phrase) => {
            const id = 'quick-' + phrase.id
            const progress = gaze.target?.id === id ? gaze.target.progress : 0
            return (
              <button
                key={phrase.id}
                type="button"
                className="quick-btn"
                data-gaze-id={id}
                onClick={() => void speak(phrase.native)}
              >
                <span className="dwell-fill" style={{ transform: 'scaleX(' + progress + ')' }} />
                <strong>{phrase.native}</strong>
                <span>{phrase.roman}</span>
              </button>
            )
          })}
        </section>
      )}
      {(view === 'suggestions' || view === 'phrases') && (
        <button
          className="key action back"
          data-gaze-id="back"
          onClick={() => {
            expandSeq.current++
            setView('keys')
            setStatus('')
          }}
        >
          <span
            className="dwell-fill"
            style={{ transform: 'scaleX(' + (gaze.target?.id === 'back' ? gaze.target.progress : 0) + ')' }}
          />
          Back to keyboard
        </button>
      )}
      {view === 'keys' && (
        <DwellKeyboard
          target={gaze.target}
          onLetter={appendLetter}
          onSpace={addSpace}
          onBackspace={backspace}
          onClear={clearKeys}
          onSpellHint={startSpellHint}
          onPhrases={() => setView('phrases')}
          onExpand={() => {
            if (listenInProgress.current) return
            if (!keys.trim()) {
              setView('keys')
              setStatus('Enter letters before you expand.')
              return
            }
            setCandidates([])
            void runExpand(keys)
            setView('suggestions')
          }}
        />
      )}
      <VocabularyDrawer
        open={vocabOpen}
        words={vocabulary}
        onClose={() => setVocabOpen(false)}
        onChange={setVocabulary}
      />
      <LanguagePicker
        open={languageOpen}
        language={language}
        target={gaze.target}
        onSelect={(next) => {
          setLanguageOpen(false)
          if (next === language) return
          expandSeq.current++
          setLoading(false)
          setCandidates([])
          if (view === 'suggestions') {
            setView('keys')
            setStatus('')
          }
          setLanguage(next)
        }}
        onClose={() => setLanguageOpen(false)}
      />
    </div>
  )
}
