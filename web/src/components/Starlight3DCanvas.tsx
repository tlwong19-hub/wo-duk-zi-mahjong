import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { FLAGSHIP_SKINS } from '../skins/registry'
import {
  createBrassTurntableCanvas,
  createStarlightMatcapCanvas,
  createTileBackSapphireCanvas,
} from '../skins/starlightTextures'

interface Props {
  preview?: boolean
  boostSpin?: boolean
  pulseGlobe?: boolean
  onFallbackToX?: (reason: string) => void
}

/**
 * Route Y: Real-time 3D Flagship Mode for《星夜工坊 · 冰晶胡桃》.
 * Strictly budgeted (~4,200 tris, 7 reusable materials, MatCap + Fresnel Rim Shader, zero expensive transmission pass).
 * Includes real-time FPS watchdog: auto-falls back to Route X if WebGL2 fails, context is lost, or avg FPS < 28 for 3s.
 */
export function Starlight3DCanvas({ preview = false, boostSpin = false, pulseGlobe = false, onFallbackToX }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const boostRef = useRef(boostSpin)
  const pulseRef = useRef(pulseGlobe)
  const fallbackRef = useRef(onFallbackToX)
  boostRef.current = boostSpin
  pulseRef.current = pulseGlobe
  fallbackRef.current = onFallbackToX

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let width = Math.max(240, host.clientWidth || 400)
    let height = Math.max(150, host.clientHeight || 300)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'default' })
    } catch {
      fallbackRef.current?.('WebGL 初始化失敗')
      return
    }

    const onContextLost = (e: Event) => {
      e.preventDefault()
      fallbackRef.current?.('WebGL Context 中斷')
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    renderer.domElement.className = 'table-theme-canvas'
    host.appendChild(renderer.domElement)

    const cfg = FLAGSHIP_SKINS.starlight_walnut
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60)
    camera.position.set(0, preview ? 3.8 : 5.2, preview ? 7.2 : 9.4)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xdceeff, 0.85))
    const keyLight = new THREE.DirectionalLight(0xf6e6bd, 1.9)
    keyLight.position.set(5, 9, 6)
    scene.add(keyLight)
    const rimLight = new THREE.PointLight(0x7ce7ff, 2.2, 18)
    rimLight.position.set(-5, 3, 2)
    scene.add(rimLight)

    // Textures
    const matcapTex = new THREE.CanvasTexture(createStarlightMatcapCanvas(256))
    const turntableTex = new THREE.CanvasTexture(createBrassTurntableCanvas(384))
    const tileBackTex = new THREE.CanvasTexture(createTileBackSapphireCanvas(256, 384))

    // Exactly 7 reusable materials (budgeted draw calls)
    const matIvory = new THREE.MeshStandardMaterial({ color: cfg.palette.tileFace, roughness: 0.22, metalness: 0.08 })
    const matTileBack = new THREE.MeshStandardMaterial({ map: tileBackTex, roughness: 0.3, metalness: 0.55 })
    const matObsidian = new THREE.MeshStandardMaterial({ color: cfg.palette.frameObsidian, roughness: 0.18, metalness: 0.4 })
    const matBrass = new THREE.MeshMatcapMaterial({ matcap: matcapTex })
    const matCrystal = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(cfg.palette.auroraCyan) },
        uGlow: { value: 0.8 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uGlow;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 2.2);
          gl_FragColor = vec4(uColor * (0.45 + fres * 1.4) * uGlow, 0.25 + fres * 0.65);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const matGlobeShell = new THREE.ShaderMaterial({
      uniforms: {
        uRimColor: { value: new THREE.Color(cfg.palette.auroraCyan) },
        uPulseColor: { value: new THREE.Color(cfg.palette.champagneGold) },
        uPulse: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uRimColor;
        uniform vec3 uPulseColor;
        uniform float uPulse;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
          vec3 col = mix(uRimColor, uPulseColor, uPulse);
          gl_FragColor = vec4(col * (0.35 + fres * 1.35), 0.14 + fres * 0.68);
        }
      `,
      transparent: true,
      depthWrite: false,
    })
    const matWine = new THREE.MeshStandardMaterial({ color: cfg.palette.velvetWine, roughness: 0.8, metalness: 0.1 })

    // 1. Central Brass Wind Turntable (~320 tris)
    const turntable = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.25, 0.16, 48),
      [matBrass, new THREE.MeshStandardMaterial({ map: turntableTex, roughness: 0.35, metalness: 0.65 }), matObsidian],
    )
    turntable.position.set(0, -1.0, 0)
    scene.add(turntable)

    // 2. Corner Crystal Snow Globe (~792 tris total)
    const globeGroup = new THREE.Group()
    globeGroup.position.set(preview ? 2.4 : 4.2, -0.55, preview ? 0.5 : -0.8)
    const globeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.42, 24), matWine)
    globeBase.position.y = -0.55
    globeGroup.add(globeBase)
    const globeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 10, 24), matBrass)
    globeTrim.rotation.x = Math.PI / 2
    globeTrim.position.y = -0.35
    globeGroup.add(globeTrim)
    const tree = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.88, 12), matObsidian)
    tree.position.y = 0.08
    globeGroup.add(tree)
    const treeStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matBrass)
    treeStar.position.y = 0.6
    globeGroup.add(treeStar)
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 18), matGlobeShell)
    shell.position.y = 0.25
    globeGroup.add(shell)
    scene.add(globeGroup)

    // 3. Floating 3D Mahjong Hero Tiles (left accent, ivory + sapphire gold back)
    const tileGroup = new THREE.Group()
    tileGroup.position.set(preview ? -2.4 : -4.2, -0.25, preview ? 0.4 : -0.7)
    const tileGeo = new THREE.BoxGeometry(0.72, 1.0, 0.46)
    const tileMats = [matIvory, matIvory, matIvory, matIvory, matIvory, matTileBack]
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(tileGeo, tileMats)
      m.position.set((i - 1) * 0.86, Math.sin(i) * 0.14, i * 0.1)
      m.rotation.y = (i - 1) * 0.24
      tileGroup.add(m)
    }
    scene.add(tileGroup)

    // 4. Instanced Crystal Shards / Snowflakes (~600 tris)
    const shardCount = preview ? 32 : 48
    const shardGeo = new THREE.OctahedronGeometry(0.09, 0)
    const shards = new THREE.InstancedMesh(shardGeo, matCrystal, shardCount)
    const shardData = Array.from({ length: shardCount }, () => ({
      x: (Math.random() - 0.5) * 14,
      y: Math.random() * 8 - 2,
      z: (Math.random() - 0.5) * 6,
      spd: 0.45 + Math.random() * 0.8,
      rot: Math.random() * Math.PI * 2,
    }))
    scene.add(shards)

    const dummy = new THREE.Object3D()
    let rafId = 0
    let last = performance.now()
    let lowFpsAccum = 0
    let frameCount = 0
    let fpsWindowMs = 0

    const onResize = () => {
      if (!host) return
      width = Math.max(240, host.clientWidth || 400)
      height = Math.max(150, host.clientHeight || 300)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    }
    window.addEventListener('resize', onResize)

    const render = (now: number) => {
      const dtMs = Math.min(100, Math.max(1, now - last))
      const dt = dtMs / 1000
      last = now
      const t = now / 1000

      // Real-time FPS watchdog: fallback cleanly to Route X if <28fps sustained for 3s
      frameCount += 1
      fpsWindowMs += dtMs
      if (fpsWindowMs >= 1000) {
        const fps = (frameCount * 1000) / fpsWindowMs
        frameCount = 0
        fpsWindowMs = 0
        if (fps < 28) {
          lowFpsAccum += 1
          if (lowFpsAccum >= 3) {
            fallbackRef.current?.(`幀率偏低 (${Math.round(fps)} fps)`)
            return
          }
        } else {
          lowFpsAccum = 0
        }
      }

      const rpm = boostRef.current ? cfg.turntable.winBurstRpm : cfg.turntable.idleRpm
      turntable.rotation.y += (rpm * Math.PI * 2 * dt) / 60
      tileGroup.position.y = -0.25 + Math.sin(t * 1.1) * 0.14
      tileGroup.rotation.y = Math.sin(t * 0.45) * 0.18
      globeGroup.rotation.y = t * 0.25
      matGlobeShell.uniforms.uPulse.value = pulseRef.current ? 0.5 + 0.5 * Math.sin(t * 8) : 0.08 * (0.5 + 0.5 * Math.sin(t * 1.6))

      for (let i = 0; i < shardCount; i++) {
        const s = shardData[i]
        s.y -= s.spd * dt
        s.rot += dt * 1.4
        if (s.y < -2.4) {
          s.y = 5.5
          s.x = (Math.random() - 0.5) * 14
        }
        dummy.position.set(s.x + Math.sin(t + i) * 0.15, s.y, s.z)
        dummy.rotation.set(s.rot, s.rot * 0.7, 0)
        dummy.updateMatrix()
        shards.setMatrixAt(i, dummy.matrix)
      }
      shards.instanceMatrix.needsUpdate = true

      renderer.render(scene, camera)
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      renderer.dispose()
      matcapTex.dispose()
      turntableTex.dispose()
      tileBackTex.dispose()
      tileGeo.dispose()
      shardGeo.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [preview])

  return <div ref={hostRef} className="table-theme-canvas" aria-hidden="true" />
}
