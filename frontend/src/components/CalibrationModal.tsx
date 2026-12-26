import { useEffect, useRef, useState } from 'react'
import webgazer from 'webgazer'
import { createGazeSelection } from '../lib/gazeSelection'
import type { GazeTarget } from '../hooks/useWebGazer'
import { assessCalibration, calibrationSampler, center, type Check, type Point } from '../lib/calibration'
import { homeKeys, letterKeys } from '../lib/keyboard'

const training = homeKeys.length + letterKeys.length
// Revisit the corners, middle and Delete, then cross both rows of letters.
const checks = [
  ...[4, 0, 8, 2, 6, 7].map((index) => ({ letters: false, index })),
  ...[2, 3, 1].map((index) => ({ letters: true, index })),
]
const minimumHits = 7

export function CalibrationModal({
  dwellMs,
  onClose,
}: {
  dwellMs: number
  onClose: (offset: Point | null) => void
}) {
  const [preview, setPreview] = useState<GazeTarget | null>(null)
  const results = useRef<Check[]>([])
  const [report, setReport] = useState<ReturnType<typeof assessCalibration> | null>(null)
  const [step, setStep] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [missing, setMissing] = useState(false)
  const marker = useRef<HTMLSpanElement>(null)
  const dot = useRef<HTMLDivElement>(null)
  const check = checks[step - training]
  const letters = !report && (check?.letters ?? step >= homeKeys.length)
  const labels = letters ? letterKeys : homeKeys
  const index = report ? -1 : (check?.index ?? (letters ? step - homeKeys.length : step))
  const passed = report && report.hits >= minimumHits

  function restart() {
    results.current = []
    setReport(null)
    setPreview(null)
    setAttempt((value) => value + 1)
    setStep(0)
    setMissing(false)
  }

  useEffect(() => {
    window.addEventListener('resize', restart)
    return () => window.removeEventListener('resize', restart)
  }, [])

  useEffect(() => {
    let disposed = false
    const sample = calibrationSampler(performance.now(), check ? 5 : 3)
    const samples: Point[] = []
    const select = report && createGazeSelection(dot.current, report.offset, dwellMs, 'preview')
    async function start() {
      if (step === 0) await webgazer.clearData()
      if (disposed) return
      webgazer.setGazeListener((data) => {
        if (select) {
          setPreview(select(data, performance.now()))
          return
        }
        const target = marker.current?.parentElement
        if (!target || document.hidden) return
        const result = sample(performance.now(), () => {
          if (check) {
            if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return false
            samples.push({ x: data.x, y: data.y })
            return true
          }
          const { x, y } = center(target.getBoundingClientRect())
          // Predictions are null until the first training sample. Check that
          // WebGazer actually accepted eye features before advancing.
          const regression = webgazer.getRegression()[0]
          const before = regression.getData().length
          webgazer.recordScreenPosition(x, y, 'click')
          return regression.getData().length > before
        })
        if (!result) return
        setMissing(result === 'missing')
        if (result !== 'complete') return
        if (check) {
          results.current.push({ bounds: target.getBoundingClientRect(), samples })
          if (results.current.length === checks.length) {
            setReport(assessCalibration(results.current))
            return
          }
        }
        setStep((value) => value + 1)
      })
    }
    void start()
    return () => {
      disposed = true
      webgazer.clearGazeListener()
    }
  }, [attempt, step, check, report, dwellMs])

  return (
    <div className="app calibration" role="dialog" aria-modal="true" aria-label="Gaze calibration">
      <header className="topbar">
        <h1>Iksha</h1>
        <div className="header-actions">
          <button onClick={restart}>Restart</button>
          <button onClick={() => onClose(passed ? report.offset : null)}>{passed ? 'Done' : 'Cancel'}</button>
        </div>
      </header>
      <div className="keys-readout" aria-live="polite">
        <span>
          {report
            ? `${report.hits} of ${checks.length} targets matched`
            : missing
              ? 'Eyes not detected'
              : 'Follow the gold dot'}
        </span>
      </div>
      <div className="status">
        {report
          ? passed
            ? 'Fill a key bar to test. Select Done to type.'
            : 'Need 7 matches. Keep your head still and select Restart.'
          : missing
            ? 'Face the camera. Keep your eyes visible.'
            : check
              ? `Accuracy check · ${step - training + 1} of ${checks.length} · Follow the dot`
              : `${letters ? 'Letters' : 'Keyboard'} · ${step + 1} of ${training} · No clicks needed`}
      </div>
      <section className={'keyboard' + (letters ? ' subpage' : '')}>
        {labels.map((label, i) => (
          <div
            key={label}
            data-gaze-id={report ? label : undefined}
            className={'key ' + (i === index || preview?.id === label ? 'tracking' : '')}
          >
            {preview?.id === label && (
              <span className="dwell-fill" style={{ transform: `scaleX(${preview.progress})` }} />
            )}
            {i === index ? <span className="calibration-dot" ref={marker} aria-label={label} /> : label}
          </div>
        ))}
      </section>
      {report && <div className="gaze-dot" hidden ref={dot} aria-hidden="true" />}
    </div>
  )
}
