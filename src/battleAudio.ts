import type { Camera, Vector3 } from 'three'
import type { Role } from './match'
import type { ArmyRace } from './armyRaces'

export type Voice = ArmyRace
const woodland = { mirror: 'moon-dew', prism: 'twin-leaf', shield: 'ridge', core: 'seed-vault' }
const destruction = {
  human: { mirror: 'axis', prism: 'halo', shield: 'bastion', core: 'orbit' },
  orc: { mirror: 'fang', prism: 'ratchet', shield: 'maw', core: 'smelter' },
  elf: woodland,
  undead: { mirror: 'dead-hand', prism: 'night-bat', shield: 'sarcophagus', core: 'split-throne' },
  // The beast pack has beam effects only. Reuse wood and glass for the break layer.
  beast: woodland,
} satisfies Record<Voice, Record<Exclude<Role, 'source'>, string>>

// One mixer per board, including when the landing switches between model sets.
export function battleAudio(camera: Camera) {
  const listeners = new AbortController()
  const { signal } = listeners
  const buffers = new Map<string, AudioBuffer>()
  const loading = new Map<string, Promise<AudioBuffer>>()
  let context: AudioContext | undefined
  let resuming: Promise<void> | undefined
  let master: GainNode | undefined
  let volume = 0
  let speed = 1

  function unlock() {
    if (!volume || document.hidden || !window.AudioContext || signal.aborted) return
    try {
      if (!context) {
        playThroughSilentMode()
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = volume
        master.connect(context.destination)
      }
      if (context.state === 'suspended') resuming = context.resume().catch(() => {})
    } catch {
      // A browser can deny audio. The board must still be playable.
    }
  }
  for (const event of ['pointerdown', 'click', 'keydown']) window.addEventListener(event, unlock, { signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) cancel()
      else unlock()
    },
    { signal },
  )

  function load(key: string, ctx: AudioContext) {
    const pending = loading.get(key)
    if (pending) return pending
    const request = fetch('/sfx/' + key + '.wav', { signal })
      .then((response) => {
        if (!response.ok) throw new Error('Unavailable sound: ' + key)
        return response.arrayBuffer()
      })
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        if (!signal.aborted) buffers.set(key, buffer)
        return buffer
      })
      .finally(() => loading.delete(key))
    loading.set(key, request)
    return request
  }

  function pan(at: Vector3) {
    return Math.max(-0.8, Math.min(0.8, at.clone().project(camera).x * 0.75))
  }

  type Sound = { source: AudioBufferSourceNode; gain: GainNode; stereo: StereoPannerNode }
  const active = new Set<Sound>()
  let flight: Sound | undefined
  let charge: Sound | undefined
  let invocation: Sound | undefined

  function stop(sound?: Sound) {
    if (!sound || !active.delete(sound)) return
    const now = sound.source.context.currentTime
    sound.gain.gain.setTargetAtTime(0, now, 0.008)
    if (sound.source.buffer) sound.source.stop(now + 0.05)
  }
  function cancel() {
    active.forEach(stop)
    flight = charge = invocation = undefined
  }

  function play(key: string, at: Vector3 | null, level = 1, loop = false) {
    const ctx = context
    if (!volume || document.hidden || !ctx || !master || signal.aborted) return
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = at ? pan(at) : 0
    source.loop = loop
    source.playbackRate.value = speed
    source.connect(stereo).connect(gain).connect(master)
    const sound = { source, gain, stereo }
    active.add(sound)
    source.onended = () => active.delete(sound)
    const start = ctx.currentTime
    const requested = performance.now()
    function begin(buffer: AudioBuffer) {
      // A cold fetch can outlive the shot. Never replay an old event on a new turn.
      if (!active.has(sound) || source.context.state !== 'running') return stop(sound)
      const offset = (source.context.currentTime - start) * speed
      if (!loop && offset >= buffer.duration) return stop(sound)
      source.buffer = buffer
      gain.gain.value = 0
      gain.gain.setTargetAtTime(level, source.context.currentTime, loop ? 0.01 : 0.001)
      source.start(0, offset < 0.075 ? 0 : offset % buffer.duration)
    }
    // Schedule cached hits before synchronous geometry fracture work on the same frame.
    const ready = buffers.get(key)
    // A first key press can reach the cached cue before the browser has
    // finished unlocking audio. Avoid replaying an old cue after a later click.
    if (at === null && ctx.state === 'suspended' && resuming) {
      void Promise.all([resuming, ready ?? load(key, ctx)]).then(([, buffer]) => {
        if (performance.now() - requested < 300) begin(buffer)
        else stop(sound)
      }).catch(() => active.delete(sound))
    } else if (ready) begin(ready)
    else void load(key, ctx).then(begin).catch(() => active.delete(sound))
    return sound
  }

  return {
    setVolume(value: number) {
      volume = value
      if (!volume) cancel()
      else unlock()
      if (master && context) master.gain.setTargetAtTime(volume, context.currentTime, 0.012)
    },
    setSpeed(value: number) {
      speed = value
      for (const { source } of active) source.playbackRate.value = speed
    },
    prepare(race: Voice, target?: Voice, role?: Role) {
      if (!context || !volume || signal.aborted) return
      const keys = [race + '/shot', race + '/flight', race + '/impact']
      if (target && role && role !== 'source') keys.push('destroy/' + destruction[target][role])
      for (const voice of Object.keys(destruction)) {
        if (voice !== 'beast' || race === 'beast' || target === 'beast') keys.push(voice + '/reflect')
      }
      for (const key of keys) if (!buffers.has(key)) void load(key, context).catch(() => {})
    },
    prepareCast(race: Voice) {
      const key = race + '/cast'
      if (context && volume && !signal.aborted && !buffers.has(key)) void load(key, context).catch(() => {})
    },
    cast(race: Voice) {
      stop(invocation)
      invocation = play(race + '/cast', null, .82)
    },
    // Ability machinery: the human servo and the overloaded orc winch.
    machine(key: 'human/servo' | 'orc/overload', at: Vector3, level = 1) {
      play(key, at, level)
    },
    prepareMachine(key: 'human/servo' | 'orc/overload') {
      if (context && volume && !signal.aborted && !buffers.has(key)) void load(key, context).catch(() => {})
    },
    cairn(event: 'rise' | 'absorb', at: Vector3) {
      play('undead/cairn-' + event, at, .75)
    },
    charge(race: Voice, at: Vector3) {
      charge = play(race + '/charge', at)
    },
    fire(race: Voice, at: Vector3) {
      stop(charge)
      play(race + '/shot', at)
      flight = play(race + '/flight', at, 1, true)
    },
    follow(at: Vector3) {
      if (flight && context) flight.stereo.pan.setTargetAtTime(pan(at), context.currentTime, 0.025)
    },
    reflect(race: Voice, at: Vector3) {
      play(race + '/reflect', at)
    },
    arrive() {
      stop(flight)
      flight = undefined
    },
    impact(beam: Voice, race: Voice, role: Role, blocked: boolean, at: Vector3) {
      play(beam + '/impact', at, blocked ? 1 : 0.68)
      if (!blocked && role !== 'source') play('destroy/' + destruction[race][role], at)
    },
    cancel,
    dispose() {
      cancel()
      listeners.abort()
      buffers.clear()
      void context?.close().catch(() => {})
    },
  }
}

// Safari mutes page audio while the iPhone is in silent mode, unless the page
// says its sound is playback, as a video or music app would. The player turned
// the game sound on, so the battle plays it. Call before any sound starts.
export function playThroughSilentMode() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  try {
    if (session && session.type !== 'playback') session.type = 'playback'
  } catch {
    // Older browsers have no audio session. Sound then follows the device.
  }
}
