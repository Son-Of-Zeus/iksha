import { useCallback, useEffect, useRef, useState } from 'react'
import webgazer from 'webgazer'

export interface GazeTarget {
  id: string
  progress: number
}

interface Options {
  dwellMs: number
  enabled: boolean
  onDwell: (id: string) => void
}

function gazeElement(x: number, y: number): HTMLElement | null {
  const node = document.elementFromPoint(x, y)
  if (!(node instanceof Element)) return null
  return node.closest('[data-gaze-id]') as HTMLElement | null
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

export function useWebGazer({ dwellMs, enabled, onDwell }: Options) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<GazeTarget | null>(null)
  const [calibrating, setCalibrating] = useState(false)

  const dwellMsRef = useRef(dwellMs)
  const enabledRef = useRef(enabled)
  const onDwellRef = useRef(onDwell)
  const calibratingRef = useRef(calibrating)
  const activeId = useRef<string | null>(null)
  const startedAt = useRef<number>(0)
  const lockedId = useRef<string | null>(null)

  dwellMsRef.current = dwellMs
  enabledRef.current = enabled
  onDwellRef.current = onDwell
  calibratingRef.current = calibrating

  useEffect(() => {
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
  }, [])

  useEffect(() => {
    if (!ready) return
    webgazer.setGazeListener((data) => {
      if (!data || !enabledRef.current || calibratingRef.current) {
        activeId.current = null
        setTarget(null)
        return
      }
      const element = gazeElement(data.x, data.y)
      const id = element?.dataset.gazeId ?? null
      const now = performance.now()

      if (!id) {
        activeId.current = null
        lockedId.current = null
        setTarget(null)
        return
      }

      if (lockedId.current === id) {
        setTarget({ id, progress: 1 })
        return
      }
      if (lockedId.current && lockedId.current !== id) {
        lockedId.current = null
      }

      if (activeId.current !== id) {
        activeId.current = id
        startedAt.current = now
        setTarget({ id, progress: 0 })
        return
      }

      const progress = Math.min(1, (now - startedAt.current) / dwellMsRef.current)
      setTarget({ id, progress })
      if (progress >= 1) {
        lockedId.current = id
        onDwellRef.current(id)
      }
    })
    return () => {
      try {
        webgazer.clearGazeListener()
      } catch {
        // ignore
      }
    }
  }, [ready])

  const recordCalibrationPoint = useCallback((x: number, y: number) => {
    if (ready) webgazer.recordScreenPosition(x, y, 'click')
  }, [ready])

  const resetCalibration = useCallback(async () => {
    try {
      await webgazer.clearData()
    } catch {
      // ignore
    }
  }, [])

  return {
    ready,
    error,
    target,
    calibrating,
    setCalibrating,
    recordCalibrationPoint,
    resetCalibration,
  }
}
