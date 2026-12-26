// Ignore short excursions, but only count time between consecutive matches.
export function createDwell() {
  let active: string | null = null
  let lastMatch = 0
  let elapsed = 0
  let interrupted = false
  let locked = false
  let resumeAt = 0

  return (id: string | null, now: number, duration: number) => {
    if (now < resumeAt) return null
    if (now - lastMatch > 300 || (active !== id && now - lastMatch >= 160)) {
      active = null
      locked = false
      elapsed = 0
    }
    if (!id || (active && active !== id)) {
      interrupted = true
      return null
    }
    if (active && !interrupted) elapsed += now - lastMatch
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
