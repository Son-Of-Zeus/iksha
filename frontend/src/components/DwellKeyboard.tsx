import type { GazeTarget } from '../hooks/useWebGazer'

const ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

interface Props {
  keys: string
  spellMode: boolean
  target: GazeTarget | null
  onLetter: (letter: string) => void
  onSpace: () => void
  onBackspace: () => void
  onClear: () => void
  onSpellHint: () => void
  onExpand: () => void
}

function fill(target: GazeTarget | null, id: string): number {
  return target?.id === id ? target.progress : 0
}

export function DwellKeyboard({
  keys,
  spellMode,
  target,
  onLetter,
  onSpace,
  onBackspace,
  onClear,
  onSpellHint,
  onExpand,
}: Props) {
  return (
    <section className="keyboard" aria-label="Phonetic dwell keyboard">
      <div className="keys-readout" aria-live="polite">
        <span className="keys-label">Keys</span>
        <strong>{keys || '—'}</strong>
        {spellMode && <span className="spell-flag">Spell one word, then Space</span>}
      </div>
      {ROWS.map((row) => (
        <div className="key-row" key={row.join('')}>
          {row.map((letter) => {
            const id = 'key-' + letter
            return (
              <button
                key={letter}
                type="button"
                className="key"
                data-gaze-id={id}
                onClick={() => onLetter(letter)}
              >
                <span className="dwell-fill" style={{ transform: 'scaleX(' + fill(target, id) + ')' }} />
                {letter.toUpperCase()}
              </button>
            )
          })}
        </div>
      ))}
      <div className="key-row actions">
        {[
          { id: 'key-space', label: 'Space', action: onSpace },
          { id: 'key-backspace', label: 'Backspace', action: onBackspace },
          { id: 'key-clear', label: 'Clear', action: onClear },
          { id: 'key-spell', label: spellMode ? 'Spelling…' : 'Spell Word Hint', action: onSpellHint },
          { id: 'key-expand', label: 'Expand', action: onExpand },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={'key action' + (item.id === 'key-spell' && spellMode ? ' active' : '')}
            data-gaze-id={item.id}
            onClick={item.action}
          >
            <span className="dwell-fill" style={{ transform: 'scaleX(' + fill(target, item.id) + ')' }} />
            {item.label}
          </button>
        ))}
      </div>
    </section>
  )
}
