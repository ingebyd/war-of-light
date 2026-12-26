import assert from 'node:assert/strict'
import { test } from 'node:test'
import { destroyed } from './src/destroyed.ts'

const turn = (shot) => ({ side: 'human', action: { unit: 'human8', kind: 'right', to: -1 }, from: [7, 2], shot })
test('the log names the piece a beam knocked out, its owner and square', () => {
  const points = [[0, 0], [0, 3], [5, 3]]
  assert.deepEqual(destroyed(turn({ points, end: 'hit', target: 'orc2' })), { side: 'orc', role: 'shield', at: [5, 3] })
  // Friendly fire counts against the side that lost the piece.
  assert.deepEqual(destroyed(turn({ points, end: 'hit', target: 'human1' })), { side: 'human', role: 'core', at: [5, 3] })
  assert.equal(destroyed(turn({ points, end: 'block', target: 'orc2' })), undefined)
  assert.equal(destroyed(turn({ points, end: 'exit' })), undefined)
  assert.equal(destroyed(turn({ points: [], end: 'none' })), undefined)
})
