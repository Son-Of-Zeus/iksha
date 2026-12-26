// Leave time for the eyes to move. Take three distinct frames per key.
// 15 keys × 3 samples fits WebGazer's 50-click regression window.
export function calibrationSampler(start: number, frames = 3) {
  let next = start + 950
  let count = 0
  return (now: number, capture: () => boolean) => {
    if (count === frames || now < next) return
    if (!capture()) {
      next = now + 450
      return 'missing'
    }
    next = now + 160
    count++
    return count === frames ? 'complete' : 'sampling'
  }
}

export function center(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

export type Point = { x: number; y: number }
export type Check = { bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>; samples: Point[] }

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return (sorted[middle] + sorted[sorted.length - 1 - middle]) / 2
}

function estimateOffset(checks: Check[]): Point {
  const errors = checks.map(({ bounds, samples }) => {
    const target = center(bounds)
    return {
      x: target.x - median(samples.map((p) => p.x)),
      y: target.y - median(samples.map((p) => p.y)),
    }
  })
  return { x: median(errors.map((p) => p.x)), y: median(errors.map((p) => p.y)) }
}

export function assessCalibration(checks: Check[]) {
  const zero = { x: 0, y: 0 }
  function score(corrections: Point[]) {
    return checks.filter(({ bounds, samples }, i) => {
      const target = center(bounds)
      // Require a majority inside the key, with a small margin for jitter.
      const hits = samples.filter(
        (p) =>
          Math.abs(p.x + corrections[i].x - target.x) <= bounds.width * 0.45 &&
          Math.abs(p.y + corrections[i].y - target.y) <= bounds.height * 0.45,
      )
      return hits.length > samples.length / 2
    }).length
  }
  const baseline = score(checks.map(() => zero))
  // Each target must be predictable from the other targets alone.
  const heldOut = score(checks.map((_, i) => estimateOffset(checks.filter((_, j) => i !== j))))
  const offset = estimateOffset(checks)
  const adjusted = score(checks.map(() => offset))
  const hits = Math.min(heldOut, adjusted)
  return hits > baseline ? { hits, offset } : { hits: baseline, offset: zero }
}

// Discard single-frame spikes. Reset after tracking loss or a long frame gap.
export function createTracker(offset: Point) {
  const recent: Point[] = []
  let last = 0
  return (data: Point | null, now: number): Point | null => {
    if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) {
      recent.length = 0
      return null
    }
    if (now - last > 300) recent.length = 0
    last = now
    recent.push({ x: data.x + offset.x, y: data.y + offset.y })
    if (recent.length > 3) recent.shift()
    if (recent.length < 3) return recent.at(-1)!
    return { x: median(recent.map((p) => p.x)), y: median(recent.map((p) => p.y)) }
  }
}
