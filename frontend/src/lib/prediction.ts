// Use the same viewport coordinates for the cursor and hit testing.
export function showPrediction(dot: HTMLElement | null, data: { x: number; y: number } | null) {
  const visible =
    data && data.x >= 0 && data.y >= 0 && data.x < window.innerWidth && data.y < window.innerHeight
  if (dot) {
    dot.hidden = !visible
    if (visible) dot.style.transform = `translate3d(${data.x}px, ${data.y}px, 0)`
  }
  return visible ? data : null
}
