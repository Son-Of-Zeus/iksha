import type { Point } from '../lib/calibration'
import { showPrediction } from '../lib/prediction'
import { useEffect, useRef, useState } from 'react'
import { createGazeSelection } from '../lib/gazeSelection'
import webgazer from 'webgazer'

export interface GazeTarget {
  id: string
  progress: number
}

interface Options {
  dwellMs: number
  enabled: boolean
  offset: Point | null
  start: boolean
  targetScope?: string
}

// WebGazer stores its video and prediction loop in a module-wide singleton.
let gazeStartup = Promise.resolve()

function stopWebGazer() {
  webgazer.pause()
  webgazer.removeMouseEventListeners()
  const video = document.getElementById(webgazer.params.videoElementId)
  if (video instanceof HTMLVideoElement && video.srcObject instanceof MediaStream) {
    video.srcObject.getTracks().forEach((track) => track.stop())
    video.srcObject = null
  }
  if (document.getElementById(webgazer.params.gazeDotId)) {
    webgazer.end()
  } else {
    // A failed startup can leave the preview container without a gaze dot.
    document.getElementById(webgazer.params.videoContainerId)?.remove()
  }
}

export function useWebGazer({ dwellMs, enabled, offset, start, targetScope }: Options) {
  const dot = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<GazeTarget | null>(null)
  useEffect(() => {
    if (!start) return
    let disposed = false
    let running = false

    gazeStartup = gazeStartup.then(async () => {
      if (disposed) return

      try {
        webgazer.params.faceMeshSolutionPath = import.meta.env.BASE_URL + 'mediapipe/face_mesh'
        webgazer.saveDataAcrossSessions(false)
        webgazer.applyKalmanFilter(true)
        webgazer.showVideoPreview(false)
        webgazer.showPredictionPoints(false)
        await webgazer.begin(() => {})
        if (disposed) {
          stopWebGazer()
          return
        }
        webgazer.removeMouseEventListeners()
        running = true
        setReady(true)
      } catch {
        stopWebGazer()
        if (!disposed) {
          setError('Webcam gaze could not start. Physical keyboard typing still works.')
        }
      }
    })

    return () => {
      disposed = true
      if (running) stopWebGazer()
    }
  }, [start])

  useEffect(() => {
    if (!ready || !enabled || !offset) return
    const cursor = dot.current
    const select = createGazeSelection(cursor, offset, dwellMs, 'typing', targetScope)
    webgazer.setGazeListener((data) => setTarget(select(data, performance.now())))
    return () => {
      try {
        showPrediction(cursor, null)
        setTarget(null)
        webgazer.clearGazeListener()
      } catch {
        // ignore
      }
    }
  }, [ready, enabled, offset, dwellMs, targetScope])

  return { ready, error, target, dot }
}
