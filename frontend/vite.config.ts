import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  // credentialless lets the browser fetch the Hugging Face GGUF, which does not send CORP.
  'Cross-Origin-Embedder-Policy': 'credentialless',
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: /^@mediapipe\/face_mesh$/,
        replacement: fileURLToPath(new URL('./src/lib/faceMesh.ts', import.meta.url)),
      },
    ],
  },
  server: {
    headers: isolationHeaders,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: false,
          ws: true,
      },
    },
  },
  preview: {
    headers: isolationHeaders,
  },
})
