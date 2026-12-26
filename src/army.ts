import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  bake,
  box,
  cyl,
  gem,
  glow,
  gold,
  group,
  ice,
  ink,
  mat,
  mesh,
  pi,
  radial,
  steel,
  world,
} from './shapes'
import { cyclops, matchEnamel } from './cyclops'
import { armyRaces, type ArmyRace, type ArmyRaces } from './armyRaces'
import { applyTeamColors } from './teamColors'
import { undeadTiming } from './undeadTiming.ts'
import { beastTiming } from './beastTiming.ts'
import { grove as groveMaterial, groveSource, loadOak, oakMaterial, type GroveSource } from './groveSource'
import { worldAsh } from './worldAsh'
import { crucible } from './crucible'
import { prepareRidge } from './ridge'
import { prepareMaw } from './maw'
import { smelter } from './smelter'
import { orbit } from './orbit'
import { reflector, mirrorLights } from './reflector'
import { addMirrorIndicators } from './mirrorIndicators'
import { cell, index, type Action, type Side, type Unit } from './match'
import { face, motion, powder } from './motion'
import { groveTransfer } from './groveMotion'
import { spiritTransfer } from './spiritTransfer'
import { transport } from './transport'
import { craneSite } from './craneSite'
import { size } from './optics'
import { beamHeight } from './vehicles'

const red = mat(0xb9381a, 0.26)
const blue = mat(0x105ca9, 0.32)
const cold = glow(0x50edff)
const hot = glow(0xff813c)
const crystal = glow(0xffec9c)
const silver = mat(0xa2bdde, 0.3, 0.16)

// Model fronts face -Z (north). The mirror normal starts at NE.
function build(unit: Unit, pass: T.Texture) {
  const p = new T.Group()
  const orc = unit.side === 'orc',
    color = orc ? red : blue,
    detail = orc ? gold : ice,
    glow = orc ? hot : cold
  box(p, ink, 0.836, 0.092, 0.836, 0, 0.05, 0, 0.026)
  box(p, color, 0.828, 0.067, 0.828, 0, 0.119, 0, 0.015)
  for (const d of [-1, 1]) {
    box(p, glow, 0.73, 0.014, 0.025, 0, 0.155, d * 0.374)
    box(p, glow, 0.025, 0.014, 0.73, d * 0.374, 0.155, 0)
  }
  if (unit.role === 'mirror' || unit.role === 'prism') {
    const dual = unit.role === 'prism'
    const plate = group(p)
    plate.rotation.y = 0.75 * pi
    const glass = new T.MeshBasicMaterial({ map: pass, color: 0xbbeaff })
    box(plate, ink, 0.866, 0.39, 0.068, 0, 0.36, dual ? 0 : -0.035, 0.014)
    for (const side of dual ? [1, -1] : [1]) {
      const pane = mesh(plate, new T.PlaneGeometry(0.81, 0.305), glass, 0, 0.357, dual ? side * 0.036 : 0)
      pane.rotation.y = side > 0 ? 0 : pi
      box(plate, glow, 0.78, 0.033, 0.055, 0, 0.551, side * 0.038)
    }
    for (const d of [-1, 1]) {
      box(plate, detail, 0.044, 0.437, 0.087, d * 0.416, 0.36, 0, 0.008)
      gem(plate, gold, 0.056, d * 0.417, 0.59, 0)
    }
    if (dual) {
      gem(plate, crystal, 0.109, 0, 0.568, 0).scale.y = 1.25
    } else {
      box(plate, color, 0.482, 0.304, 0.22, 0, 0.31, -0.172, 0.05)
      for (let i = -1; i <= 1; i++) {
        box(plate, detail, 0.036, 0.04, 0.164, i * 0.127, 0.455, -0.172)
      }
    }
  } else if (unit.role === 'core') {
    cyl(p, detail, 0.31, 0.344, 0.155, 0, 0.215, 0, 8)
    cyl(p, color, 0.248, 0.307, 0.285, 0, 0.404, 0, 8)
    cyl(p, gold, 0.293, 0.252, 0.082, 0, 0.586, 0, 8)
    for (let i = 0; i < 8; i++) {
      const tooth = group(p)
      tooth.rotation.y = (i * pi) / 4
      cyl(tooth, gold, 0, 0.077, i % 2 ? 0.235 : 0.328, 0, 0.705, 0.241, 5)
      box(tooth, glow, 0.07, 0.157, 0.022, 0, 0.41, 0.271)
    }
    gem(p, glow, 0.163, 0, 0.741, 0).scale.y = 1.6
  } else if (unit.role === 'source') {
    cyl(p, steel, 0.332, 0.366, 0.112, 0, 0.211, 0, 8)
    cyl(p, color, 0.301, 0.313, 0.111, 0, 0.31, 0, 8)
    for (const x of [-1, 1]) {
      box(p, detail, 0.083, 0.24, 0.422, x * 0.183, 0.378, -0.136, 0.019)
      box(p, glow, 0.05, 0.02, 0.37, x * 0.183, 0.51, -0.142)
    }
    gem(p, glow, 0.203, 0, 0.524, 0.086).scale.y = 1.44
    cyl(p, glow, 0.121, 0.121, 0.028, 0, 0.365, -0.333, 3).rotation.y = pi
  } else {
    box(p, ink, 0.566, 0.278, 0.456, 0, 0.28, 0.009, 0.035)
    box(p, color, 0.526, 0.147, 0.41, 0, 0.451, 0.009, 0.026)
    box(p, detail, 0.729, 0.434, 0.101, 0, 0.37, -0.23, 0.025)
    box(p, glow, 0.66, 0.027, 0.085, 0, 0.592, -0.229)
    for (const x of [-1, 1]) {
      box(p, detail, 0.088, 0.436, 0.235, x * 0.308, 0.37, -0.117, 0.017)
    }
    gem(p, gold, 0.12, 0, 0.529, 0.033).scale.y = 0.35
  }
  bake(p)
  if (unit.role === 'mirror' || unit.role === 'prism') {
    const strips = p.children.find((part) => part instanceof T.Mesh && part.material === glow)
    if (strips) strips.name = 'FrameLights'
  }
  if (unit.role === 'source') group(p, 0, 0.365, -0.354).name = 'BeamOrigin'
  return p
}

export type DisplayUnit = Unit & { race?: ArmyRace }

// Scale the artwork inside the scene root. Movement, top-view arrows and
// the world-space transforms used to break a model apart stay in cell units.
function sizeMiniature(model: T.Group) {
  for (const part of model.children) {
    const widen = (width: number, depth = width) => {
      part.scale.x *= width
      part.scale.z *= depth
    }
    switch (part.name) {
      case 'MoonDew':
      case 'TwinLeaf': {
        const round = part.name === 'MoonDew'
        widen(round ? 1.27 : 1.43)
        // Grow the branches about the optical axis, leaving the roots planted.
        const crown = part.getObjectByName('Housing')!
        crown.scale.y = round ? 1.24 : 1.29
        crown.position.y = beamHeight * (1 - crown.scale.y) / part.scale.y
        part.getObjectByName('Bearing')!.scale.y = round ? 0.68 : 0.58
        break
      }
      case 'DeadHand': {
        // The hand and glass move together. Shorten the forearm to keep the
        // portal's original point of impact registered with the beam.
        widen(1.23)
        const height = 1.18
        const offset = beamHeight * (1 - height)
        const rimHeight = 0.718
        model.userData.graspScale = [part.scale.x, height + offset / rimHeight, part.scale.z]
        for (const joint of part.children) {
          if (joint.name === 'WristBase') joint.scale.y = height + offset / 0.142
          else {
            joint.scale.y *= height
            joint.position.y = joint.position.y * height + offset
          }
        }
        break
      }
      case 'NightBat':
        widen(1.15)
        part.scale.y *= 1.12
        model.userData.graspScale = part.scale.toArray()
        break
      case 'Sarcophagus':
        widen(1.18)
        model.userData.graspScale = part.scale.toArray()
        break
      case 'Ridge':
        widen(1.04)
        part.scale.y *= 1.1
        break
      case 'Equinox':
        widen(1.08)
        break
      case 'Reaper':
        // The skull, pivot and talons share seams cut from one continuous mesh.
        widen(1.045)
        break
      case 'SplitThrone':
        widen(1.05, 1.13)
        break
    }
  }
}

export async function army(
  scene: T.Scene,
  pass: T.Texture,
  source?: GroveSource,
  lineup: ArmyRaces | 'mixed' | 'gallery' = armyRaces(),
  preview?: Partial<Record<Unit['role'] | 'grasp', T.Group>>,
) {
  const mixed = typeof lineup === 'string'
  const races = mixed ? armyRaces() : lineup
  const teamColors = lineup === 'gallery' || races.human === races.orc
  const needed = (race: ArmyRace) => mixed || races.human === race || races.orc === race
  const humans = needed('human')
  const orcs = needed('orc')
  const variant = needed('elf') ? (source ?? 'equinox') : undefined
  const models = new Map<string, T.Group>()
  const types = new Map<string, T.Group>()
  const animations: Array<(dt: number) => void> = []
  const lights = mirrorLights()
  const oakTexture = variant
    ? loadOak().catch((error) => {
        console.warn('Oak texture unavailable', error)
        return undefined
      })
    : undefined
  const mirrorModel = (name: Parameters<typeof reflector>[0]) =>
    reflector(name, pass).catch((error) => console.warn(name + ' unavailable, using a standard piece', error))
  const shieldModel = (name: string) =>
    new GLTFLoader()
      .loadAsync('/art/' + name + '.glb')
      .catch((error) => console.warn(name + ' unavailable, using the standard shield', error))
  const [
    sourceModel,
    foundry,
    citadel,
    ash,
    keep,
    mirror,
    prism,
    dew,
    leaf,
    fang,
    ratchet,
    shield,
    ridge,
    maw,
    carriers,
    grove,
    oak,
    undead,
    beasts,
  ] = await Promise.all([
    preview?.source ?? (humans
      ? cyclops().catch((error) => console.warn('Cyclops unavailable, using the standard source', error))
      : undefined),
    orcs
      ? crucible().catch((error) => console.warn('Crucible unavailable, using the standard source', error))
      : undefined,
    humans && !preview?.core
      ? orbit().catch((error) => console.warn('Orbit unavailable, using the standard core', error))
      : undefined,
    variant ? worldAsh(oakTexture) : undefined,
    orcs
      ? smelter().catch((error) => console.warn('Smelter unavailable, using the standard core', error))
      : undefined,
    preview?.mirror ?? (humans ? mirrorModel('axis') : undefined),
    preview?.prism ?? (humans ? mirrorModel('halo') : undefined),
    variant ? mirrorModel('moon-dew') : undefined,
    variant ? mirrorModel('twin-leaf') : undefined,
    orcs ? mirrorModel('fang') : undefined,
    orcs ? mirrorModel('ratchet') : undefined,
    preview?.shield ? { scene: preview.shield } : humans ? shieldModel('bastion') : undefined,
    variant ? shieldModel('ridge') : undefined,
    orcs ? shieldModel('maw') : undefined,
    humans || orcs ? transport(scene, pass) : undefined,
    variant ? groveSource(variant, radial, pass) : undefined,
    oakTexture,
    needed('undead') ? import('./undeadArmy').then(({ loadUndead }) => loadUndead()) : undefined,
    needed('beast') ? import('./beastArmy').then(({ loadBeasts }) => loadBeasts(scene, pass)) : undefined,
  ])
  if (beasts) {
    for (const role of ['source', 'core', 'shield', 'mirror', 'prism'] as const)
      types.set('beast' + role, beasts[role])
  }
  const crowns = new Map<T.Group, ReturnType<typeof import('./emberCrown').animateCrown>>()
  if (undead) {
    types.set('undeadsource', undead.source)
    types.set('undeadcore', undead.core)
    types.set('undeadmirror', undead.mirror)
    types.set('undeadprism', undead.prism)
  }
  const thrones = new Map<T.Group, ReturnType<typeof import('./splitThrone').animateThrone>>()
  if (sourceModel) types.set('humansource', sourceModel)
  if (grove) types.set('elfsource', grove.scene)
  if (foundry) types.set('orcsource', foundry.scene)
  if (citadel) types.set('humancore', citadel.scene)
  if (preview?.core) types.set('humancore', preview.core)
  if (ash) types.set('elfcore', ash.scene)
  if (keep) types.set('orccore', keep.scene)
  if (mirror) types.set('humanmirror', mirror)
  if (prism) types.set('humanprism', prism)
  if (dew) types.set('elfmirror', dew)
  if (leaf) types.set('elfprism', leaf)
  if (fang) types.set('orcmirror', fang)
  if (ratchet) types.set('orcprism', ratchet)
  if (maw) types.set('orcshield', maw.scene)
  for (const [race, model] of [
    ['human', shield],
    ['elf', ridge],
    ['undead', undead && { scene: undead.shield }],
  ] as const) {
    if (!model) continue
    model.scene.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      part.castShadow = part.receiveShadow = true
      if (race === 'elf' && (part.material.name === 'Grove' || part.material.name === 'RidgeBark')) {
        part.material.defines = { ...part.material.defines, RIDGE_STUMP: 1 }
        oakMaterial(part.material, { value: 0.12 }, oak)
      }
      if (race === 'elf' && part.material.name === 'GrovePaint') groveMaterial(part.material, { value: 0.12 }, oak)
    })
    types.set(race + 'shield', model.scene)
  }
  // Match the four painted housings to Cyclops before cloning team variants.
  for (const model of [citadel?.scene, mirror, prism, shield?.scene]) {
    model?.traverse((part) => {
      if (part instanceof T.Mesh && part.material.name === 'PolarPaint') matchEnamel(part.material)
    })
  }
  const byCell = new Map<T.Group, DisplayUnit>()
  const snow = powder(scene, radial)
  const get = (id: string) => models.get(id)!
  let flight: ReturnType<typeof groveTransfer> | undefined
  function clearFlight() {
    flight?.dispose()
    flight = undefined
  }
  function add(id: string, u: DisplayUnit, race: ArmyRace) {
    const key = race + u.role
    const obj = types.get(key)?.clone() ?? build(u, pass)
    sizeMiniature(obj)
    if (u.role === 'mirror' || u.role === 'prism') {
      const sap = lights.attach(obj, race !== 'undead')
      if (sap) {
        // A reflected beam lights only this tree, even though all share one GLB.
        const skins = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
        obj.traverse((part) => {
          if (!(part instanceof T.Mesh) || !['Grove', 'GrovePaint'].includes(part.material.name)) return
          let bark = skins.get(part.material)
          if (!bark) {
            bark = (part.material as T.MeshStandardMaterial).clone()
            groveMaterial(bark, sap)
            skins.set(part.material, bark)
          }
          part.material = bark
        })
      }
      addMirrorIndicators(obj, { role: u.role, side: teamColors ? u.side : race, race })
    }
    if (citadel && key === 'humancore') animations.push(citadel.animate(obj))
    if (ash && key === 'elfcore') animations.push(ash.animate(obj))
    if (keep && key === 'orccore') animations.push(keep.animate(obj))
    if (foundry && key === 'orcsource')
      animations.push(foundry.animate(obj, teamColors && u.side === 'human' ? 0x368eff : undefined))
    if (grove && key === 'elfsource') animations.push(grove.animate(obj))
    if (key === 'elfshield') prepareRidge(obj)
    if (beasts && key === 'beastsource') animations.push(beasts.animateHowl(obj))
    if (beasts && key === 'beastshield') animations.push(beasts.animateGrizzly(obj))
    if (beasts && key === 'beastcore') {
      const crown = beasts.animateCrown(obj)
      crowns.set(obj, crown)
      animations.push(crown.update)
    }
    if (maw && key === 'orcshield') prepareMaw(obj)
    if (undead && key === 'undeadsource') animations.push(undead.animateReaper(obj))
    if (undead && key === 'undeadcore') {
      const throne = undead.animateThrone(obj)
      thrones.set(obj, throne)
      animations.push(throne.update)
    }
    if (teamColors) applyTeamColors(obj, u, race)
    models.set(id, obj)
    scene.add(obj)
    return obj
  }
  // Models of knocked-out pieces for the fallen layer. They leave the battle scene, so sync never hides them.
  const held = new Set<string>()
  function fallen(u: DisplayUnit) {
    const id = 'fallen:' + u.id
    held.add(id)
    return models.get(id) ?? add(id, u, u.race ?? races[u.side])
  }
  function sync(units: DisplayUnit[]) {
    clearFlight()
    snow.clear()
    carriers?.clear()
    byCell.clear()
    for (const [id, m] of models) if (!held.has(id)) m.visible = false
    for (const u of units) {
      const race = u.race ?? races[u.side]
      const key = race + u.role
      if (!models.has(u.id)) add(u.id, u, race)
      const obj = get(u.id)
      obj.userData.elven = race === 'elf'
      obj.visible = true
      obj.position.copy(world(u.at))
      face(obj, (-u.facing * pi) / 2)
      byCell.set(obj, { ...u, race })
    }
  }
  // warp reshapes the timeline (the overloaded crane holds, then drops). each sees the raw progress.
  function move(action: Action, placed: () => void, options?: { warp?: (t: number) => number; each?: (t: number) => void }) {
    const model = get(action.unit)
    const from = model.position.clone()
    const to = action.to < 0 ? from : world(cell(action.to))
    const swap = action.kind === 'swap'
    const other = swap ? [...byCell].find(([, unit]) => index(unit.at) === action.to)?.[0] : undefined
    const unit = byCell.get(model)!
    const race = unit.race ?? unit.side
    const transfer = swap || action.kind === 'step'
    // The acting prism controls the transport, even if it takes an enemy shield.
    const spirit = model.userData.portal || model.userData.sarcophagus
    const grasp = preview?.grasp ?? undead?.grasp
    const throne = thrones.get(model) ?? crowns.get(model)
    if (transfer && throne) {
      flight = {
        seconds: race === 'beast' ? beastTiming.core : undeadTiming.core,
        sample: (t) => throne.transfer(from, to, t),
        dispose: () => throne.transfer(from, to, 1),
      }
    } else if (transfer && beasts && race === 'beast') flight = beasts.transfer(model, to, other)
    else if (transfer && spirit && grasp) flight = spiritTransfer(scene, grasp, model, to, other)
    else if (transfer && model.userData.elven) flight = groveTransfer(scene, radial, model, to, other)
    const path = flight ?? motion(model, unit.role, action.kind, to, other)
    const site =
      transfer && !flight && race === 'orc'
        ? craneSite(
            unit.at,
            cell(action.to),
            Array.from(byCell.values(), (u) => u.at),
            swap,
            size,
          )
        : undefined
    const carry =
      transfer && !flight && (race === 'human' || race === 'orc')
        ? carriers?.carry(race, model, to, other, site && world(site))
        : undefined
    const dust = carry && snow.trail(from, to, swap)
    function sample(raw: number) {
      const progress = options?.warp ? options.warp(raw) : raw
      options?.each?.(raw)
      path.sample(progress)
      carry?.(progress)
      dust?.(progress)
    }
    let progress = 0
    function advance(dt: number) {
      if (progress === 1) return false
      // Always animated: the move is how the opponent learns what changed on the board.
      progress = Math.min(1, progress + dt / path.seconds)
      sample(progress)
      if (progress === 1) {
        clearFlight()
        placed()
      }
      return true
    }
    return Object.assign(advance, { sample, seconds: path.seconds })
  }
  function piece(side: Side, role: Unit['role']) {
    for (const [model, unit] of byCell) {
      if (unit.side === side && unit.role === role) return model
    }
  }
  function update(dt: number) {
    lights.update(dt)
    for (const animate of animations) animate(dt)
  }
  return {
    orbit: citadel?.scene,
    move,
    clearFlight,
    get,
    sync,
    byCell,
    fallen,
    piece,
    update,
    reflect: lights.reflect,
    source: (side: Side) => piece(side, 'source'),
  }
}
