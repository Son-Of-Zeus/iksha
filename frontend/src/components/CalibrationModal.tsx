import { useEffect, useRef, useState } from 'react'
import webgazer from 'webgazer'
import { showPrediction } from '../lib/prediction'
import { calibrationSampler, center } from '../lib/calibration'
import { homeKeys, letterKeys } from '../lib/keyboard'

const total = homeKeys.length + letterKeys.length

export function CalibrationModal({ onClose }: { onClose: (done: boolean) => void }) {
  const [step, setStep] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [missing, setMissing] = useState(false)
  const marker = useRef<HTMLSpanElement>(null)
  const dot = useRef<HTMLDivElement>(null)
  const done = step === total
  const letters = step >= homeKeys.length && !done
  const labels = letters ? letterKeys : homeKeys
  const index = letters ? step - homeKeys.length : step

  function restart() {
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
    const sample = calibrationSampler(performance.now())
    async function start() {
      if (step === 0) await webgazer.clearData()
      if (disposed) return
      webgazer.setGazeListener((data) => {
        if (done) {
          showPrediction(dot.current, data)
          return
        }
        const target = marker.current
        if (!target || document.hidden) return
        const result = sample(performance.now(), () => {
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
        if (result === 'complete') setStep((value) => value + 1)
      })
    }
    void start()
    return () => {
      disposed = true
      webgazer.clearGazeListener()
    }
  }, [attempt, step, done])

  return (
    <div className="app calibration" role="dialog" aria-modal="true" aria-label="Gaze calibration">
      <header className="topbar">
        <h1>Iksha</h1>
        <div className="header-actions">
          <button onClick={restart}>Restart</button>
          <button onClick={() => onClose(done)}>{done ? 'Done' : 'Cancel'}</button>
        </div>
      </header>
      <div className="keys-readout" aria-live="polite">
        <span>{done ? 'Check the blue dot' : missing ? 'Eyes not detected' : 'Follow the gold dot'}</span>
      </div>
      <div className="status">
        {done
          ? 'Look at several keys. Choose Done or Restart.'
          : missing
            ? 'Face the camera. Keep your eyes visible.'
            : `${letters ? 'Letters' : 'Keyboard'} · ${step + 1} of ${total} · No clicks needed`}
      </div>
      <section className={'keyboard' + (letters ? ' subpage' : '')}>
        {labels.map((label, i) => (
          <div key={label} className={'key ' + (i === index ? 'tracking' : '')}>
            {i === index ? <span className="calibration-dot" ref={marker} aria-label={label} /> : label}
          </div>
        ))}
      </section>
      {done && <div className="gaze-dot" hidden ref={dot} aria-hidden="true" />}
    </div>
  )
}
