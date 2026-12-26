/// <reference types="vite/client" />

declare module 'webgazer' {
  interface GazeData {
    x: number
    y: number
  }

  interface WebGazer {
    begin: (onFail?: () => void) => Promise<WebGazer>
    end: () => WebGazer
    pause: () => WebGazer
    resume: () => Promise<WebGazer>
    setGazeListener: (listener: (data: GazeData | null, elapsedTime: number) => void) => WebGazer
    clearGazeListener: () => WebGazer
    applyKalmanFilter: (val: boolean) => WebGazer
    showVideoPreview: (val: boolean) => WebGazer
    showVideo: (val: boolean) => WebGazer
    showPredictionPoints: (val: boolean) => WebGazer
    showFaceOverlay: (val: boolean) => WebGazer
    showFaceFeedbackBox: (val: boolean) => WebGazer
    saveDataAcrossSessions: (val: boolean) => WebGazer
    removeMouseEventListeners: () => WebGazer
    getRegression: () => Array<{ getData: () => unknown[] }>
    recordScreenPosition: (x: number, y: number, eventType?: string) => void
    clearData: () => Promise<void>
    params: {
      faceMeshSolutionPath: string
      videoElementId: string
      videoContainerId: string
      gazeDotId: string
    }
  }

  const webgazer: WebGazer
  export default webgazer
}
