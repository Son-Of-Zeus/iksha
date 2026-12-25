import { LANGUAGES } from '../lib/phrases'
import type { GazeTarget } from '../hooks/useWebGazer'
import type { LanguageMode } from '../lib/types'

interface Props {
  open: boolean
  language: LanguageMode
  target: GazeTarget | null
  onSelect: (language: LanguageMode) => void
  onClose: () => void
}

export function LanguagePicker({ open, language, target, onSelect, onClose }: Props) {
  if (!open) return null

  const closeProgress = target?.id === 'lang-close' ? target.progress : 0

  return (
    <div className="language-overlay" role="dialog" aria-modal="true" aria-label="Choose language">
      <div className="language-panel">
        <div className="language-head">
          <h2>Choose language</h2>
          <button
            type="button"
            className="language-close"
            data-gaze-id="lang-close"
            onClick={onClose}
          >
            <span className="dwell-fill" style={{ transform: 'scaleX(' + closeProgress + ')' }} />
            Close
          </button>
        </div>
        <div className="language-grid">
          {LANGUAGES.map((item) => {
            const id = 'lang-' + item.id
            const progress = target?.id === id ? target.progress : 0
            const active = item.id === language
            return (
              <button
                key={item.id}
                type="button"
                className={'language-card' + (active ? ' active' : '')}
                data-gaze-id={id}
                aria-pressed={active}
                onClick={() => onSelect(item.id)}
              >
                <span className="dwell-fill" style={{ transform: 'scaleX(' + progress + ')' }} />
                <strong lang={item.code}>{item.native}</strong>
                <span>{item.label}</span>
                {item.hint && <small>{item.hint}</small>}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
