import { useState } from 'react'
import type { GazeTarget } from '../hooks/useWebGazer'

import { actions, groups } from '../lib/keyboard'

interface Props {
  target: GazeTarget | null
  onLetter: (letter: string) => void
  onSpace: () => void
  onBackspace: () => void
  onClear: () => void
  onSpellHint: () => void
  onExpand: () => void
  onPhrases: () => void
}

export function DwellKeyboard(props: Props) {
  const [page, setPage] = useState('')
  const home = () => setPage('')
  const key = (label: string, action: () => void, style = 'action') => {
    const id = 'key-' + label
    const active = props.target?.id === id
    return (
      <button
        key={id}
        type="button"
        className={'key ' + style + (active ? ' tracking' : '')}
        data-gaze-id={id}
        onClick={action}
      >
        <span
          className="dwell-fill"
          style={{ transform: 'scaleX(' + (active ? props.target?.progress : 0) + ')' }}
        />
        {label}
      </button>
    )
  }

  return (
    <section className={'keyboard' + (page ? ' subpage' : '')} aria-label="Phonetic dwell keyboard">
      {!page ? (
        <>
          {groups.map((group) => key(group, () => setPage(group), 'group'))}
          {key(actions[0], props.onSpace)}
          {key(actions[1], props.onBackspace)}
          {key(actions[2], () => setPage('more'), 'action primary')}
        </>
      ) : page === 'more' ? (
        <>
          {key(
            'Expand',
            () => {
              home()
              props.onExpand()
            },
            'action primary',
          )}
          {key('Phrases', props.onPhrases)}
          {key('Spell word', () => {
            props.onSpellHint()
            home()
          })}
          {key('Clear all', () => setPage('confirm'), 'action danger')}
          {key('Back', home)}
        </>
      ) : page === 'confirm' ? (
        <>
          {key(
            'Clear all text',
            () => {
              props.onClear()
              home()
            },
            'action danger',
          )}
          {key('Cancel', home)}
        </>
      ) : (
        <>
          {Array.from(page, (letter) =>
            key(
              letter,
              () => {
                props.onLetter(letter)
                home()
              },
              'letter',
            ),
          )}
          {key('Back', home)}
        </>
      )}
    </section>
  )
}
