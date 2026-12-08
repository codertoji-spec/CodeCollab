import { defineConfig } from 'vite'
import serverPages from './server/pages.mjs'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), serverPages()],
  // Keep Monaco's worker URLs relative to their source modules during development.
  optimizeDeps: { exclude: ['monaco-editor', 'y-monaco'] },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          // React core — cached separately; rarely changes
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          // Monaco editor — very large, always lazy-loaded anyway
          'vendor-monaco': ['@monaco-editor/react', 'monaco-editor'],
          // Three.js / OGL — used only on Landing page shaders
          'vendor-three': ['three', 'ogl'],
          // Yjs CRDT + bindings
          'vendor-yjs': ['yjs', 'y-monaco'],
          // Socket.io client
          'vendor-socket': ['socket.io-client'],
          // Post-Quantum Cryptography (ML-KEM-768, ML-DSA-65, X25519, AES-GCM)
          'vendor-pqc': [
            '@noble/post-quantum/ml-kem.js',
            '@noble/post-quantum/ml-dsa.js',
            '@noble/curves/ed25519.js',
            '@noble/ciphers/aes.js',
            '@noble/hashes/hkdf.js',
            '@noble/hashes/sha2.js',
          ],
        },
      },
    },
  },
})
