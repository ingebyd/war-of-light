import { face } from '../../src/motion'
import { portalPreview } from '../../src/portalPreview'
import { armyTypes, type ArmyRace, type ArmyRaces } from '../../src/armyRaces'
import { exhibits, galleryRow, pairs, rows, sizeComparison, type GalleryView } from './gallery'
import type { ArenaMap } from '../../src/arenaMap'
import type { GroveSource } from '../../src/groveSource'
import { battlefield } from '../../src/battlefield'
import { army, type DisplayUnit } from '../../src/army'
import { boardInput } from '../../src/boardInput'
import { strikes } from '../../src/strike'
import { wreckage } from '../../src/wreckage'
import { battleAudio } from '../../src/battleAudio'
import type { Point } from '../../src/optics'
import { world } from '../../src/shapes'
import opening from './opening'
import { countLosses, fallenPortraits, type Losses } from '../../src/fallen'
import { index, abilities as abilityKinds, type Match, type Unit, type Action, type Side } from '../../src/match'

const previewAngles: Record<
  string,
  { role: Unit['role']; height?: number; direction?: [number, number, number] }
> = {
  cyclops: { role: 'source' },
  crucible: { role: 'source', height: 0.45, direction: [1.88, 0.88, 2.45] },
  smelter: { role: 'core', height: 0.51, direction: [1.85, 0.96, 2.92] },
  orbit: { role: 'core', height: 0.5, direction: [1.6, 1.28, 2.2] },
  axis: { role: 'mirror', height: 0.25, direction: [1.07, 1.2, 2.35] },
  halo: { role: 'prism', height: 0.4, direction: [-0.44, 1.14, -2.65] },
  bastion: { role: 'shield', height: 0.4, direction: [-1.22, 1.02, -2.48] },
}

export type PreviewRole = 'shield' | 'mirror' | 'source' | 'core' | 'smelter' | 'fang' | 'maw'
export type MotionPiece = Unit['role']
const origins = { front: [4, 8], left: [0, 4], right: [8, 4], rear: [4, 0] } satisfies Record<string, Point>
export type Direction = keyof typeof origins

export async function viewer(
  canvas: HTMLCanvasElement,
  onHit: (match: Match) => void,
  onSettled: (match: Match) => void,
  onInspect: (unit?: DisplayUnit) => void,
  grove?: GroveSource,
  map: ArenaMap = 'whitePass',
  races?: ArmyRaces,
  onLosses?: (losses: Losses) => void,
) {
  const {
    scene,
    pass,
    renderer,
    camera,
    controls,
    resize,
    reset,
    setMode,
    setHome,
    focus,
    weather,
    dispose,
    finale,
    advanceCamera,
  } = await battlefield(canvas, true, map)
  const params = new URLSearchParams(location.search)
  const target = params.get('focus')
  const paintLab = target === 'paint'
  const debrisLab =
    params.get('debris') === '1' &&
    params.get('demo') === '1' &&
    !params.get('room') &&
    (target === 'foundry' || target === 'grove')
  const isolated = params.get('demo') === '1' && !params.get('room')
  const cinema = isolated && target === 'finale' ? await import('./finalFlight') : undefined
  const gallery = isolated && target === 'gallery'
  const rootLab = isolated && target === 'roots'
  const elfLineup = isolated && target === 'elves' && params.get('still') === '1'
  const orcLineup = isolated && target === 'orcs'
  const humanLineup = isolated && target === 'humans'
  const lineup = humanLineup || orcLineup || elfLineup || (isolated && target === 'undead')
  const compare = isolated && target === 'static' && params.get('compare') === '1'
  const frost = map === 'whitePass' && target === 'frost'
  const mapPreview = isolated && (target === map || frost)
  const foundryDetail = mapPreview && map === 'foundry' && !debrisLab && params.get('view')
  const detail = mapPreview && !debrisLab && (map === 'hollow' || map === 'grove' || map === 'veil')
    ? params.get('view') : null
  const veil = mapPreview && map === 'veil' ? await import('../../src/veilPreview') : undefined
  const cairn = isolated && target === 'cairn'
    ? await (await import('../../src/cairnPreview')).cairnPreview(scene, renderer) : undefined
  // The race ability demo. Its medallions live in the page, so it reports by a window event.
  const abilities = isolated && target === 'crane' ? await import('../../src/abilityDemo') : undefined
  const sights = abilities ? await import('../../src/reticle') : undefined
  let playVeil: ReturnType<typeof import('../../src/veilPreview').veilPreview> | undefined
  const reaper = isolated && target === 'reaper' ? await import('../../src/reaper') : undefined
  const howl = isolated && target === 'howl' ? await import('../../src/packHowl') : undefined
  const crown = isolated && target === 'ember-crown' ? await import('../../src/emberCrown') : undefined
  const stag = isolated && target === 'stag-crown'
  const moon = isolated && (target === 'boar-moon' || stag)
  const grizzly = isolated && (target === 'grizzly' || moon) ? await import('../../src/grizzly') : undefined
  const woodlandGlass = grizzly ? await import('../../src/boarMoon') : undefined
  const exchange = !!grizzly && params.get('move') === 'swap'
  const beastfolk = !!(howl || crown || grizzly)
  const throne = isolated && target === 'throne' ? await import('../../src/splitThrone') : undefined
  const bat = target === 'bat'
  const tomb = isolated && target === 'sarcophagus' ? await import('../../src/sarcophagus') : undefined
  const portals = isolated && (target === 'hand' || bat || tomb) ? await import('../../src/undeadPortals') : undefined
  const undead = !!(reaper || throne || portals)
  const [mirror, prism, grasp, shield, bear] = await Promise.all([
    moon ? woodlandGlass!.loadBoarMoon(pass) : tomb ? undefined : portals?.loadPortal('hand'),
    woodlandGlass ? woodlandGlass.loadStagCrown() : bat || tomb ? portals?.loadPortal('bat') : undefined,
    portals?.loadGrasp(),
    grizzly && !moon ? grizzly.loadGrizzly() : tomb?.loadSarcophagus(),
    grizzly?.loadBear(),
  ])
  let display: GalleryView = 'all'

  const elfLab = !!grove && target === 'elves' && !elfLineup
  const still = gallery || compare || (!!grove && target === 'static')
  const models = await army(
    scene,
    pass.clone(),
    grove,
    gallery ? 'gallery' : still || rootLab ? 'mixed' : undead ? undefined : races,
    {
      source: howl ? await howl.loadHowl() : await reaper?.loadReaper(),
      core: crown ? await crown.loadCrown() : await throne?.loadThrone(),
      mirror,
      prism,
      grasp,
      shield,
    },
  )
  const roots = rootLab
    ? await (await import('../../src/rootPreview')).rootPreview(models, { camera, controls, focus, renderer })
    : undefined
  const audio = battleAudio(camera)
  const liveUndead = !isolated && (races?.human === 'undead' || races?.orc === 'undead')
  // Race abilities in a real battle. Races arrive only for matches, never for the demo rooms.
  const live = !isolated && !!(races?.human || races?.orc)
  const raceOf = (side: Side): ArmyRace => races?.[side] ?? side
  const powers = live ? await (await import('../../src/abilityPlay')).abilityPlay(scene, camera, models, raceOf, audio) : undefined
  const barriers = liveUndead
    ? await (await import('../../src/cairnModel')).matchCairns(scene, renderer, audio)
    : undefined
  let closeUp = false
  const approach: typeof finale = (point, duration) => {
    closeUp = true
    finale(point, duration)
  }
  const pulse = strikes(
    scene, models, renderer, audio,
    elfLab || throne || crown || cinema ? undefined : approach,
    beastfolk ? 'beast' : 'human',
    barriers,
  )
  const flight = cinema?.finalFlight(models, pulse, renderer.shadowMap)
  const lab = target === 'impacts'
  const motionLab = target === 'motion'
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const castOnly = isolated && target === 'cast'
  const castLab = isolated && target === 'abilities'
  const animateCairn = cairn && params.get('view') !== 'board' && !params.has('frame') && params.get('still') !== '1'
  const castRaces: readonly ArmyRace[] = castLab ? armyTypes
    : castOnly ? [races?.human ?? 'undead']
    : abilities ? ['orc', 'human']
    : live ? [...new Set([raceOf('human'), raceOf('orc')])]
    : animateCairn ? ['undead'] : []
  const cast = castRaces.length
    ? await (await import('../../src/abilityCast')).abilityCast(castRaces, models.orbit, audio.cast)
    : undefined
  let overhead = false
  const observer = new ResizeObserver(resize)
  resize()
  observer.observe(canvas)
  // The page draws the casualty panels. The board counts the losses it has shown and takes the pictures.
  let lost: Losses = { human: [], orc: [] }
  const portraits = fallenPortraits(renderer, report)
  function report() {
    const list = (side: Side) => lost[side].map((loss) => ({ ...loss, image: portraits.image(side, loss.role) }))
    onLosses?.({ human: list('human'), orc: list('orc') })
  }
  let previous: Match | undefined
  // Turns that arrived while an earlier one was still on screen.
  let queue: Match[] = []
  let step: ((dt: number) => void) | undefined
  let pick: ((index: number) => boolean) | undefined
  let follow: (() => void) | undefined
  const mark = boardInput(scene, camera, canvas, models.byCell, (n, model) => {
    if (roots) {
      if (model && display === 'all') onInspect(models.byCell.get(model))
      return
    }
    if (undead || veil || flight || grizzly || cairn || castLab) return
    // Orders wait for the board to settle. Piece cards open at any time.
    if (!step && pick?.(n)) return onInspect()
    onInspect(model && models.byCell.get(model))
  })
  let last = performance.now()
  let speed = 1
  // Keep the whole fascia in the overview, then move the orbit centre up to
  // tile level before close-ups or a low angle can take the camera underneath.
  function frameSlab() {
    if (foundryDetail === 'jaw' || foundryDetail === 'winch' || detail === 'rim' || detail === 'corner') return
    const distance = controls.getDistance()
    const elevation = camera.position.y - controls.target.y
    const weight = Math.max(0, Math.min(1, (distance - 6) / 11, (elevation - 1.5) / 6))
    const height = (veil ? -0.68 : map === 'whitePass' ? -0.24 : -1.37) * weight * weight * (3 - 2 * weight)
    camera.position.y += height - controls.target.y
    controls.target.y = height
  }
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    controls.advance(dt)
    if (!overhead && previous?.id === 'preview' && mapPreview) frameSlab()
    if (!still) weather(now / 1000, dt)
    if (playVeil && models.byCell.size && !reduced.matches && playVeil(dt * speed))
      renderer.shadowMap.needsUpdate = true
    advanceCamera(dt * speed)
    // A long queue plays faster, so the board catches up with the game.
    const ready = cast?.clock.update(dt * speed, reduced.matches) ?? true
    if (ready) {
      const delta = dt * speed * (1 + queue.length * 0.6)
      barriers?.update(delta)
      if (powers?.update(delta)) renderer.shadowMap.needsUpdate = true
      step?.(delta)
    }
    if (!still) models.update(dt)
    portraits.update()
    renderer.render(scene, flight && !overhead && previous?.id === 'preview' ? flight.camera : camera)
    cast?.render(renderer, cast.clock.phase)
    follow?.()
  })
  function sync(m: Match) {
    step = undefined
    models.sync(m.units)
    // Every army starts with the classic set, so the missing ids are the knocked-out pieces.
    lost = countLosses(opening.units, m.units)
    for (const side of ['human', 'orc'] as const)
      for (const { role } of lost[side]) portraits.request(side, role, () => models.fallen(side, role))
    report()
    pulse.occupy(m.units)
    renderer.shadowMap.needsUpdate = true
  }
  function resetView() {
    if (roots && previous?.id === 'preview') {
      overhead = false
      return roots.frame(display, false)
    }
    if (cairn && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = .65
      const view = params.get('view')
      if (view === 'board') return reset()
      if (view === 'low') return focus(cairn, .39, [.27, .24, 2], 1.8)
      return focus(cairn, .39, view === 'back' ? [1, .8, -2] : [-.68, 1.36, 2], 2.05)
    }
    if (flight && previous?.id === 'preview' && !overhead) return flight.restart()
    if (lineup && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = .65
      return focus({ position: world([4, 1]) }, .38, [0, .24, -1], Math.max(2.45, 9.35 / Math.max(1, camera.aspect)))
    }
    if (portals && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.65
      const position = models.get(tomb ? 'sarcophagus' : bat ? 'bat' : 'hand').position.clone().setY(0)
      if (params.get('move') === '1') {
        const view = params.get('view')
        if (view === 'back') return focus({ position }, 0.36, tomb ? [0.85, 0.5, 2] : [-1, 0.5, 2], 1.8)
        if (view === 'side') return focus({ position }, 0.36, tomb ? [2, 0.5, 0] : [2, 0.5, 1.6], 1.8)
      }
      if (tomb) return focus({ position }, 0.346, [-0.69, 0.34, -1.76], 1.72)
      return focus({ position }, 0.36, [1.45, 0.27, -1.75], bat ? 1.81 : 1.72)
    }
    if (grizzly && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.65
      if (exchange) {
        const position = world([4.5, 1])
        return focus({ position }, .42, [.34, 1.62, -2], Math.max(3.8, 7.5 / Math.max(1, camera.aspect)))
      }
      const piece = models.get(stag ? 'stag-crown' : moon ? 'boar-moon' : 'grizzly')
      const direction: [number, number, number] = moon ? [1.02, .39, -1.84] : [0.68, 0.42, -1.8]
      const frame = Number(params.get('frame'))
      if (params.get('move') !== 'jump' && frame > 0 && frame < 1) {
        const view = grizzly.pushFocus(frame, piece.position)
        return focus(view, view.height, direction, view.distance)
      }
      const jumping = frame > .26 && frame < .74
      return focus(piece, jumping ? .436 : stag ? .41 : .352, direction, jumping ? 2.48 : 1.95)
    }
    if (crown && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.94
      return focus(models.get('crown'), 0.365, [-0.36, 0.35, -1.83], 2.16)
    }
    if (throne && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.84
      return focus(models.get('throne'), 0.39, [-0.13, 0.27, -1.65], Math.max(1.98, 2.32 / Math.max(1, camera.aspect)))
    }
    if (howl && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.85
      return focus(models.get('howl'), 0.354, [-1.52, 0.24, -0.91], 1.84)
    }
    if (reaper && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 0.94
      return focus(models.get('reaper'), 0.34, [-1.42, 0.28, -1.1], 1.92)
    }
    if (compare && previous?.id === 'preview') {
      overhead = false
      // A long lens keeps the rows close to the same apparent scale.
      camera.zoom = 1.85
      camera.updateProjectionMatrix()
      return focus(
        { position: world([4, 3.6]) },
        0.32,
        [0, 0.95, 1],
        26.5,
      )
    }
    if (gallery && previous?.id === 'preview') {
      overhead = false
      controls.minDistance = 1.05
      if (display === 'all') {
        return focus(
          { position: world([4.5, 3.6]) },
          0.24,
          [0, 0.97, 1],
          Math.max(15.3, 19.7 / Math.max(1, camera.aspect) + 2.35),
        )
      }
      const { race, role } = display
      const center = world([pairs.indexOf(role) * 2 + 0.5, galleryRow(rows.indexOf(race))])
      const height = role === 'core' && (race === 'orc' || race === 'elf') ? 0.47 : role === 'source' ? 0.38 : 0.31
      return focus(
        { position: center },
        height,
        [0, 0.37, 1],
        Math.max(role === 'core' ? 2.8 : 2.43, 4.46 / Math.max(1, camera.aspect)),
      )
    }
    if (previous?.id !== 'preview' || (!mapPreview && !paintLab)) return reset()
    overhead = false
    if (foundryDetail === 'jaw') return focus({ position: world([4.5, -.9]) }, -.36, [.11, .24, 1], 3.4)
    if (foundryDetail === 'winch') return focus({ position: world([9.76, -.82]) }, -.29, [.54, .48, 1], 3)
    if (detail === 'rim') return focus({ position: world([4.5, -.94]) }, -.37, [.08, .22, 1], 3.7)
    if (detail === 'corner') return focus({ position: world([9.69, -.82]) }, -.2, [.58, .48, 1], 3.2)
    if (frost) {
      if (params.get('view') === 'crest') {
        return focus({ position: world([4.5, -0.85]) }, 0, [0, 0.42, 1], 3.15)
      }
      return focus({ position: world([9.22, -0.78]) }, 0, [0.58, 0.41, 1], 4.2)
    }
    if (map === 'whitePass' && mapPreview) {
      return focus({ position: world([4.5, 4.5]) }, -0.24, [0.14, 0.59, 1], Math.max(18.5, 6 + 22 / camera.aspect))
    }
    if (veil) {
      return focus(
        { position: world([4.5, 4.5]) }, -0.68, [0, 0.76, 0.72],
        Math.max(19.5, 4.5 + 20.6 / Math.max(1, camera.aspect)),
      )
    }
    if (debrisLab) {
      controls.minDistance = 0.85
      return focus({ position: world([4.5, 4.38]) }, 0, [0.07, 1.32, 1], Math.max(4, 7.9 / camera.aspect))
    }
    if (paintLab) {
      controls.minDistance = 1.05
      return focus(
        { position: world([4.5, 8]) },
        0.44,
        [0, 0.39, 1],
        Math.max(2.63, 4.35 / Math.max(1, camera.aspect)),
      )
    }
    focus(
      { position: world([4.5, 4.5]) },
      -1.37,
      [0, 0.53, 0.85],
      Math.max(17.5, 5.25 + 20 / Math.max(1, camera.aspect)),
    )
  }
  function update(m: Match) {
    const tail = queue.at(-1) ?? previous
    if (tail?.id === m.id && tail.ply === m.ply) {
      // A clock can end the game without a new turn.
      if (!step) onSettled(m)
      return
    }
    const follows = tail && (tail.id === m.id ? tail.ply + 1 === m.ply : m.ply === 0)
    if (step && follows && tail.id !== 'preview' && m.id !== 'preview' && queue.length < 4) {
      queue.push(m)
      return
    }
    queue = []
    present(m)
  }
  function finish(m: Match) {
    sync(m)
    onSettled(m)
    if (!m.winner && !m.draw) return advance()
    // Leave the result on screen even when the next round is already here.
    const until = performance.now() + 5000
    step = () => {
      if (performance.now() >= until) advance()
    }
  }
  function advance() {
    step = undefined
    const next = queue.shift()
    if (next) present(next)
  }
  function present(m: Match) {
    const prior = previous
    if (m.id === 'preview' || prior?.id !== m.id) onInspect()
    previous = m
    pulse.cancel(!prior || prior.id !== m.id || prior.ply + 1 !== m.ply)
    const turn = m.last
    if (m.id === 'preview' && roots) {
      resetView()
      const playRoots = () => audio.cast('elf')
      step = dt => roots.update(dt, reduced.matches, playRoots)
      onSettled(m)
      return
    }
    if (m.id === 'preview' && castLab) {
      sync(m)
      reset()
      onSettled(m)
      return
    }
    if (m.id === 'preview' && castOnly && cast) {
      sync(m)
      reset()
      const frame = Number(params.get('frame') ?? NaN)
      if (Number.isFinite(frame)) cast.clock.freeze(frame)
      else if (reduced.matches || params.get('still') === '1') cast.clock.freeze(.45)
      else {
        cast.clock.start(.85)
        step = () => { if (!reduced.matches && cast.clock.phase >= 1) cast.clock.start(2.3) }
      }
      onSettled(m)
      return
    }
    if (m.id === 'preview' && cairn) {
      models.sync(params.get('view') === 'board' ? m.units : [])
      resetView()
      let first = true
      step = cairn.play(params, reduced.matches, audio, () => {
        cast?.clock.start(first ? .85 : 0)
        first = false
      })
      onSettled(m)
      return
    }
    if (m.id === 'preview' && abilities) {
      resetView()
      let acting: 'human' | 'orc' | undefined
      step = abilities.craneDemo(models, m.units, (states) => {
        const active = (['orc', 'human'] as const).find(side => states[side].mode === 'effect')
        if (active && active !== acting) {
          if (reduced.matches) audio.cast(active)
          else cast?.trigger(active, false)
        }
        acting = active
        window.dispatchEvent(new CustomEvent('wol:abilities', { detail: states }))
      }, sights && ((at) => sights.reticle(scene, world(at))))
      onSettled(m)
      return
    }
    if (m.id === 'preview' && lineup) {
      // Keep the active faces of both reflectors visible from the lineup camera.
      const roles: Unit['role'][] = ['source', 'shield', 'core', 'prism', 'mirror']
      models.sync(roles.map((role, i) => ({
        id: role, role, side: orcLineup ? 'orc' : 'human',
        race: humanLineup ? 'human' : orcLineup ? 'orc' : elfLineup ? 'elf' : 'undead', at: [2 + i, 1], facing: 0,
      })))
      face(models.get('source'), orcLineup ? -.82 : elfLineup ? -.55 : -1.16)
      face(models.get('shield'), -.05)
      face(models.get('prism'), .93)
      face(models.get('mirror'), 1.09)
      resetView()
      renderer.shadowMap.needsUpdate = true
      onSettled(m)
      return
    }
    if (m.id === 'preview' && flight) {
      flight.restart()
      onSettled(m)
      step = (dt) => flight.advance(dt, camera.aspect)
      return
    }
    if (m.id === 'preview' && portals) {
      const movesOnly = params.get('move') === '1'
      const frame = Number(params.get('frame') ?? NaN)
      const play = portalPreview(
        tomb ? 'sarcophagus' : bat ? 'bat' : 'hand',
        movesOnly,
        models,
        pulse,
        { scene, camera, renderer, controls },
        () => overhead,
      )
      resetView()
      if (movesOnly && frame >= 0 && frame <= 1) play(0, frame)
      else if (!reduced.matches && params.get('still') !== '1') step = play
      onSettled(m)
      return
    }
    if (m.id === 'preview' && grizzly && bear) {
      const frame = Number(params.get('frame') ?? NaN)
      const play = grizzly.grizzlyPreview(
        models, pulse, { camera, controls, renderer }, () => overhead, bear,
        exchange ? 'swap' : ['1', 'jump'].includes(params.get('move') ?? ''),
        frame >= 0 && frame <= 1 ? frame : undefined,
        !moon && params.get('move') === 'jump',
        stag ? 'prism' : moon ? 'mirror' : 'shield',
      )
      resetView()
      onSettled(m)
      if (!reduced.matches && params.get('still') !== '1') step = play
      return
    }
    if (m.id === 'preview' && (throne || crown)) {
      const row = crown ? 0 : 4
      const unit: Unit = { id: crown ? 'crown' : 'throne', side: 'human', role: 'core', at: [4, row], facing: 0 }
      models.sync([unit])
      const keep = models.get(unit.id)
      const pose = crown ? crown.animateCrown(keep) : throne!.animateThrone(keep)
      pose.update(0)
      resetView()
      onSettled(m)
      renderer.shadowMap.needsUpdate = true
      if (reduced.matches || params.get('still') === '1') return
      let time = 0
      let shot = false
      const before = keep.position.clone()
      const from = keep.position.clone()
      const to = world([5, row])
      step = (dt) => {
        time += dt
        pose.update(dt)
        if (time < 4) return
        if (!shot) {
          const progress = Math.min(1, (time - 4) / 3.6)
          before.copy(keep.position)
          pose.transfer(from, to, progress)
          if (!overhead) {
            before.sub(keep.position).setY(0)
            camera.position.sub(before)
            controls.target.sub(before)
          }
          renderer.shadowMap.needsUpdate = true
          if (time < 10) return
          unit.at = unit.at[0] === 4 ? [5, row] : [4, row]
          models.sync([unit])
          pulse.start(
            { points: [[unit.at[0], 9], unit.at], end: 'hit', target: unit.id },
            undefined,
            unit.id,
          )
          shot = true
        }
        renderer.shadowMap.needsUpdate = true
        if (pulse.update(dt)) return
        pulse.cancel(true)
        models.sync([unit])
        to.copy(from)
        from.copy(keep.position)
        shot = false
        time = 0
      }
      return
    }
    if (m.id === 'preview' && (reaper || howl)) {
      // Keep the corner fire out of the silhouette of the horns in this close-up.
      const fires = scene.getObjectByName(reaper ? 'Veil brazier 0' : 'Hollow brazier 0')
      if (fires) fires.visible = false
      const unit: Unit = { id: howl ? 'howl' : 'reaper', side: 'human', role: 'source', at: [9, 0], facing: 0 }
      models.sync([unit])
      const source = models.get(unit.id)
      const animate = howl ? howl.animateHowl(source) : reaper!.animateReaper(source)
      animate(0)
      resetView()
      onSettled(m)
      renderer.shadowMap.needsUpdate = true
      if (reduced.matches || params.get('still') === '1') return
      let pause = 0.8
      let phase = 0
      let moving: ReturnType<typeof models.move> | undefined
      step = (dt) => {
        const turning = moving?.(dt)
        const playing = turning || pulse.update(dt)
        animate(dt)
        if (playing) {
          renderer.shadowMap.needsUpdate = true
          return
        }
        pause -= dt
        if (pause > 0) return
        pause = 0.82
        if (phase === 0) {
          const end: Point = unit.facing === 0 ? [9, 9.5] : [-0.5, 0]
          pulse.start({ points: [unit.at, end], end: 'exit' }, source, unit.id)
        } else if (phase === 1) {
          const from: Point = unit.facing === 0 ? [9, 8] : [9, 7]
          pulse.start({ points: [from, unit.at], end: 'block', target: unit.id }, undefined, unit.id)
        } else {
          const kind = unit.facing === 0 ? 'left' : 'right'
          moving = models.move({ unit: unit.id, kind, to: -1 }, () => {
            unit.facing = unit.facing === 0 ? 3 : 0
            face(source, unit.facing === 0 ? 0 : Math.PI / 2)
            moving = undefined
          })
        }
        phase = (phase + 1) % 3
      }
      return
    }
    if (m.id === 'preview' && (gallery || compare)) {
      models.sync(compare ? sizeComparison() : exhibits())
      models.update(0)
      for (const [model, { role, race }] of models.byCell) {
        if (role === 'source') face(model, race === 'elf' ? -0.62 : -Math.PI * 0.76)
        if (role === 'mirror' || role === 'prism') face(model, -Math.PI * 0.75 + 0.28)
      }
      weather(0, 0)
      renderer.shadowMap.needsUpdate = true
      return resetView()
    }
    if (m.id === 'preview' && paintLab) {
      const common = { race: 'orc', role: 'source', facing: 2 } as const
      models.sync([
        { ...common, id: 'blue', side: 'human', at: [4, 8] },
        { ...common, id: 'red', side: 'orc', at: [5, 8] },
      ])
      for (const model of models.byCell.keys()) face(model, -Math.PI * 0.75)
      renderer.shadowMap.needsUpdate = true
      return resetView()
    }
    if (m.id === 'preview' && debrisLab) {
      for (const [x, race] of rows.entries()) {
        for (const [y, role] of (['mirror', 'shield'] as const).entries()) {
          const incoming = world(y ? [5.5, 4.5] : [4.5, 5.5])
          const { root } = wreckage(race + role, role, race, race, incoming)
          root.position.copy(world([3 + x, 4 + y], 0.007))
          scene.add(root)
        }
      }
      renderer.shadowMap.needsUpdate = true
      return resetView()
    }
    if (m.id === 'preview' && mapPreview) return resetView()
    if (!prior || prior.id !== m.id || !turn || prior.ply + 1 !== m.ply) {
      if (live) cast?.clock.freeze(1)
      barriers?.sync(m.effects)
      sync(m)
      powers?.bind(m.effects, false)
      onSettled(m)
      // The finale left the camera at the fallen citadel.
      if (closeUp && !overhead && prior && prior.id !== m.id) {
        closeUp = false
        resetView()
      }
      if (m.id === 'preview' && turn) {
        if (lab || motionLab || elfLab) return
        if (still) {
          const lineup: [NonNullable<DisplayUnit['race']>, MotionPiece, Point, number][] = [
            ['human', 'core', [2, 6], 0],
            ['human', 'source', [2, 4], 1],
            ['elf', 'source', [3, 5], 2],
            ['elf', 'core', [4, 5], 2],
            ['elf', 'shield', [5, 5], 2],
            ['elf', 'mirror', [3, 4], 1],
            ['elf', 'prism', [5, 4], 0],
            ['orc', 'core', [6, 6], 2],
            ['orc', 'source', [6, 4], 3],
            ['undead', 'core', [3, 6], 2],
            ['undead', 'source', [5, 6], 2],
          ]
          models.sync(
            lineup.map(([race, role, at, facing]) => ({
              id: 'static-' + race + '-' + role,
              side: race === 'orc' ? 'orc' : 'human',
              race,
              role,
              at,
              facing,
            })),
          )
          models.update(0)
          weather(0, 0)
          controls.minDistance = 1.05
          const distance = Math.max(4.2, 1 + 9.35 / Math.max(1, camera.aspect))
          focus({ position: world([4, 5]) }, 0.34, [0, 2.05, 3], distance)
          return
        }
        if (grove && (target === 'crown' || target === 'seed')) {
          const unit: Unit = { id: 'ash', side: 'human', role: 'core', at: [4, 5], facing: 2 }
          const view = params.get('view')
          const play = (params.get('move') === '1' || view === 'fire') && !reduced.matches
          models.sync([unit])
          if (!play) {
            focus(models.get(unit.id), 0.45, view === 'back' ? [-.72, .65, -2.8] : [.37, .66, 2.8], 2.5)
            return
          }
          if (view === 'fire') {
            focus(models.get(unit.id), .41, [.64, .51, 2.8], 2.42)
            let pause = .6
            step = (dt) => {
              if (pulse.update(dt * .45) || (pause -= dt) > 0) return
              pulse.cancel(true)
              models.sync([unit])
              pulse.start({ points: [[unit.at[0], 0], unit.at], end: 'hit', target: unit.id }, undefined, unit.id)
              pause = .6
            }
            return
          }
          focus({ position: world([4.5, 5]) }, 0.45, [0.35, 0.86, 2.8], 3.1)
          let moving: ReturnType<typeof models.move> | undefined
          let fired = false
          let pause = 3
          step = (dt) => {
            if (moving?.(dt) || pulse.update(dt)) return
            if (fired) {
              pulse.cancel(true)
              models.sync([unit])
              fired = false
              pause = 3
            }
            if ((pause -= dt) > 0) return
            if (!moving) {
              const to: Point = [9 - unit.at[0], 5]
              moving = models.move({ unit: unit.id, kind: 'step', to: index(to) }, () => {
                unit.at = to
                models.sync([unit])
                renderer.shadowMap.needsUpdate = true
              })
              renderer.shadowMap.needsUpdate = true
              pause = 1.4
            } else {
              moving = undefined
              pulse.start({ points: [[unit.at[0], 0], unit.at], end: 'hit', target: unit.id }, undefined, unit.id)
              fired = true
            }
          }
          return
        }
        if (grove && (target === 'dew' || target === 'twin')) {
          const dual = target === 'twin'
          const unit: Unit = {
            id: 'inspect-' + target,
            side: 'human',
            role: dual ? 'prism' : 'mirror',
            at: [4, 4],
            facing: 1,
          }
          models.sync([unit])
          controls.minDistance = 1.05
          focus(models.get(unit.id), dual ? 0.255 : 0.284, [2.52, 0.51, 1.22], dual ? 1.33 : 1.45)
          if (reduced.matches) return
          let facing = unit.facing
          let pause = 3.3
          let moving: ReturnType<typeof models.move> | undefined
          const entrances = [origins.front, origins.right, origins.rear, origins.left]
          let reverse = false
          const shine = () => {
            const entry = (facing + (reverse ? 2 : 0)) % 4
            pulse.start(
              { end: 'exit', points: [entrances[entry], unit.at, entrances[(entry + 1) % 4]] },
              'sunlight',
              'preview',
            )
            if (dual) reverse = !reverse
          }
          step = (dt) => {
            if (moving?.(dt)) {
              renderer.shadowMap.needsUpdate = true
              return
            }
            if (pulse.update(dt)) return
            pause -= dt
            if (pause > 0) return
            if (dual && !reverse) {
              shine()
              pause = 0.42
              return
            }
            facing = (facing + 1) % 4
            pause = facing % 2 ? 2.7 : 0.55
            moving = models.move({ unit: unit.id, kind: 'right', to: -1 }, shine)
          }
          return
        }
        if (grove && target === grove) {
          const unit: Unit = {
            ...m.units.find((u) => u.side === 'human' && u.role === 'source')!,
            at: [4, 0],
            facing: 0,
          }
          models.sync([unit])
          const piece = models.get(unit.id)
          if (grove === 'equinox') {
            const position = piece.position.clone()
            position.z += 0.1
            focus({ position }, 0.39, [-1.85, 0.335, -0.72], 1.69)
          } else focus(piece, 0.298, [-1.85, 0.475, -0.95], 1.54)
          if (reduced.matches) return
          let pause = 1.55
          let west = false
          let moving: ReturnType<typeof models.move> | undefined
          function shine() {
            pulse.start(
              { end: 'exit', points: [unit.at, west ? [-0.5, unit.at[1]] : [unit.at[0], 9.5]] },
              piece,
              'preview',
            )
          }
          let first = true
          step = (dt) => {
            if (moving?.(dt)) {
              renderer.shadowMap.needsUpdate = true
              return
            }
            if (pulse.update(dt)) return
            pause -= dt
            if (pause <= 0) {
              pause = 1.55
              if (first) {
                first = false
                shine()
                return
              }
              west = !west
              moving = models.move({ unit: unit.id, kind: west ? 'left' : 'right', to: -1 }, shine)
            }
          }
          return
        }
        if (grove && target === 'ridge') {
          preview('shield', 'front', !reduced.matches)
          return
        }
        if (target === 'maw') {
          preview('maw', 'front', !reduced.matches)
          return
        }
        if (target === 'fang' || target === 'ratchet') {
          const dual = target === 'ratchet'
          const unit: Unit = {
            id: 'inspect-' + target,
            side: 'orc',
            role: dual ? 'prism' : 'mirror',
            at: [4, 4],
            facing: 0,
          }
          models.sync([unit])
          focus(models.get(unit.id), dual ? 0.4 : 0.305, [0.37, 1.01, -2.67], dual ? 2.32 : 2.12)
          if (reduced.matches) return
          let pause = 0.95
          let back = false
          step = (dt) => {
            if (pulse.update(dt)) return
            pause -= dt
            if (pause > 0) return
            const points: Point[] = back
              ? [origins.rear, unit.at, origins.left]
              : [origins.front, unit.at, origins.right]
            pulse.start({ end: 'exit', points }, undefined, 'preview')
            if (dual) back = !back
            pause = 1.9
          }
          return
        }
        // Show the same reflection at F4 through the double-sided mirror in its close-up.
        if (target === 'halo') {
          const prism = m.units.find((u) => u.side === 'human' && u.role === 'prism')
          const bounce = turn.shot.points.at(-2)
          const corner = bounce && m.units.find((u) => index(u.at) === index(bounce))
          if (prism && corner) {
            models.sync(
              m.units.map((u) => {
                if (u === prism) return { ...u, at: corner.at, facing: corner.facing }
                if (u === corner) return { ...u, at: prism.at, facing: prism.facing }
                return u
              }),
            )
          }
        }
        if (target && Object.hasOwn(previewAngles, target)) {
          const { role, height, direction } = previewAngles[target]
          if (target === 'smelter') {
            // The front rank would hide the gate in the model inspection view.
            models.sync(m.units.filter((u) => u.side === 'orc' && u.role === 'core'))
            renderer.shadowMap.needsUpdate = true
          }
          const piece = models.piece(target === 'crucible' || target === 'smelter' ? 'orc' : 'human', role)
          if (piece) focus(piece, height, direction)
          if (target === 'smelter') return
        }
        // The opening is rotationally symmetric. Reverse it for the orc close-up.
        const inverted = target === 'crucible'
        const shot = inverted
          ? {
              ...turn.shot,
              points: turn.shot.points.map(([x, y]): Point => [9 - x, 9 - y]),
              target: 'human2',
            }
          : turn.shot
        const replay = () => pulse.start(shot, models.source(inverted ? 'orc' : turn.side), 'preview')
        if (reduced.matches) {
          replay()
          pulse.update(1.65)
        } else {
          let pause = 0
          let moving: ReturnType<typeof models.move> | undefined
          let reverse = false
          function repeat() {
            if (target) return replay()
            // The demo snapshot already includes the turn. Alternate the
            // mirror between its two orientations, outside the beam path.
            const { action } = turn!
            models.sync(
              m.units.map((unit) =>
                unit.id === action.unit && !reverse ? { ...unit, facing: (unit.facing + 3) % 4 } : unit,
              ),
            )
            moving = models.move(reverse ? { ...action, kind: 'left' } : action, replay)
            reverse = !reverse
          }
          repeat()
          step = (dt) => {
            if (moving?.(dt)) {
              renderer.shadowMap.needsUpdate = true
              return
            }
            if (pulse.update(dt)) return
            pause += dt
            if (pause >= 1.4) {
              pause = 0
              repeat()
            }
          }
        }
      } else if (m.ply === 0 && !reduced.matches) {
        let elapsed = 0
        step = (dt) => {
          elapsed += dt
          // Reveal matching ranks on both sides at the same time.
          for (const [model, unit] of models.byCell) {
            const rank = Math.min(unit.at[1], 9 - unit.at[1])
            const t = Math.max(0, Math.min(1, (elapsed - rank * 0.06) / 0.46))
            model.position.y = 0.6 * (1 - t) ** 2
            model.visible = t > 0
          }
          renderer.shadowMap.needsUpdate = true
          if (elapsed >= 0.7) finish(m)
        }
      }
      return
    }
    sync(prior)
    if (turn.action.kind === 'pass') {
      // A passed turn moves nothing and fires nothing. The effects of the side that passed still end.
      barriers?.sync(m.effects, !reduced.matches)
      powers?.bind(m.effects, !reduced.matches)
      let rest = reduced.matches ? 0 : 0.8
      step = (dt) => {
        rest -= dt
        if (rest <= 0) finish(m)
      }
      return
    }
    const { action, shot } = turn
    barriers?.sync(m.effects, !reduced.matches)
    const fire = () => pulse.start(shot, models.source(turn.side), m.id + ':' + m.ply, () => onHit(m))
    // A cairn targets an empty tile. It has no piece ID and cannot go through army.move.
    const placing = action.kind === 'cairn'
    const ability = (abilityKinds as readonly string[]).includes(action.kind)
    powers?.bind(m.effects, !reduced.matches)
    const moving = placing ? undefined
      : ability && powers ? powers.play(action, fire)
      : models.move(action, fire)
    let rise = placing ? 0 : undefined
    if (ability) {
      const race = raceOf(turn.side)
      if (reduced.matches) audio.cast(race)
      else cast?.trigger(race, false)
    }
    step = (dt) => {
      if (rise !== undefined) {
        rise += dt
        if (barriers && !reduced.matches && rise < 1.2) return
        rise = undefined
        fire()
        return
      }
      if (moving?.(dt)) {
        renderer.shadowMap.needsUpdate = true
        return
      }
      if (pulse.update(dt)) return
      finish(m)
    }
  }
  let shown: PreviewRole | undefined
  function preview(role: PreviewRole, direction: Direction, loop: boolean) {
    const ridge = target === 'ridge' && !!grove
    if ((!lab && !elfLab && target !== 'maw' && !ridge) || previous?.id !== 'preview') return
    const unit: Unit = {
      id: 'sample-' + role,
      side: role === 'smelter' || role === 'fang' || role === 'maw' ? 'orc' : 'human',
      role: role === 'smelter' ? 'core' : role === 'fang' ? 'mirror' : role === 'maw' ? 'shield' : role,
      at: [4, 4],
      facing: 0,
    }
    const blocked = role === 'source' || (unit.role === 'shield' && direction === 'front')
    let age = 0,
      fired = false,
      pause = 0
    const prepare = () => {
      pulse.cancel(true)
      models.sync([unit])
      renderer.shadowMap.needsUpdate = true
      fired = false
      age = pause = 0
    }
    prepare()
    framing = ''
    if (role !== shown) {
      const angle: [number, number, number] =
        role === 'fang' ? [-1.1, 1.2, 2.4] : role === 'mirror' ? [2.4, 1.45, -0.31] : [-1.44, 1.39, -2.41]
      if (elfLab) {
        focus(models.get(unit.id), 0.32, role === 'core' ? [1, 1.32, 3] : angle, 2.55)
      } else if (ridge) {
        controls.minDistance = 1.05
        focus(models.get(unit.id), 0.286, [-1.24, 0.76, -3.15], 1.68)
      } else if (role === 'maw') focus(models.get(unit.id), 0.375, [-1.43, 1.05, -2.67], 2.25)
      else focus(models.get(unit.id), unit.role === 'core' ? 0.47 : 0.33, angle)
      shown = role
    }
    step = (dt) => {
      age += dt
      if (!fired) {
        if (age < (ridge ? 2.25 : 0.48)) return
        pulse.start(
          { target: unit.id, points: [origins[direction], unit.at], end: blocked ? 'block' : 'hit' },
          ridge || elfLab ? 'sunlight' : undefined,
          role + direction,
        )
        fired = true
      }
      if (pulse.update(dt)) return
      pause += dt
      if (loop && pause > 1.16) prepare()
    }
  }
  let framing = ''
  function previewMotion(
    piece: MotionPiece,
    kind: Action['kind'],
    side: Unit['side'],
    loop: boolean,
    frameTime?: number,
  ) {
    if ((!motionLab && !elfLab) || previous?.id !== 'preview') return
    shown = undefined
    pulse.cancel(true)
    const orc = side === 'orc'
    const swap = kind === 'swap'
    const slide = swap || kind === 'step'
    const from: Point = [4, 4],
      to: Point = [5, 4]
    const unit: Unit = {
      id: 'motion-' + side + piece,
      side,
      role: piece,
      at: from,
      facing: (orc ? 2 : 0) + (kind === 'left' ? 1 : 0),
    }
    const partner: Unit = { id: 'motion-partner' + side, side, role: 'shield', at: to, facing: 0 }
    const units = swap ? [unit, partner] : [unit]
    models.sync(units)
    renderer.shadowMap.needsUpdate = true
    const frame = (swap ? 'swap' : slide ? 'step' : 'turn') + side + (elfLab ? piece : '')
    if (frame !== framing) {
      const center = world(from).lerp(world(to), slide ? 0.5 : 0)
      if (elfLab) {
        const angle: [number, number, number] = piece === 'core' ? [0.6, 1.32, 3] : [-0.75, 1.32, -3]
        focus({ position: center }, 0.32, angle, slide ? 3.26 : 2.52)
      } else if (slide) {
        if (orc) {
          center.z += 0.46
          if (swap) center.x -= 0.43
        }
        focus(
          { position: center },
          swap ? 1.6 : 1.4,
          orc
            ? swap
              ? [1.75, 1.4, 3.1]
              : [3.6, 1.48, 0.82]
            : swap
              ? [-2.55, 1.65, -2.7]
              : [1.54, 1.18, -3.4],
          swap ? 7.65 : orc ? 6.43 : 6.76,
        )
      } else {
        focus({ position: center }, 0.38, orc ? [1.6, 1.5, 2.5] : [-1.2, 1.65, -2.5], 3.05)
      }
      if (overhead) setMode(true)
      framing = frame
    }
    let next = kind
    let pause = 0.34
    function play() {
      const destination = unit.at === from ? to : from
      return models.move({ unit: unit.id, kind: next, to: slide ? index(destination) : -1 }, () => {
        if (slide) {
          partner.at = unit.at
          unit.at = destination
        } else {
          unit.facing = (unit.facing + (next === 'left' ? 3 : 1)) % 4
          next = next === 'left' ? 'right' : 'left'
        }
        models.sync(units)
      })
    }
    let moving = play()
    if (frameTime !== undefined) {
      step = undefined
      moving.sample(frameTime)
      return
    }
    step = (dt) => {
      pause -= dt
      if (pause > 0) return
      if (moving(dt)) {
        renderer.shadowMap.needsUpdate = true
      } else if (loop && !reduced.matches) {
        pause = 0.72
        moving = play()
      } else step = undefined
    }
  }
  return {
    motionLab,
    elfLab,
    previewMotion,
    preview,
    lab,
    update,
    showPieces(show: boolean) {
      if (previous?.id !== 'preview' || !mapPreview) return
      onInspect()
      if (veil && !show) pulse.cancel(true)
      models.sync(show ? previous.units : [])
      if (veil && show && !playVeil) {
        playVeil = veil.veilPreview(models, pulse, previous)
        playVeil(0)
      }
      renderer.shadowMap.needsUpdate = true
    },
    inspect(unit: DisplayUnit, card: HTMLElement) {
      const model = models.get(unit.id)
      const color = model.userData.team ?? unit.race ?? unit.side
      const tint = unit.race === 'undead' ? (color === 'human' ? 0x94baff : 0xc79bff)
        : color === 'orc' ? 0xff9871
        : color === 'elf' ? 0x96ed9c
        : color === 'beast' ? 0xf2b35a
        : 0x76d2ff
      const marker = mark(unit.at, [], tint)
      const anchor = world(unit.at)
      // Project after rendering so the card follows orbit, zoom and resize without React renders.
      follow = () => {
        if (!models.byCell.has(model)) return onInspect()
        marker.visible = model.visible
        marker.position.set(model.position.x, 0.04, model.position.z)
        anchor.copy(model.position)
        anchor.y += 0.3
        anchor.applyMatrix4(camera.matrixWorldInverse)
        const w = canvas.clientWidth,
          h = canvas.clientHeight
        const gap = 12 + (h * camera.projectionMatrix.elements[5] * 0.26) / -anchor.z
        anchor.applyMatrix4(camera.projectionMatrix)
        const hidden =
          !model.visible || Math.max(Math.abs(anchor.x), Math.abs(anchor.y), Math.abs(anchor.z)) > 1
        if (card.hidden !== hidden) card.hidden = hidden
        if (hidden) return
        const x = ((1 + anchor.x) * w) / 2,
          y = ((1 - anchor.y) * h) / 2
        const width = card.offsetWidth,
          height = card.offsetHeight
        const left = x - gap - width,
          right = x + gap
        const fitsLeft = left >= 10,
          fitsRight = right + width <= w - 10
        const beside = fitsLeft || fitsRight
        const posX = !beside ? x - width / 2 : fitsLeft && (!fitsRight || x < w / 2) ? left : right
        const posY = beside ? y - height / 2 : y > h / 2 ? y - gap - height : y + gap
        const bound = (p: number, max: number) => Math.round(Math.max(10, Math.min(p, max - 10)))
        card.style.transform = `translate(${bound(posX, w - width)}px,${bound(posY, h - height)}px)`
      }
      follow()
      return () => {
        follow = undefined
        marker.visible = false
      }
    },
    assist(onPick?: (index: number) => boolean, selected?: Unit, moves: Action[] = []) {
      pick = onPick
      if (!pick) canvas.style.cursor = ''
      if (!follow || selected) mark(selected?.at, moves)
    },
    reset: resetView,
    // The orcs start on the far ranks, so their player looks from there.
    setSide: (side?: Side) => setHome(side === 'orc'),
    bindRoots(bound: boolean, replay: boolean) {
      if (!roots || previous?.id !== 'preview') return
      if (roots.bind(bound, replay)) audio.cast('elf')
    },
    showExhibit(next: GalleryView) {
      if ((!gallery && !roots) || previous?.id !== 'preview') return
      onInspect()
      display = next
      for (const [model, unit] of models.byCell) {
        model.visible = next === 'all' || (unit.race === next.race && unit.role === next.role)
      }
      renderer.shadowMap.needsUpdate = true
      resetView()
    },
    setMode(top: boolean) {
      const returnToPiece = (lineup || reaper || throne || crown || grizzly || portals) && overhead && !top
      overhead = top
      setMode(top)
      if (roots && top) return roots.frame(display, true)
      if (exchange && top) {
        controls.target.copy(world([4.5, 1]))
        camera.position.copy(controls.target)
        camera.position.y = Math.max(3.8, 7.5 / camera.aspect)
        controls.update()
      }
      if (compare && top) {
        controls.target.copy(world([4, 4]))
        camera.position.copy(controls.target)
        camera.position.y = Math.max(35, 27 / camera.aspect)
        controls.update()
      }
      if (returnToPiece) resetView()
      if (gallery && top && display !== 'all') {
        const pair = pairs.indexOf(display.role),
          row = rows.indexOf(display.race)
        controls.target.copy(world([pair * 2 + 0.5, galleryRow(row)]))
        camera.position.copy(controls.target)
        camera.position.y = Math.max(3, 4.6 / camera.aspect)
        controls.update()
      }
    },
    previewCast(race: ArmyRace) {
      if (castLab && previous?.id === 'preview') cast?.trigger(race, reduced.matches)
    },
    setEffectsVolume(value: number) {
      audio.setVolume(value)
      castRaces.forEach(audio.prepareCast)
      if (roots) audio.prepareCast('elf')
    },
    setSpeed: (value: number) => {
      speed = value
      audio.setSpeed(speed)
    },
    dispose: () => {
      cast?.dispose()
      portraits.dispose()
      pulse.cancel(true)
      audio.dispose()
      models.clearFlight()
      observer.disconnect()
      dispose()
    },
  }
}
