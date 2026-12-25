import { useCallback, useEffect, useRef, useState } from 'react'
import { CalibrationModal } from './components/CalibrationModal'
import { CandidateBar } from './components/CandidateBar'
import { DwellKeyboard } from './components/DwellKeyboard'
import { LanguagePicker } from './components/LanguagePicker'
import { VocabularyDrawer } from './components/VocabularyDrawer'
import { useWebGazer } from './hooks/useWebGazer'
import { expandKeys, speakText, transcribePartner } from './lib/api'
import { LANGUAGES, QUICK_PHRASES, languageOption } from './lib/phrases'
import type { Candidate, LanguageMode } from './lib/types'
import './App.css'

const VOCAB_KEY = 'iksha.vocabulary'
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

export default function App() {
  const [language, setLanguage] = useState<LanguageMode>('hindi')
  const [partner, setPartner] = useState('')
  const [alreadySaid, setAlreadySaid] = useState<string[]>([])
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
  const [listening, setListening] = useState(false)
  const [languageOpen, setLanguageOpen] = useState(false)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const listenInProgress = useRef(false)
  const expandSeq = useRef(0)

  useEffect(() => {
    localStorage.setItem(VOCAB_KEY, JSON.stringify(vocabulary))
  }, [vocabulary])

  const runExpand = useCallback(async (sequence: string) => {
    const trimmed = sequence.trim()
    if (!trimmed) {
      setCandidates([])
      return
    }
    const seq = ++expandSeq.current
    setLoading(true)
    setStatus('')
    try {
      const result = await expandKeys({
        keys: trimmed,
        partner,
        alreadySaid,
        vocabulary,
        language,
      })
      if (seq !== expandSeq.current) return
      setCandidates(result.candidates.slice(0, 3))
    } catch (error) {
      if (seq !== expandSeq.current) return
      setCandidates([])
      setStatus(error instanceof Error ? error.message : 'Expansion failed')
    } finally {
      if (seq === expandSeq.current) setLoading(false)
    }
  }, [alreadySaid, language, partner, vocabulary])

  useEffect(() => {
    if (!keys.trim()) {
      setCandidates([])
      return
    }
    const handle = window.setTimeout(() => {
      void runExpand(keys)
    }, 800)
    return () => window.clearTimeout(handle)
  }, [keys, runExpand])

  const speak = useCallback(async (text: string) => {
    setStatus('Speaking…')
    try {
      await speakText(text, language)
      setAlreadySaid((items) => [...items, text])
      setKeys('')
      setCandidates([])
      setSpellMode(false)
      setStatus('')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not speak')
    }
  }, [language])

  const pickCandidate = useCallback((candidate: Candidate) => {
    void speak(candidate.native_text)
  }, [speak])

  const appendLetter = useCallback((letter: string) => {
    setKeys((current) => current + letter.toLowerCase())
  }, [])

  const addSpace = useCallback(() => {
    setKeys((current) => (current && !current.endsWith(' ') ? current + ' ' : current))
    setSpellMode(false)
  }, [])

  const backspace = useCallback(() => {
    setKeys((current) => current.slice(0, -1))
  }, [])

  const clearKeys = useCallback(() => {
    setKeys('')
    setCandidates([])
    setSpellMode(false)
  }, [])

  const startSpellHint = useCallback(() => {
    setSpellMode(true)
    setKeys((current) => {
      if (!current || current.endsWith(' ')) return current
      return current + ' '
    })
  }, [])

  const onDwell = useCallback((id: string) => {
    if (id.startsWith('key-')) {
      const value = id.slice(4)
      if (value.length === 1) appendLetter(value)
      else if (value === 'space') addSpace()
      else if (value === 'backspace') backspace()
      else if (value === 'clear') clearKeys()
      else if (value === 'spell') startSpellHint()
      else if (value === 'expand') void runExpand(keys)
      return
    }
    if (id.startsWith('candidate-')) {
      const index = Number(id.slice('candidate-'.length)) - 1
      const candidate = candidates[index]
      if (candidate) pickCandidate(candidate)
      return
    }
    if (languageOpenRef.current && !id.startsWith('lang-')) return
    if (id === 'lang-open') {
      setLanguageOpen(true)
      return
    }
    if (id === 'lang-close') {
      setLanguageOpen(false)
      return
    }
    if (id.startsWith('lang-')) {
      const next = LANGUAGES.find((item) => item.id === id.slice('lang-'.length))
      if (next) {
        setLanguage(next.id)
        setLanguageOpen(false)
      }
      return
    }
    if (id.startsWith('quick-')) {
      const phrase = QUICK_PHRASES[language].find((item) => item.id === id.slice('quick-'.length))
      if (phrase) void speak(phrase.native)
    }
  }, [addSpace, appendLetter, backspace, candidates, clearKeys, keys, language, pickCandidate, runExpand, speak, startSpellHint])

  // While the language picker is open, ignore dwells on anything behind it.
  const languageOpenRef = useRef(languageOpen)
  languageOpenRef.current = languageOpen

  const gaze = useWebGazer({
    dwellMs,
    enabled: !gazePaused && !calibrationOpen,
    onDwell,
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (languageOpenRef.current && event.key !== 'Escape') return
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (languageOpenRef.current) {
          setLanguageOpen(false)
          return
        }
        clearKeys()
        return
      }
      if (event.key === 'Backspace') {
        event.preventDefault()
        backspace()
        return
      }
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
  }, [addSpace, appendLetter, backspace, candidates, clearKeys, pickCandidate])

  const toggleListen = async () => {
    const activeRecorder = recorderRef.current
    if (activeRecorder?.state === 'recording') {
      activeRecorder.stop()
      return
    }
    if (listenInProgress.current) return
    listenInProgress.current = true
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
        setListening(false)
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => {
        recorder.onstop = null
        finishRecording()
        listenInProgress.current = false
        setStatus('Audio recording failed. Try again.')
      }
      recorder.onstop = async () => {
        finishRecording()
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })
        setStatus('Transcribing partner…')
        try {
          const result = await transcribePartner(blob)
          if (result.transcript.trim()) {
            setPartner(result.transcript)
            setStatus('')
          } else {
            setStatus('No speech was detected. Try again.')
          }
        } catch (error) {
          setStatus(error instanceof Error ? error.message : 'Transcription failed')
        } finally {
          listenInProgress.current = false
        }
      }
      recorder.start()
      recorderRef.current = recorder
      stopTimer = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, RECORDING_LIMIT_MS)
      setListening(true)
      setStatus('Listening to partner… press again to stop.')
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      listenInProgress.current = false
      setStatus('Could not start recording. Check microphone access and try again.')
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <p className="eyebrow">Eye-gaze communicator</p>
          <h1>Iksha</h1>
        </div>
        <div className="header-actions">
          <label className="dwell-control">
            Dwell {dwellMs} ms
            <input
              type="range"
              min={600}
              max={1500}
              step={50}
              value={dwellMs}
              onChange={(event) => setDwellMs(Number(event.target.value))}
            />
          </label>
          <button type="button" onClick={() => setGazePaused((value) => !value)}>
            {gazePaused ? 'Resume gaze' : 'Pause gaze'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCalibrationOpen(true)
              gaze.setCalibrating(true)
            }}
          >
            Recalibrate
          </button>
        </div>
      </header>

      <section className="context">
        <button
          type="button"
          className={'mic' + (listening ? ' live' : '')}
          onClick={() => void toggleListen()}
        >
          {listening ? 'Stop listening' : 'Push to listen'}
        </button>
        <label className="partner-field">
          Partner
          <input
            value={partner}
            onChange={(event) => setPartner(event.target.value)}
            placeholder="What the other person said"
          />
        </label>
        <div className="language-field">
          <span>Language</span>
          <button
            type="button"
            className="language-button"
            data-gaze-id="lang-open"
            aria-haspopup="dialog"
            aria-expanded={languageOpen}
            onClick={() => setLanguageOpen(true)}
          >
            <span
              className="dwell-fill"
              style={{ transform: 'scaleX(' + (gaze.target?.id === 'lang-open' ? gaze.target.progress : 0) + ')' }}
            />
            <strong lang={languageOption(language).code}>{languageOption(language).native}</strong>
            <span>{languageOption(language).label}</span>
            <span className="language-change">Change</span>
          </button>
        </div>
        <button type="button" onClick={() => setVocabOpen(true)}>Personal vocabulary</button>
      </section>

      <section className="said">
        <div>
          <span className="keys-label">Already said</span>
          <p>{alreadySaid.length ? alreadySaid.join(' · ') : 'Nothing spoken yet'}</p>
        </div>
        <button type="button" onClick={() => setAlreadySaid([])}>Reset turn</button>
      </section>

      {status && <p className="status" role="status">{status}</p>}
      {gaze.error && <p className="status" role="status">{gaze.error}</p>}

      <CandidateBar candidates={candidates} loading={loading} target={gaze.target} onPick={pickCandidate} />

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

      <DwellKeyboard
        keys={keys}
        spellMode={spellMode}
        target={gaze.target}
        onLetter={appendLetter}
        onSpace={addSpace}
        onBackspace={backspace}
        onClear={clearKeys}
        onSpellHint={startSpellHint}
        onExpand={() => void runExpand(keys)}
      />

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
          setLanguage(next)
          setLanguageOpen(false)
        }}
        onClose={() => setLanguageOpen(false)}
      />

      <CalibrationModal
        open={calibrationOpen}
        onRecord={gaze.recordCalibrationPoint}
        onReset={gaze.resetCalibration}
        onClose={() => {
          setCalibrationOpen(false)
          gaze.setCalibrating(false)
        }}
      />
    </div>
  )
}
