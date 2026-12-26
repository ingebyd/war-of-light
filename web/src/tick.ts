import { playThroughSilentMode } from '../../src/battleAudio'

// A clock tick for the last ten seconds of a move. The ten recordings in public/sfx/clock
// grow heavier as the time runs out: tick-10 is the lightest, tick-01 the heaviest.
// tick-00 is the final strike when the time is out.
// They are built by Concepts/Clock/sounds.go.
let context: AudioContext | undefined
const buffers = new Map<number, AudioBuffer>()
const loading = new Map<number, Promise<void>>()

function load(ctx: AudioContext, second: number) {
  if (buffers.has(second) || loading.has(second)) return
  const name = '/sfx/clock/tick-' + String(second).padStart(2, '0') + '.wav'
  const request = fetch(name)
    .then((response) => {
      if (!response.ok) throw new Error('Unavailable sound: ' + name)
      return response.arrayBuffer()
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => void buffers.set(second, buffer))
    .catch(() => {})
    .finally(() => loading.delete(second))
  loading.set(second, request)
}

// Called from 15 seconds left, so even the first tick is ready on time.
export function prepareTicks(volume: number) {
  if (!volume || !window.AudioContext) return
  try {
    if (!context) {
      playThroughSilentMode()
      context = new AudioContext()
    }
    for (let s = 0; s <= 10; s++) load(context, s)
  } catch {
    // Without audio the clock still works silently.
  }
}

export function tick(volume: number, second: number) {
  if (!volume || document.hidden || !window.AudioContext || second < 0 || second > 10) return
  try {
    if (!context) {
      playThroughSilentMode()
      context = new AudioContext()
    }
    const ctx = context
    // Fetch all ten at the first tick, so the heavier ones are ready in time.
    for (let s = 0; s <= 10; s++) load(ctx, s)
    // Browsers keep audio locked until the page has had a click or a key press.
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    if (ctx.state !== 'running') return
    const buffer = buffers.get(second)
    // A tick that is not loaded yet is skipped: a late tick would land on the next second.
    if (!buffer) return
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = volume
    source.connect(gain).connect(ctx.destination)
    source.start()
  } catch {
    // A browser can deny audio. The clock must still work silently.
  }
}
