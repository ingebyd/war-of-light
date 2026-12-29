import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BoardCamera } from './boardCamera'
import { citadel } from './citadel'
import { loadPassModels } from './passModels'
import { loadFoundryModels } from './foundryModels'
import { loadFrameParts } from './realmParts'
import { factionBoard } from './arenaModels'
import type { ArenaMap } from './arenaMap'
import { arenaSky } from './arenaSky'
import { indicatorLayer } from './mirrorIndicators'

export async function battlefield(canvas: HTMLCanvasElement, embedded = false, map: ArenaMap = 'whitePass') {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 130)
  const scene = new T.Scene()
  const controls = new BoardCamera(camera, canvas)
  const pivot = controls.target
  const veil = map === 'veil'
  const hollow = map === 'hollow'
  const sun = new T.DirectionalLight(veil ? 0xe6e6ff : 0xfff3dd, veil ? 2.05 : 2.34)
  sun.position.set(-7, 9, -5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.1, far: 32 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00024
  sun.shadow.normalBias = 0.013
  const sky = veil
    ? new T.HemisphereLight(0xdae4ff, 0xab9fd4, 1.62)
    : new T.HemisphereLight(0xe3efff, 0xb9c5f8, 1.92)
  scene.add(sun, sky)
  if (hollow) {
    sky.color.setHex(0xbad2e6)
    sky.groundColor.setHex(0x736269)
    sky.intensity = 1.5
    sun.color.setHex(0xdcedff)
    sun.intensity = 1.76
    const rim = new T.DirectionalLight(0xffe6c8, 2.05)
    rim.position.set(5, 3, 6)
    scene.add(rim)
  }
  const load = new T.TextureLoader()
  const ice = map === 'whitePass'
  const textures = {
    whitePass: ['pass', 'froststone', 'frostband', 'white-pass-snow'],
    foundry: ['foundry-sky', 'foundry-steel', 'foundry-armour'],
    grove: ['grove-sky', 'grove-grass', 'grove-carving'],
    veil: ['veil-sky'],
    hollow: ['hollow-sky', 'hollow-oak'],
  }[map]
  // A failed decorative download must not prevent the match from loading.
  const bank = map === 'grove' ? new GLTFLoader().loadAsync('/art/grove-bank.glb').catch(() => null) : null
  const passModels = ice ? loadPassModels() : { beacon: null, arcade: null }
  const foundryModels = map === 'foundry' ? loadFoundryModels() : undefined
  const frame = map === 'grove' || veil || hollow ? loadFrameParts(map) : undefined
  const [pass, slate, trim, snow] = await Promise.all(
    textures.map(async (name) => {
      const t = await load.loadAsync('/art/' + name + (ice ? '.png' : '.webp'))
      t.colorSpace = T.SRGBColorSpace
      t.anisotropy = ice ? 4 : Math.min(12, renderer.capabilities.getMaxAnisotropy())
      return t
    }),
  )
  const backdrop = arenaSky(scene, pass, map, pivot)
  const meadow = await bank
  if (meadow) {
    meadow.scene.traverse((object) => {
      if (object instanceof T.Mesh) {
        object.receiveShadow = true
        object.castShadow = object.name.startsWith('Grove_leaf')
        if (object.material.map) object.material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      }
    })
    scene.add(meadow.scene)
  }
  const boardWeather = hollow
    ? (await import('./hollow')).packHollow(scene, slate, await frame!)
    : veil
      ? await (await import('./necropolis')).necropolis(scene, await frame!)
      : ice
        ? citadel(scene, slate, trim, snow, await passModels)
        : factionBoard(scene, slate, trim, map, await foundryModels, await frame)
  let overhead = false
  // 1 looks from the first ranks, -1 from the opposite edge of the board.
  let home = 1
  function weather(time: number, dt: number) {
    backdrop(time, camera.position, fitDistance(false))
    boardWeather(time, dt)
  }
  let dolly: ((dt: number) => void) | undefined
  const stopDolly = () => {
    dolly = undefined
  }
  controls.addEventListener('start', stopDolly)
  function finale(point: T.Vector3, duration: number) {
    if (overhead || controls.getDistance() < 5) return
    const from = pivot.clone(),
      start = camera.position.clone()
    const end = start
      .clone()
      .sub(from)
      .setLength(Math.max(4.5, 4 / camera.aspect))
      .add(point)
    let elapsed = 0
    dolly = (dt) => {
      elapsed += dt
      const t = T.MathUtils.smootherstep(elapsed, 0, duration * 0.8)
      pivot.lerpVectors(from, point, t)
      camera.position.lerpVectors(start, end, t)
      controls.update()
      if (t === 1) stopDolly()
    }
  }
  const freePosition = new T.Vector3()
  const freePivot = new T.Vector3()
  let freeRoll = 0
  function setMode(top: boolean) {
    if (top === overhead) return
    if (top) {
      freePosition.copy(camera.position)
      freePivot.copy(pivot)
      freeRoll = controls.roll
      reset(true)
    } else {
      reset(false)
      pivot.copy(freePivot)
      camera.position.copy(freePosition)
      controls.roll = freeRoll
      controls.update()
    }
  }
  function setHome(far: boolean) {
    const next = far ? -1 : 1
    if (next === home) return
    home = next
    stopDolly()
    // Half a turn around the board centre keeps the player's own zoom and angle.
    for (const point of [camera.position, pivot, freePosition, freePivot]) {
      point.x *= -1
      point.z *= -1
    }
    controls.update()
  }
  function fitDistance(top: boolean) {
    const h = embedded ? canvas.clientHeight : innerHeight
    return embedded
      ? top
        ? Math.max(21.5, 21.5 / camera.aspect)
        : Math.max(22.5, 21.8 / camera.aspect + 1.55)
      : top
        ? Math.max(20.2 / camera.aspect, 19.6 / Math.max(0.5, 1 - 150 / h))
        : Math.max(22.5, 21.8 / camera.aspect + 1.55, 20 / Math.max(0.5, 1 - 104 / h))
  }
  function reset(top = false) {
    stopDolly()
    controls.roll = 0
    overhead = top
    if (top) camera.layers.enable(indicatorLayer)
    else camera.layers.disable(indicatorLayer)
    controls.enableRotate = !embedded || !top
    const distance = fitDistance(top)
    controls.maxDistance = distance * 1.65
    pivot.set(0, 0, 0)
    camera.position
      .set(0, top ? 1 : 0.79, (top ? 0.001 : 0.613) * home)
      .normalize()
      .multiplyScalar(distance)
    controls.update()
  }
  function focus(
    piece: Pick<T.Object3D, 'position'>,
    height = 0.3,
    direction: [number, number, number] = [-1.68, 1.08, -1.74],
    distance = 2.75,
  ) {
    reset()
    pivot.copy(piece.position)
    pivot.y += height
    camera.position
      .set(...direction)
      .normalize()
      .multiplyScalar(Math.max(distance, (distance - 0.05) / camera.aspect))
      .add(pivot)
    controls.update()
  }
  let initialized = false
  function resize() {
    const w = embedded ? canvas.clientWidth : innerWidth,
      h = embedded ? canvas.clientHeight : innerHeight
    if (!w || !h) return
    const previousFit = fitDistance(overhead)
    const previousFreeFit = fitDistance(false)
    renderer.setPixelRatio(Math.min(1.75, devicePixelRatio))
    renderer.setSize(w, h, !embedded)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const ratio = pass.image.width / pass.image.height
    pass.repeat.set(Math.min(1, camera.aspect / ratio), Math.min(1, ratio / camera.aspect))
    pass.offset.set((1 - pass.repeat.x) * 0.5, (1 - pass.repeat.y) * (ice || veil || hollow ? 1 : 0.5))
    if (embedded && initialized) {
      // Docking the journal changes the frame, but keeps the user's view.
      const distance = fitDistance(overhead)
      controls.maxDistance = distance * 1.65
      camera.position
        .sub(pivot)
        .multiplyScalar(distance / previousFit)
        .add(pivot)
      if (overhead)
        freePosition
          .sub(freePivot)
          .multiplyScalar(fitDistance(false) / previousFreeFit)
          .add(freePivot)
      controls.update()
    } else if (overhead) {
      reset(false)
      setMode(true)
    } else reset()
    initialized = true
  }
  function dispose() {
    renderer.setAnimationLoop(null)
    controls.removeEventListener('start', stopDolly)
    controls.dispose()
    scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) obj.dispose()
      if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Sprite) {
        obj.geometry.dispose()
        for (const material of [obj.material].flat()) {
          material.map?.dispose()
          material.dispose()
        }
      }
    })
    pass.dispose()
    slate?.dispose()
    trim?.dispose()
    sun.shadow.dispose()
    renderer.dispose()
  }
  return {
    renderer,
    camera,
    scene,
    controls,
    pass,
    weather,
    reset,
    setMode,
    setHome,
    focus,
    resize,
    dispose,
    finale,
    advanceCamera: (dt: number) => dolly?.(dt),
  }
}
