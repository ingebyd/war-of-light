import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { showtime } from './src/server/pace.ts'

const before = {
  units: [
    { id: 'orc1', role: 'core' },
    { id: 'human3', role: 'mirror' },
  ],
}
const shot = {
  points: [
    [0, 0],
    [0, 9],
  ],
  end: 'hit',
  target: 'orc1',
}

test('a turn is shown in full: the move, the charge, the beam and the impact', () => {
  assert.equal(showtime(undefined), 0)
  // A turn of a piece, 1.1 seconds of charge, 9 cells and a falling citadel.
  const turned = showtime({ from: [4, 4], action: { unit: 'human3', kind: 'left', to: -1 }, shot }, before)
  assert.equal(turned, 6000)
  const carried = showtime({ from: [4, 4], action: { unit: 'human3', kind: 'step', to: 45 }, shot }, before)
  assert.equal(carried, 8650)
})
test('the clock gives the undead time for a grasp, a swap or a throne transfer', () => {
  const time = (unit, kind, to) => showtime({ from: [4, 4], action: { unit, kind, to }, shot }, before, 'undead')
  assert.equal(time('human3', 'step', 45), 10000)
  assert.equal(time('human3', 'swap', 55), 10400)
  assert.equal(time('orc1', 'step', 55), 8600)
  assert.equal(time('human3', 'left', -1), 6000)
})

test('no recorded turn outlasts the time that bots wait for it', () => {
  const matches = JSON.parse(readFileSync(new URL('./src/landing/replays.json', import.meta.url)))
  for (const { turns } of matches)
    for (const turn of turns) assert.ok(showtime(turn) > 2500 && showtime(turn) < 11000)
})

test('bear pushes, exchanges and the fire transfer reserve their full animation', () => {
  const time = (unit, kind) => showtime({ from: [4, 4], action: { unit, kind, to: 55 }, shot }, before, 'beast')
  assert.equal(time('human3', 'step'), 7480)
  assert.equal(time('human3', 'swap'), 7780)
  assert.equal(time('orc1', 'step'), 8600)
})
