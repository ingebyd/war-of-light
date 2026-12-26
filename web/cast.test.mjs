import test from 'node:test'
import assert from 'node:assert/strict'
import { castStep } from './src/cast.ts'

const step = { unit: 'hm', kind: 'step', to: 11 }

test('cairn asks for a lit cell, then casts there', () => {
  const legal = [step, { unit: '', kind: 'cairn', to: 21 }, { unit: '', kind: 'cairn', to: 22 }]
  let s = castStep(legal, {})
  assert.equal(s.stage, 'cell')
  assert.deepEqual(s.cells, [21, 22])
  s = castStep(legal, { to: 22 })
  assert.equal(s.chosen, legal[2])
})

test('crane picks an own piece, then one of its landing cells', () => {
  const legal = [step, { unit: 'om', kind: 'crane', to: 40 }, { unit: 'om', kind: 'crane', to: 44 }, { unit: 'osh', kind: 'crane', to: 60 }]
  assert.deepEqual(castStep(legal, {}).pieces, ['om', 'osh'])
  const s = castStep(legal, { unit: 'om' })
  assert.equal(s.stage, 'cell')
  assert.deepEqual(s.cells, [40, 44])
  assert.equal(castStep(legal, { unit: 'om', to: 44 }).chosen, legal[2])
})

test('roots cast as soon as the enemy piece is picked', () => {
  const legal = [{ unit: 'om', kind: 'roots', to: -1 }, { unit: 'op', kind: 'roots', to: -1 }]
  assert.equal(castStep(legal, {}).stage, 'unit')
  assert.equal(castStep(legal, { unit: 'op' }).chosen, legal[1])
})

test('howl asks for a rotation after the piece', () => {
  const legal = [
    { unit: 'om', kind: 'howl', to: -1, spin: 'left' },
    { unit: 'om', kind: 'howl', to: -1, spin: 'right' },
  ]
  const s = castStep(legal, { unit: 'om' })
  assert.equal(s.stage, 'spin')
  assert.deepEqual(s.spins, ['left', 'right'])
  assert.equal(s.chosen, undefined)
  assert.equal(castStep(legal, { unit: 'om', spin: 'right' }).chosen, legal[1])
})

test('recalibration takes two pieces, each with its own rotation', () => {
  const legal = [
    { unit: 'hm', kind: 'recalibrate', to: -1, spin: 'left', other: 'hsh', otherSpin: 'left' },
    { unit: 'hm', kind: 'recalibrate', to: -1, spin: 'left', other: 'hsh', otherSpin: 'right' },
    { unit: 'hm', kind: 'recalibrate', to: -1, spin: 'right', other: 'hp', otherSpin: 'left' },
  ]
  assert.equal(castStep(legal, { unit: 'hm' }).stage, 'spin')
  const second = castStep(legal, { unit: 'hm', spin: 'left' })
  assert.equal(second.stage, 'other')
  assert.deepEqual(second.pieces, ['hsh'])
  const last = castStep(legal, { unit: 'hm', spin: 'left', other: 'hsh' })
  assert.equal(last.stage, 'spin')
  assert.deepEqual(last.spins, ['left', 'right'])
  assert.equal(castStep(legal, { unit: 'hm', spin: 'left', other: 'hsh', otherSpin: 'right' }).chosen, legal[1])
})

test('no ready ability, nothing to cast', () => {
  assert.equal(castStep([step], {}).kind, undefined)
})
