// Leave time for the eyes to move. Take three distinct frames per key.
// 15 keys × 3 samples fits WebGazer's 50-click regression window.
export function calibrationSampler(start: number) {
  let next = start + 950
  let count = 0
  return (now: number, capture: () => boolean) => {
    if (count === 3 || now < next) return
    if (!capture()) {
      next = now + 450
      return 'missing'
    }
    next = now + 160
    count++
    return count === 3 ? 'complete' : 'sampling'
  }
}

export function center(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}
