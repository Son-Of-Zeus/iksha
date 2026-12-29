import { useLayoutEffect, useRef } from 'react'
import type { ExpandMode } from '../lib/localExpand'

interface Props {
  mode: ExpandMode
  step: 'choose' | 'loading' | 'failed'
  progress: { text: string; percent: number }
  onHosted: () => void
  onLocal: () => void
}

export function ModelPicker({ mode, step, progress, onHosted, onLocal }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const choosing = step === 'choose'
  const failed = step === 'failed'

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog closedby="none" className="model-picker" ref={dialog} aria-labelledby="model-title" onCancel={(event) => event.preventDefault()}>
      <h2 id="model-title">{choosing ? 'Choose a suggestion model' : failed ? 'Local model unavailable' : 'Preparing local model'}</h2>
      {choosing ? (
        <>
          <p>You can change this later in Settings.</p>
          <div className="model-options">
            <button type="button" onClick={onHosted} autoFocus={mode === 'hosted'}>
              <strong>Hosted API</strong>
              <span>Use Sarvam online in all supported languages. No download required.</span>
            </button>
            <button type="button" onClick={onLocal} autoFocus={mode === 'local'}>
              <strong>Local model</strong>
              <span>Get English suggestions on this device. Requires WebGPU and a one-time 1.55 GB download.</span>
            </button>
          </div>
        </>
      ) : (
        <>
          {!failed && (
            <div className="model-progress">
              <span>English · 1.55 GB</span>
              <strong>{progress.percent}%</strong>
              <progress aria-label="Model download" max={100} value={progress.percent} />
            </div>
          )}
          <p role="status">{progress.text}</p>
          <button type="button" className="use-hosted" onClick={onHosted}>
            {failed ? 'Use Hosted API' : 'Switch to Hosted API'}
          </button>
        </>
      )}
    </dialog>
  )
}
