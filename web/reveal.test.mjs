import assert from 'node:assert/strict'
import { test } from 'node:test'
import { revealed } from './src/reveal.ts'

const at = (ply, id = 'a') => ({ id, ply })
test('the log names a loss only once the beam has landed', () => {
  // Turn 3 is on its way: its move is known, its outcome is not.
  assert.deepEqual(revealed(at(3), at(2), at(1)), { moves: 3, outcomes: 2 })
  // The beam landed, the wreck still burns.
  assert.deepEqual(revealed(at(3), at(2), at(3)), { moves: 3, outcomes: 3 })
  assert.deepEqual(revealed(at(3), at(3), at(1)), { moves: 3, outcomes: 3 })
})
test('queued turns stay out of the log until the board reaches them', () => {
  assert.deepEqual(revealed(at(6), at(2)), { moves: 3, outcomes: 2 })
  // The board still shows the end of the previous round.
  assert.deepEqual(revealed(at(1, 'b'), at(9), at(9)), { moves: 0, outcomes: 0 })
})
test('without a board the log is complete', () => {
  assert.deepEqual(revealed(at(4)), { moves: 4, outcomes: 4 })
})
