import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cairnBoard } from '../src/cairnBoard.ts'

const first = { side: 'human', at: [3, 4] }
const second = { side: 'orc', at: [6, 5] }
const shot = { end: 'block', points: [[3, 1], first.at] }

function fixture() {
  const views = []
  const board = cairnBoard(() => {
    const state = { sounds: [] }
    views.push(state)
    return {
      place(at) { state.at = at },
      hide() { state.at = undefined },
      pose(rise, impact, decay) { Object.assign(state, { rise, impact, decay }) },
      contact(from, tile) { return { from, tile } },
      sound(event) { state.sounds.push(event) },
    }
  })
  return { board, views }
}

test('a cairn rises once and absorbs only an untargeted block at its cell', () => {
  const { board, views } = fixture()
  const effects = { cairns: [first] }
  board.sync(effects, true)
  const [prop] = views
  assert.equal(prop.rise, 0)
  board.update(.12)
  board.update(1.1)
  assert.deepEqual(prop.sounds, ['rise'])
  assert.equal(board.intercept({ ...shot, target: 'shield' }), undefined)
  assert.equal(board.intercept({ ...shot, end: 'exit' }), undefined)
  assert.equal(board.intercept({ ...shot, points: [[1, 1], [1, 3]] }), undefined)
  const hit = board.intercept({ ...shot, points: [[0, 1], [3, 1], first.at] })
  assert.deepEqual(hit.point, { from: [3, 1], tile: first.at })
  hit.arrive()
  board.update(.2)
  assert.equal(prop.impact, .2)
  board.sync(effects, true)
  board.update(2)
  assert.deepEqual(prop.sounds, ['rise', 'absorb'])
  assert.deepEqual(prop.at, first.at)
})

test('two undead players restore independently and the expired cairn stops blocking immediately', () => {
  const { board, views } = fixture()
  board.sync({ cairns: [first, second] })
  const [a, b] = views
  assert.ok(a.rise > 1.1 && b.rise > 1.1)
  assert.deepEqual(a.sounds, [])
  board.sync({ cairns: [second] }, true)
  assert.equal(board.intercept(shot), undefined)
  board.update(.5)
  assert.equal(a.decay, .5)
  assert.equal(b.decay, -1)
  board.update(1.3)
  assert.equal(a.at, undefined)
  assert.deepEqual(b.at, second.at)
  board.sync()
  assert.equal(b.at, undefined)
  board.sync({ cairns: [first] })
  assert.equal(views.length, 2)
  assert.deepEqual(a.at, first.at)
  assert.deepEqual(a.sounds, [])
})
