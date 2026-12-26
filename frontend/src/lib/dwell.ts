// A camera may only produce a few predictions per second. Pause on brief
// losses and cap credit per frame so a slow camera still needs several hits.
export function createDwell() {
  let active: string | null = null
  let lastMatch = 0
  let elapsed = 0
  let interrupted = false
  let locked = false
  let resumeAt = 0

  return (id: string | null, now: number, duration: number) => {
    if (now < resumeAt) return null
    const gap = now - lastMatch
    if (gap > 550 || (id && active !== id && gap >= 160)) {
      active = null
      locked = false
      elapsed = 0
    }
    if (!id || (active && active !== id)) {
      interrupted = true
      return null
    }
    if (active && !interrupted) elapsed += Math.min(gap, 250)
    active = id
    lastMatch = now
    interrupted = false
    const fire = !locked && elapsed >= duration
    if (fire) {
      locked = true
      resumeAt = now + 400
      lastMatch = resumeAt
    }
    return { id, progress: Math.min(1, elapsed / duration), fire }
  }
}
