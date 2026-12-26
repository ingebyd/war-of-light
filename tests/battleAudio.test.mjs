import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { OrthographicCamera, Vector3 } from 'three'
import { battleAudio } from '../src/battleAudio.ts'

const at = new Vector3(0.5, 0, -1)

function setup(t, suspended = false) {
  const started = []
  const param = () => ({ value: 1, setTargetAtTime(value) { this.value = value } })
  const node = { connect(next) { return next } }
  class Mixer {
    state = suspended ? 'suspended' : 'running'
    async resume() {
      if (suspended) return
      await setImmediate()
      this.state = 'running'
    }
    currentTime = 0
    createGain() { return { ...node, gain: param() } }
    createStereoPanner() { return { ...node, pan: param() } }
    createBufferSource() {
      return {
        ...node, context: this, playbackRate: param(),
        start() { started.push(this) },
        stop() { this.stopped = true },
      }
    }
    async decodeAudioData(key) { return { key, duration: 1 } }
    async close() { this.state = 'closed' }
  }
  globalThis.window = Object.assign(new EventTarget(), { AudioContext: Mixer })
  globalThis.AudioContext = Mixer
  globalThis.document = new EventTarget()
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true, arrayBuffer: async () => url.slice('/sfx/'.length, -4),
  }))
  const audio = battleAudio(new OrthographicCamera())
  audio.setVolume(0.65)
  t.after(() => {
    audio.dispose()
    delete globalThis.document
    delete globalThis.AudioContext
    delete globalThis.window
  })
  function unlock() {
    suspended = false
    window.dispatchEvent(new Event('keydown'))
  }
  return { audio, started, unlock, keys: () => started.map((s) => s.buffer.key) }
}

test('the first keyboard cast waits for the browser audio unlock', async (t) => {
  const { audio, keys, unlock } = setup(t, true)
  audio.prepareCast('undead')
  await setImmediate()
  unlock()
  audio.cast('undead')
  await setImmediate()
  assert.deepEqual(keys(), ['undead/cast'])
})

test('beam and target have independent sounds, and a block leaves the model intact', async (t) => {
  const { audio, keys } = setup(t)
  audio.impact('human', 'orc', 'shield', true, at)
  await setImmediate()
  assert.deepEqual(keys(), ['human/impact'])
  const groups = {
    human: ['axis', 'halo', 'bastion', 'orbit'],
    orc: ['fang', 'ratchet', 'maw', 'smelter'],
    elf: ['moon-dew', 'twin-leaf', 'ridge', 'seed-vault'],
    undead: ['dead-hand', 'night-bat', 'sarcophagus', 'split-throne'],
    beast: ['moon-dew', 'twin-leaf', 'ridge', 'seed-vault'],
  }
  for (const [race, names] of Object.entries(groups)) {
    for (const [i, role] of ['mirror', 'prism', 'shield', 'core'].entries()) {
      audio.prepare('orc', race, role)
      await setImmediate()
      audio.impact('orc', race, role, false, at)
      assert.deepEqual(keys().slice(-2), ['orc/impact', 'destroy/' + names[i]])
    }
    for (const event of ['charge', 'shot', 'flight', 'reflect', 'impact']) {
      const file = new URL('../web/public/sfx/' + race + '/' + event + '.wav', import.meta.url)
      assert.equal(readFileSync(file).toString('ascii', 8, 12), 'WAVE')
    }
    for (const name of names) {
      const file = new URL('../public/sfx/destroy/' + name + '.wav', import.meta.url)
      assert.equal(readFileSync(file).toString('ascii', 8, 12), 'WAVE')
    }
  }
})

test('beastfolk charge, fire, reflect and block use the dedicated pack', async (t) => {
  const { audio, keys, started } = setup(t)
  audio.charge('beast', at)
  audio.prepare('beast', 'beast', 'shield')
  await setImmediate()
  audio.fire('beast', at)
  audio.reflect('beast', at)
  audio.arrive()
  audio.impact('beast', 'beast', 'shield', true, at)
  assert.deepEqual(keys(), ['beast/charge', 'beast/shot', 'beast/flight', 'beast/reflect', 'beast/impact'])
  assert.ok(started[0].stopped && started[2].stopped)
})

test('flight loops until arrival and stale loads cannot sound after cancellation', async (t) => {
  const { audio, started, keys } = setup(t)
  audio.fire('human', at)
  audio.cancel()
  await setImmediate()
  assert.deepEqual(keys(), [])
  audio.charge('elf', at)
  await setImmediate()
  audio.fire('elf', at)
  audio.reflect('human', at)
  audio.follow(at)
  await setImmediate()
  assert.deepEqual(keys(), ['elf/charge', 'elf/shot', 'elf/flight', 'human/reflect'])
  assert.ok(started[0].stopped)
  const flight = started[2]
  assert.ok(flight.loop && !flight.stopped)
  audio.setSpeed(2)
  assert.equal(flight.playbackRate.value, 2)
  audio.arrive()
  assert.ok(flight.stopped)
  audio.setVolume(0)
  assert.ok(started.every((s) => s.stopped))
  audio.fire('orc', at)
  await setImmediate()
  assert.equal(started.length, 4)
})

test('sound plays through the iPhone silent mode once the player turns it on', async (t) => {
  const session = { type: 'auto' }
  Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true })
  t.after(() => delete navigator.audioSession)
  assert.equal(session.type, 'auto')
  setup(t)
  assert.equal(session.type, 'playback')
})

test('ability buttons restart a single voice, respect mute and use five separate cues', async (t) => {
  const { audio, keys, started } = setup(t)
  const races = ['human', 'orc', 'elf', 'undead', 'beast']
  const recordings = []
  for (const race of races) {
    const file = readFileSync(new URL('../web/public/sfx/' + race + '/cast.wav', import.meta.url))
    assert.equal(file.toString('ascii', 8, 12), 'WAVE')
    assert.equal(file.readUInt32LE(24), 48000)
    assert.equal(file.readUInt32LE(40) / file.readUInt32LE(28), 1.6)
    assert.ok(!recordings.some(other => other.equals(file)))
    recordings.push(file)
    audio.prepareCast(race)
  }
  await setImmediate()
  audio.setSpeed(.5)
  for (const race of [...races, 'beast']) audio.cast(race)
  assert.deepEqual(keys(), [...races, 'beast'].map(race => race + '/cast'))
  assert.ok(started.slice(0, -1).every(source => source.stopped))
  assert.ok(!started.at(-1).stopped)
  assert.equal(started.at(-1).playbackRate.value, .5)
  audio.setVolume(0)
  audio.cast('elf')
  assert.ok(started.at(-1).stopped)
  assert.equal(started.length, 6)
})
