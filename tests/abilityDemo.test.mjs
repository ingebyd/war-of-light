import { test } from 'node:test'
import assert from 'node:assert/strict'
import { craneCarry, craneDemo, fullCharge } from '../src/abilityDemo.ts'

const units = [
  { id: 'c', side: 'orc', role: 'core', at: [4, 9], facing: 2 },
  { id: 'm', side: 'orc', role: 'mirror', at: [4, 7], facing: 2 },
  { id: 'b', side: 'orc', role: 'mirror', at: [4, 6], facing: 2 },
  { id: 'h', side: 'human', role: 'mirror', at: [4, 2], facing: 0 },
]

test('the crane carries one cell farther than a step onto an empty square', () => {
  const carry = craneCarry(units)
  assert.ok(carry)
  assert.equal(carry.unit.side, 'orc')
  assert.notEqual(carry.unit.role, 'core')
  const dx = carry.to[0] - carry.unit.at[0]
  const dy = carry.to[1] - carry.unit.at[1]
  assert.equal(Math.max(Math.abs(dx), Math.abs(dy)), 2)
  assert.ok(dx % 2 === 0 && dy % 2 === 0, 'straight line in one of 8 directions')
  assert.ok(!units.some((u) => u.at[0] === carry.to[0] && u.at[1] === carry.to[1]))
})

test('the demo charges to full, uses the crane, and charges again', () => {
  const moves = []
  const models = {
    sync() {},
    move(action, placed) {
      moves.push(action)
      let left = 1
      return (dt) => {
        left -= dt
        if (left > 0) return true
        placed()
        return false
      }
    },
  }
  const seen = []
  const step = craneDemo(models, units, (s) => seen.push(s.orc))
  for (let i = 0; i < 2000; i++) step(0.05)
  assert.ok(moves.length >= 2, 'used at least twice')
  assert.ok(seen.some((s) => s.mode === 'ready' && s.charge === fullCharge))
  const used = seen.findIndex((s) => s.mode === 'effect')
  assert.equal(seen[used].charge, 0)
  assert.ok(seen.slice(used).some((s) => s.mode === 'charging' && s.charge > 0), 'recharges after use')
  // The second carry returns the piece, so the loop keeps the board as it was.
  const start = units.find((u) => u.id === moves[0].unit).at
  assert.equal(moves[1].unit, moves[0].unit)
  assert.equal(moves[1].to, start[0] + start[1] * 10)
})

test('Recalibration turns two human pieces under a sight and turns them back on the next use', () => {
  const board = [
    ...units,
    { id: 'h2', side: 'human', role: 'shield', at: [5, 3], facing: 0 },
    { id: 'hc', side: 'human', role: 'core', at: [4, 0], facing: 0 },
  ]
  const turns = []
  const models = {
    sync() {},
    move(action, placed) {
      if (action.to === -1) turns.push(action)
      let left = 0.5
      return (dt) => {
        left -= dt
        if (left > 0) return true
        placed()
        return false
      }
    },
  }
  let sights = 0
  const released = []
  const sight = () => {
    sights++
    let gone = false
    return { update: () => !gone, release: () => { gone = true; released.push(true) } }
  }
  const step = craneDemo(models, board, () => {}, sight)
  for (let i = 0; i < 4000; i++) step(0.05)
  assert.ok(turns.length >= 4, 'two uses of two turns each')
  assert.deepEqual(new Set(turns.slice(0, 2).map((t) => t.unit)), new Set(['h', 'h2']))
  assert.deepEqual(turns.slice(0, 2).map((t) => t.kind), ['right', 'right'])
  assert.deepEqual(turns.slice(2, 4).map((t) => t.kind), ['left', 'left'])
  assert.ok(sights >= 4 && released.length >= 4, 'each turned piece gets a sight that fades')
})
