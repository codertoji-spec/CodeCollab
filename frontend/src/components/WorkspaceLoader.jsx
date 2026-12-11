import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

const STAGES = [
  'Connecting to room…',
  'Syncing Yjs workspace…',
  'Establishing PQ-E2E tunnel…',
  'Preparing editor…',
]

function createParticleTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.75)')
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        for (const key in m) {
          const v = m[key]
          if (v && v.isTexture) v.dispose()
        }
        m.dispose()
      }
    }
  })
}

export default function WorkspaceLoader({ message }) {
  const mountRef = useRef(null)
  const reducedMotion = useReducedMotion()
  const [stageIndex, setStageIndex] = useState(0)

  useEffect(() => {
    if (message) return undefined
    const timer = setInterval(() => {
      setStageIndex((prev) => (prev + 1) % STAGES.length)
    }, 1600)
    return () => clearInterval(timer)
  }, [message])

  useEffect(() => {
    const container = mountRef.current
    if (!container || typeof window === 'undefined') return undefined

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      return undefined
    }

    const width = container.clientWidth || window.innerWidth
    const height = container.clientHeight || window.innerHeight
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100)
    camera.position.set(0, 0.25, 6.2)

    const group = new THREE.Group()
    group.position.y = 0.55
    scene.add(group)

    // Core wireframe icosahedron + inner glowing core
    const coreGeo = new THREE.IcosahedronGeometry(0.68, 1)
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
    })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)
    group.add(coreMesh)

    const innerGeo = new THREE.IcosahedronGeometry(0.36, 0)
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
    })
    const innerMesh = new THREE.Mesh(innerGeo, innerMat)
    group.add(innerMesh)

    // Orbital constellation particles
    const COUNT = 260
    const positions = new Float32Array(COUNT * 3)
    const colors = new Float32Array(COUNT * 3)
    const baseRadii = new Float32Array(COUNT)
    const angles = new Float32Array(COUNT)
    const speeds = new Float32Array(COUNT)
    const tilts = new Float32Array(COUNT)

    const gold = new THREE.Color(0xfacc15)
    const emerald = new THREE.Color(0x10b981)
    const sky = new THREE.Color(0x38bdf8)

    for (let i = 0; i < COUNT; i++) {
      const r = 1.25 + Math.random() * 2.1
      const a = Math.random() * Math.PI * 2
      const tilt = (Math.random() - 0.5) * 1.4
      baseRadii[i] = r
      angles[i] = a
      speeds[i] = (0.28 + (1 / r) * 0.55) * (i % 2 === 0 ? 1 : 0.85)
      tilts[i] = tilt

      positions[i * 3] = Math.cos(a) * r
      positions[i * 3 + 1] = Math.sin(a * 2 + tilt) * 0.45 + tilt * 0.55
      positions[i * 3 + 2] = Math.sin(a) * r

      const c = i % 5 === 0 ? sky : i % 2 === 0 ? gold : emerald
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }

    const particleGeo = new THREE.BufferGeometry()
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

    const spriteTex = createParticleTexture()
    const particleMat = new THREE.PointsMaterial({
      size: 0.14,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const points = new THREE.Points(particleGeo, particleMat)
    group.add(points)

    // Constellation connections between close particles (first 70 nodes)
    const LINE_NODES = 70
    const MAX_SEGMENTS = 180
    const linePositions = new Float32Array(MAX_SEGMENTS * 6)
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3))
    lineGeo.setDrawRange(0, 0)
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const lines = new THREE.LineSegments(lineGeo, lineMat)
    group.add(lines)

    const clock = new THREE.Clock()

    const renderFrame = (dt, elapsed) => {
      if (!reducedMotion) {
        coreMesh.rotation.y += dt * 0.55
        coreMesh.rotation.x += dt * 0.25
        innerMesh.rotation.y -= dt * 0.85
        const pulse = 1 + Math.sin(elapsed * 2.4) * 0.08
        innerMesh.scale.setScalar(pulse)

        const posAttr = particleGeo.getAttribute('position')
        const arr = posAttr.array
        const breathe = 1 + Math.sin(elapsed * 1.4) * 0.08

        for (let i = 0; i < COUNT; i++) {
          angles[i] += dt * speeds[i]
          const r = baseRadii[i] * breathe
          const a = angles[i]
          const t = tilts[i]
          arr[i * 3] = Math.cos(a) * r
          arr[i * 3 + 1] = Math.sin(a * 1.5 + t) * 0.5 + t * 0.45
          arr[i * 3 + 2] = Math.sin(a) * r
        }
        posAttr.needsUpdate = true

        // Update constellation edges
        let seg = 0
        const maxDistSq = 1.05 * 1.05
        for (let i = 0; i < LINE_NODES && seg < MAX_SEGMENTS; i++) {
          const ax = arr[i * 3]
          const ay = arr[i * 3 + 1]
          const az = arr[i * 3 + 2]
          for (let j = i + 1; j < LINE_NODES && seg < MAX_SEGMENTS; j++) {
            const dx = ax - arr[j * 3]
            const dy = ay - arr[j * 3 + 1]
            const dz = az - arr[j * 3 + 2]
            if (dx * dx + dy * dy + dz * dz < maxDistSq) {
              const base = seg * 6
              linePositions[base] = ax
              linePositions[base + 1] = ay
              linePositions[base + 2] = az
              linePositions[base + 3] = arr[j * 3]
              linePositions[base + 4] = arr[j * 3 + 1]
              linePositions[base + 5] = arr[j * 3 + 2]
              seg++
            }
          }
        }
        lineGeo.setDrawRange(0, seg * 2)
        lineGeo.getAttribute('position').needsUpdate = true
      }

      renderer.render(scene, camera)
    }

    if (reducedMotion) {
      renderFrame(0, 0)
    } else {
      renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 1 / 30)
        const elapsed = clock.getElapsedTime()
        renderFrame(dt, elapsed)
      })
    }

    const handleResize = () => {
      if (!container) return
      const w = container.clientWidth || window.innerWidth
      const h = container.clientHeight || window.innerHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      if (reducedMotion) renderFrame(0, 0)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      renderer.setAnimationLoop(null)
      disposeObject(scene)
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [reducedMotion])

  const statusText = message || STAGES[stageIndex]

  return (
    <div
      role="status"
      aria-live="polite"
      className="h-screen w-full bg-dark-900 relative overflow-hidden flex flex-col items-center justify-end pb-20 px-4"
    >
      {/* 3D Particle Constellation Canvas */}
      <div ref={mountRef} aria-hidden="true" className="absolute inset-0 pointer-events-none" />

      {/* Foreground HUD */}
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center"
      >
        <h2 className="text-base font-semibold text-slate-100 tracking-tight mb-1">
          Loading workspace
        </h2>

        <div className="h-5 flex items-center justify-center overflow-hidden mb-4">
          <AnimatePresence mode="wait">
            <motion.p
              key={statusText}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="text-xs font-mono text-slate-400"
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        <Link
          to="/dashboard"
          className="text-xs text-slate-500 hover:text-slate-200 transition-colors"
        >
          ← Back to Dashboard
        </Link>
      </motion.div>
    </div>
  )
}
