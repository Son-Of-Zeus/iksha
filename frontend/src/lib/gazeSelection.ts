import { createTracker, type Point } from './calibration.ts'
import { createDwell } from './dwell.ts'
import { showPrediction } from './prediction.ts'

export function createGazeSelection(
  cursor: HTMLElement | null,
  offset: Point,
  dwellMs: number,
  mode: 'preview' | 'typing',
  scope?: string,
) {
  const track = createTracker(offset)
  const dwell = createDwell()
  return (data: Point | null, now: number) => {
    const point = showPrediction(cursor, track(data, now))
    const hit = point && document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-gaze-id]')
    const element = scope && !hit?.closest(scope) ? null : hit
    const result = dwell(element?.dataset.gazeId ?? null, now, dwellMs)
    if (result?.fire && mode === 'typing') element?.click()
    return result
  }
}
