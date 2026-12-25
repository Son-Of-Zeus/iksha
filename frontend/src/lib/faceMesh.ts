// MediaPipe's classic script provides a browser global. TensorFlow imports it as a module.
export const FaceMesh = (globalThis as typeof globalThis & { FaceMesh?: unknown }).FaceMesh
