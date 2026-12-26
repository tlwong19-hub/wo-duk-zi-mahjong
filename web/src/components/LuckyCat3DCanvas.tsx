import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { playSkinWinSound } from './WinFxCanvas'

interface Props {
  muted: boolean
}

function makeKobanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 384
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 256, 384)
  g.addColorStop(0, '#fef08a')
  g.addColorStop(0.5, '#f59e0b')
  g.addColorStop(1, '#b45309')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 384)

  ctx.strokeStyle = '#78350f'
  ctx.lineWidth = 14
  ctx.strokeRect(14, 14, 228, 356)

  ctx.fillStyle = '#7f1d1d'
  ctx.font = '900 84px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('千', 128, 102)
  ctx.fillText('萬', 128, 198)
  ctx.fillText('兩', 128, 294)

  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

/**
 * Real-time Three.js WebGL 3D Solid-Gold Giant Lucky Cat (土豪純金招財貓) Win FX!
 * Script:
 * - 0.00..0.45s: Giant metallic gold Lucky Cat plummets from the sky onto the table
 * - 0.45s: Heavy BOOM impact -> camera shake + golden shockwave + glowing crack rays + 45 3D tumbling ingots & coins fountain
 * - 0.45..3.25s: Q-elastic double bounce, smug winking expression & rapid waving golden paw!
 */
export function LuckyCat3DCanvas({ muted }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    playSkinWinSound('lucky_cat', muted)
  }, [muted])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let width = Math.max(320, host.clientWidth || window.innerWidth)
    let height = Math.max(320, host.clientHeight || window.innerHeight)

    const computeCamPos = (w: number, h: number) => {
      const aspect = w / h
      // Portrait phones have narrower horizontal FOV, so pull camera further back so ears, paws & coins all fit!
      const baseZ = aspect < 1 ? Math.min(19.5, 11.5 / Math.max(0.48, aspect * 0.85)) : 11.5
      return { y: 2.5, z: baseZ }
    }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100)
    let camHome = computeCamPos(width, height)
    camera.position.set(0, camHome.y, camHome.z)
    camera.lookAt(0, 1.5, 0)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.25
    renderer.domElement.className = 'win-fx-canvas'
    host.appendChild(renderer.domElement)

    // Warm golden casino + ruby rim lighting
    scene.add(new THREE.AmbientLight(0xfff3c4, 0.95))
    const keyLight = new THREE.DirectionalLight(0xffea8a, 2.8)
    keyLight.position.set(5, 9, 7)
    scene.add(keyLight)

    const rubyLight = new THREE.PointLight(0xf43f5e, 3.2, 22)
    rubyLight.position.set(-5, 3, 4)
    scene.add(rubyLight)

    const goldRim = new THREE.PointLight(0xfacc15, 3.0, 22)
    goldRim.position.set(5, 2, -4)
    scene.add(goldRim)

    // Materials
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      metalness: 0.9,
      roughness: 0.16,
      emissive: 0x3b2200,
      emissiveIntensity: 0.25,
    })
    const brightGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      metalness: 0.95,
      roughness: 0.1,
      emissive: 0x713f12,
      emissiveIntensity: 0.3,
    })
    const rubyMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.55,
      roughness: 0.18,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.35,
    })
    const pinkPadMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      metalness: 0.25,
      roughness: 0.35,
    })
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      metalness: 0.2,
      roughness: 0.4,
    })
    const kobanTex = makeKobanTexture()
    const kobanMat = new THREE.MeshStandardMaterial({
      map: kobanTex,
      metalness: 0.78,
      roughness: 0.2,
    })

    // === Build 3D Solid-Gold Giant Lucky Cat ===
    const cat = new THREE.Group()

    // Plump sitting body
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.45, 32, 24), goldMat)
    body.scale.set(1.02, 1.15, 0.95)
    body.position.set(0, 1.35, 0)
    cat.add(body)

    // Round head
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.18, 32, 24), goldMat)
    head.scale.set(1.08, 0.96, 1.0)
    head.position.set(0, 2.85, 0.08)
    cat.add(head)

    // Pointed golden ears + ruby inner ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.82, 16), goldMat)
      ear.position.set(side * 0.78, 3.82, 0.06)
      ear.rotation.z = -side * 0.32
      cat.add(ear)

      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 12), rubyMat)
      innerEar.position.set(side * 0.77, 3.78, 0.22)
      innerEar.rotation.z = -side * 0.32
      cat.add(innerEar)
    }

    // Ruby-studded collar + Giant Golden Bell
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.16, 16, 36), rubyMat)
    collar.rotation.x = Math.PI / 2
    collar.position.set(0, 2.15, 0.06)
    cat.add(collar)

    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), brightGoldMat)
    bell.position.set(0, 1.98, 1.05)
    cat.add(bell)

    // Giant "千萬兩" Koban plaque held on belly
    const koban = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.42, 0.14), kobanMat)
    koban.position.set(-0.22, 1.18, 1.28)
    koban.rotation.y = -0.14
    koban.rotation.z = 0.08
    cat.add(koban)

    // Left resting paw holding koban
    const leftPaw = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 14), goldMat)
    leftPaw.scale.set(0.9, 1.1, 0.85)
    leftPaw.position.set(-0.88, 1.45, 1.15)
    cat.add(leftPaw)

    // Right WAVING golden paw with 3D pink paw pads!
    const wavingArm = new THREE.Group()
    wavingArm.position.set(1.08, 2.05, 0.42)
    const armMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.82, 12, 18), goldMat)
    armMesh.position.set(0.18, 0.52, 0.12)
    armMesh.rotation.z = -0.22
    wavingArm.add(armMesh)
    const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), pinkPadMat)
    mainPad.scale.set(1.2, 0.9, 0.4)
    mainPad.position.set(0.28, 0.86, 0.4)
    wavingArm.add(mainPad)
    cat.add(wavingArm)

    // Cute sitting feet
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.44, 18, 14), goldMat)
      foot.scale.set(1.15, 0.65, 1.35)
      foot.position.set(side * 0.78, 0.3, 0.88)
      cat.add(foot)
    }

    // Smug happy crescent eyes (Toruses) + cute nose + whiskers
    const eyeGroup = new THREE.Group()
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 10, 20, Math.PI), darkMat)
      eye.position.set(side * 0.48, 2.95, 1.12)
      eye.rotation.z = 0.08 * side
      eyeGroup.add(eye)

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), pinkPadMat)
      cheek.scale.set(1.3, 0.75, 0.4)
      cheek.position.set(side * 0.76, 2.65, 1.02)
      cat.add(cheek)
    }
    cat.add(eyeGroup)

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), rubyMat)
    nose.position.set(0, 2.74, 1.24)
    cat.add(nose)

    cat.position.set(0, 11.5, 0)
    scene.add(cat)

    // === Impact Shockwave Ring + Golden Table Crack Rays ===
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    })
    const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.35, 48), shockMat)
    shockRing.rotation.x = -Math.PI / 2
    shockRing.position.y = 0.05
    scene.add(shockRing)

    const crackGroup = new THREE.Group()
    crackGroup.visible = false
    const crackMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 })
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 3.8), crackMat)
      bar.rotation.x = -Math.PI / 2
      bar.rotation.z = ang
      bar.position.set(Math.sin(ang) * 1.9, 0.03, Math.cos(ang) * 1.9)
      crackGroup.add(bar)
    }
    scene.add(crackGroup)

    // === 45 True 3D Tumbling Gold Ingots & Coins Fountain ===
    const coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 20)
    const ingotGeo = new THREE.BoxGeometry(0.56, 0.28, 0.34)
    interface GoldBody {
      mesh: THREE.Mesh
      vx: number
      vy: number
      vz: number
      rx: number
      ry: number
      rz: number
    }
    const treasure: GoldBody[] = []
    for (let i = 0; i < 45; i++) {
      const isIngot = i % 3 === 0
      const mesh = new THREE.Mesh(isIngot ? ingotGeo : coinGeo, isIngot ? brightGoldMat : goldMat)
      mesh.visible = false
      scene.add(mesh)
      const ang = Math.random() * Math.PI * 2
      const spd = 2.6 + Math.random() * 5.8
      treasure.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 5.5 + Math.random() * 6.5,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
      })
    }

    const onResize = () => {
      width = Math.max(320, host.clientWidth || window.innerWidth)
      height = Math.max(320, host.clientHeight || window.innerHeight)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      camHome = computeCamPos(width, height)
      camera.position.set(0, camHome.y, camHome.z)
      renderer.setSize(width, height)
    }
    window.addEventListener('resize', onResize)

    let rafId = 0
    let impacted = false
    const start = performance.now()
    let prev = start

    const render = (now: number) => {
      const t = (now - start) / 1000
      const dt = Math.min(0.05, (now - prev) / 1000)
      prev = now

      const dropT = 0.44
      if (t < dropT) {
        // Sky-drop plummet (accelerating downward, sized cleanly so whole cat is always visible!)
        const p = t / dropT
        const ease = p * p * p
        cat.position.y = 10.5 * (1 - ease)
        cat.rotation.y = (1 - p) * Math.PI * 2
        const sc = 0.48 + ease * 0.3
        cat.scale.set(sc, sc, sc)
      } else {
        const mt = t - dropT
        if (!impacted) {
          impacted = true
          crackGroup.visible = true
          for (const g of treasure) {
            g.mesh.visible = true
            g.mesh.position.set((Math.random() - 0.5) * 1.2, 0.4, (Math.random() - 0.5) * 1.2)
          }
        }

        // Q-elastic squash & bounce twice + smug swagger sway (compact 0.78 scale so full cat fits on mobile!)
        const bounce = Math.exp(-mt * 4.2) * Math.cos(mt * 18)
        cat.position.y = Math.max(0, Math.abs(Math.exp(-mt * 3.8) * Math.sin(mt * 14)) * 0.45)
        cat.scale.set(0.78 + bounce * 0.18, 0.78 - bounce * 0.16, 0.78 + bounce * 0.15)
        cat.rotation.y = Math.sin(mt * 3.2) * 0.28

        // Rapid beckoning golden paw wave!
        wavingArm.rotation.x = Math.sin(mt * 16) * 0.68
        wavingArm.rotation.z = -0.15 + Math.cos(mt * 16) * 0.22

        // Smug wink pulse
        eyeGroup.scale.y = Math.sin(mt * 7) > 0.75 ? 0.35 : 1.0

        // Heavy camera shake right after impact around responsive camHome!
        if (mt < 0.85) {
          const amp = 0.36 * Math.exp(-mt * 4.5)
          camera.position.set(
            (Math.random() - 0.5) * amp,
            camHome.y + (Math.random() - 0.5) * amp,
            camHome.z + (Math.random() - 0.5) * amp * 0.5,
          )
        } else {
          camera.position.set(0, camHome.y, camHome.z)
        }
        camera.lookAt(0, 1.5, 0)

        // Shockwave ring & table cracks fade
        const ringScale = 1 + mt * 7.5
        shockRing.scale.set(ringScale, ringScale, 1)
        shockMat.opacity = Math.max(0, 0.9 - mt * 1.25)
        crackMat.opacity = Math.max(0, 0.92 - mt * 0.42)

        // Update 3D tumbling gold ingots & coins fountain
        for (const g of treasure) {
          g.vy -= 14.5 * dt
          g.mesh.position.x += g.vx * dt
          g.mesh.position.y += g.vy * dt
          g.mesh.position.z += g.vz * dt
          if (g.mesh.position.y < 0.15 && g.vy < 0) {
            g.mesh.position.y = 0.15
            g.vy = -g.vy * 0.52
            g.vx *= 0.82
            g.vz *= 0.82
          }
          g.mesh.rotation.x += g.rx * dt
          g.mesh.rotation.y += g.ry * dt
          g.mesh.rotation.z += g.rz * dt
        }
      }

      // Smooth fade-out at end (2.85s..3.35s)
      if (t > 2.85) {
        renderer.domElement.style.opacity = String(Math.max(0, 1 - (t - 2.85) / 0.5))
      }

      renderer.render(scene, camera)
      if (t < 3.4) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          obj.geometry.dispose()
        }
      })
      kobanTex.dispose()
      goldMat.dispose()
      brightGoldMat.dispose()
      rubyMat.dispose()
      pinkPadMat.dispose()
      darkMat.dispose()
      kobanMat.dispose()
      shockMat.dispose()
      crackMat.dispose()
      coinGeo.dispose()
      ingotGeo.dispose()
      renderer.forceContextLoss()
      renderer.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [])

  return <div ref={hostRef} className="win-fx-canvas" style={{ pointerEvents: 'none' }} />
}
