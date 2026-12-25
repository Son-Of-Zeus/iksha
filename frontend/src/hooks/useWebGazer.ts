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
  const started = useRef(false)

  dwellMsRef.current = dwellMs
  enabledRef.current = enabled
  onDwellRef.current = onDwell
  calibratingRef.current = calibrating

  const start = useCallback(async () => {
    if (started.current) return
    started.current = true
    try {
      webgazer.params.faceMeshSolutionPath = '/mediapipe/face_mesh'
      webgazer.saveDataAcrossSessions(false)
      webgazer.applyKalmanFilter(true)
      webgazer.showVideoPreview(false)
      webgazer.showVideo(false)
      webgazer.showPredictionPoints(false)
      webgazer.showFaceOverlay(false)
      webgazer.showFaceFeedbackBox(false)
      await webgazer.begin(() => {
        setError('Camera access failed. You can still type with the physical keyboard.')
      })
      webgazer.removeMouseEventListeners()
      webgazer.showVideoPreview(false)
      webgazer.showPredictionPoints(false)
      setReady(true)
      setError(null)
    } catch {
      started.current = false
      setError('Webcam gaze could not start. Physical keyboard typing still works.')
    }
  }, [])

  useEffect(() => {
    void start()
    return () => {
      try {
        webgazer.end()
      } catch {
        // ignore shutdown errors
      }
      started.current = false
    }
  }, [start])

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
    webgazer.recordScreenPosition(x, y, 'click')
  }, [])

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
    start,
  }
}
