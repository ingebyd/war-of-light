// The landing battle: recorded matches between AI agents on the game's own board, models, beam and impacts (src/).
import { DefaultLoadingManager as manager, MOUSE } from '../../../src/three'
import { battlefield } from '../../../src/battlefield'
import { army } from '../../../src/army'
import { strikes } from '../../../src/strike'
import { battleAudio } from '../../../src/battleAudio'
import type { Action, Side, Turn, Unit } from '../../../src/match'
import { play, type State } from './rules'
import records from './replays.json'

export interface Recording {
  human: string
  orc: string
  models?: Record<Side, string>
  ranks?: Record<Side, number>
  minutes: number
  winner: Side
  initial: Unit[]
  turns: Turn[]
  remarks: Record<'ru' | 'en', (string | null)[]>
}
export const recordings = records as unknown as Recording[]
export interface Events {
  progress(share: number): void
  reset(match: number): void
  start(side: Side): void
  done(turn: Turn): void
  end(winner: Side): void
}

const thinking = 1.3
const intermission = 7
const cameraKeys = /^(Arrow|Key[WASD]$)/

export async function battle(canvas: HTMLCanvasElement, on: Events) {
  const listeners = new AbortController()
  // The page keeps its arrow keys: this listener runs before the camera's own one.
  canvas.ownerDocument.addEventListener(
    'keydown',
    (e) => {
      if (cameraKeys.test(e.code)) e.stopImmediatePropagation()
    },
    { signal: listeners.signal },
  )
  // The field and the armies queue separate batches. Reserve the last step for the first render.
  const batch = (start: number, end: number) => {
    let share = start
    on.progress(start)
    manager.onProgress = (_, loaded, total) => {
      share = Math.max(share, start + (end - start) * (loaded / total))
      on.progress(share)
    }
  }
  const previousProgress = manager.onProgress
  batch(0, 0.32)
  // The landing ships light copies of the heavy board textures.
  manager.setURLModifier((url) => url.replace(/^\/art\/(.+)\.png$/, '/landing/$1.webp'))
  const field = await battlefield(canvas, true).finally(() => {
    manager.setURLModifier(undefined)
    manager.onProgress = previousProgress
  })
  const { scene, renderer, camera, controls } = field
  const audio = battleAudio(camera)

  batch(0.32, 0.94)
  const models = await army(scene, field.pass).finally(() => {
    manager.onProgress = previousProgress
  })
  const pulse = strikes(scene, models, renderer, audio, field.finale)

  // Page scrolling wins over zooming, and a plain drag orbits the board.
  controls.enableZoom = false
  controls.enablePan = false
  controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: null, RIGHT: null }
  Reflect.set(controls, 'translate', () => {})
  canvas.style.touchAction = 'pan-y'

  let state: State = { units: recordings[0].initial, side: 'human' }
  let closed = false
  let count = 0
  let step: ((dt: number) => boolean) | undefined
  let finish: (() => void) | undefined
  function sync() {
    models.sync(state.units)
    pulse.occupy(state.units)
    renderer.shadowMap.needsUpdate = true
  }
  const animate = (next: (dt: number) => boolean) =>
    new Promise<void>((resolve) => {
      step = next
      finish = resolve
    })
  const wait = (seconds: number) => animate((dt) => (seconds -= dt) > 0)

  async function enter() {
    sync()
    let time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
    await animate((dt) => {
      time += dt
      for (const [model, unit] of models.byCell) {
        const row = Math.min(unit.at[1], 9 - unit.at[1])
        const k = Math.min(1, Math.max(0, (time - row * 0.07) / 0.5))
        model.position.y = 0.9 * (1 - k) ** 2
        model.visible = k > 0
      }
      renderer.shadowMap.needsUpdate = true
      return time < 0.9
    })
  }
  async function perform(action: Action) {
    const next = play(state, action)
    const { turn } = next
    const moving = models.move(action, () =>
      pulse.start(turn.shot, models.source(turn.side), String(++count), () => {}),
    )
    await animate((dt) => {
      if (!moving(dt)) return pulse.update(dt)
      renderer.shadowMap.needsUpdate = true
      return true
    })
    state = next.state
    sync()
    on.done(turn)
  }
  async function show() {
    for (let match = 0; !closed; match = (match + 1) % recordings.length) {
      const { initial, turns, winner } = recordings[match]
      pulse.cancel(true)
      if (count) field.reset()
      state = { units: initial, side: 'human' }
      on.reset(match)
      await enter()
      for (const { side, action } of turns) {
        on.start(side)
        await wait(thinking)
        await perform(action)
      }
      on.end(winner)
      await wait(intermission)
    }
  }

  let last = 0
  let shown = false
  let speed = 1
  function frame(now: number) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000)
    last = now
    controls.advance(dt)
    field.weather(now / 1000, dt)
    field.advanceCamera(dt * speed)
    if (step && !step(dt * speed)) {
      const done = finish
      step = finish = undefined
      done?.()
    }
    models.update(dt)
    renderer.render(scene, camera)
  }
  const size = new ResizeObserver(field.resize)
  field.resize()
  size.observe(canvas)
  // The board rests while it is off the screen.
  const seen = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === shown) return
    shown = entry.isIntersecting
    if (!shown) audio.cancel()
    last = 0
    renderer.setAnimationLoop(shown ? frame : null)
  })
  void show()
  frame(0)
  seen.observe(canvas)

  return {
    setMode: field.setMode,
    reset: () => field.reset(),
    setSound(enabled: boolean) {
      audio.setVolume(enabled ? 0.65 : 0)
    },
    setSpeed(value: number) {
      speed = value
      audio.setSpeed(speed)
    },
    dispose() {
      closed = true
      step = finish = undefined
      listeners.abort()
      size.disconnect()
      seen.disconnect()
      pulse.cancel(true)
      audio.dispose()
      field.dispose()
    },
  }
}
