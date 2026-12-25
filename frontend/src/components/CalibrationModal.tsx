import { useMemo, useState } from 'react'

const POINTS = [
  { x: 8, y: 10 },
  { x: 50, y: 10 },
  { x: 92, y: 10 },
  { x: 8, y: 50 },
  { x: 50, y: 50 },
  { x: 92, y: 50 },
  { x: 8, y: 90 },
  { x: 50, y: 90 },
  { x: 92, y: 90 },
]

interface Props {
  open: boolean
  onRecord: (x: number, y: number) => void
  onReset: () => Promise<void>
  onClose: () => void
}

export function CalibrationModal({ open, onRecord, onReset, onClose }: Props) {
  const [index, setIndex] = useState(0)
  const [clicks, setClicks] = useState(0)
  const point = POINTS[index]
  const done = index >= POINTS.length

  const label = useMemo(() => {
    if (done) return 'Calibration complete'
    return 'Look at the dot, then press it. Point ' + (index + 1) + ' of 9'
  }, [done, index])

  if (!open) return null

  return (
    <div className="calibration" role="dialog" aria-modal="true" aria-label="Gaze calibration">
      <div className="calibration-banner">
        <p>{label}</p>
        <div className="calibration-actions">
          <button
            type="button"
            onClick={() => {
              void onReset()
              setIndex(0)
              setClicks(0)
            }}
          >
            Restart
          </button>
          <button type="button" onClick={onClose}>
            {done ? 'Done' : 'Skip for now'}
          </button>
        </div>
      </div>
      {!done && point && (
        <button
          type="button"
          className="calibration-dot"
          style={{ left: point.x + '%', top: point.y + '%' }}
          aria-label={'Calibration point ' + (index + 1)}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            onRecord(rect.left + rect.width / 2, rect.top + rect.height / 2)
            const nextClicks = clicks + 1
            if (nextClicks >= 3) {
              setClicks(0)
              setIndex((value) => value + 1)
            } else {
              setClicks(nextClicks)
            }
          }}
        >
          <span>{clicks + 1}/3</span>
        </button>
      )}
    </div>
  )
}
