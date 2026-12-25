import type { Candidate } from '../lib/types'
import type { GazeTarget } from '../hooks/useWebGazer'

interface Props {
  candidates: Candidate[]
  loading: boolean
  target: GazeTarget | null
  onPick: (candidate: Candidate) => void
}

export function CandidateBar({ candidates, loading, target, onPick }: Props) {
  const slots = [0, 1, 2]
  return (
    <section className="candidates" aria-label="Top 3 expansions">
      {slots.map((index) => {
        const candidate = candidates[index]
        const id = 'candidate-' + (index + 1)
        const progress = target?.id === id ? target.progress : 0
        const confidence = candidate?.confidence
        return (
          <button
            key={id}
            type="button"
            className={'candidate' + (candidate ? '' : ' empty')}
            data-gaze-id={candidate ? id : undefined}
            disabled={!candidate}
            onClick={() => candidate && onPick(candidate)}
          >
            <span className="dwell-fill" style={{ transform: 'scaleX(' + progress + ')' }} />
            <span className="candidate-index">{index + 1}</span>
            {candidate ? (
              <>
                <span className="candidate-native">{candidate.native_text}</span>
                <span className="candidate-roman">{candidate.romanized_text}</span>
                <span className="candidate-meta">
                  {candidate.english_gloss}
                  {typeof confidence === 'number' ? ' · ' + Math.round(confidence * 100) + '%' : ''}
                </span>
                {typeof confidence === 'number' && (
                  <span className="confidence-track" aria-hidden="true">
                    <span style={{ width: Math.round(confidence * 100) + '%' }} />
                  </span>
                )}
              </>
            ) : (
              <span className="candidate-placeholder">{loading ? 'Finding sentences…' : 'Suggestions appear here'}</span>
            )}
          </button>
        )
      })}
    </section>
  )
}
