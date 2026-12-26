import test from 'node:test'
import assert from 'node:assert/strict'
import { icicleBank } from '../src/icefall.ts'

test('White Pass has reproducible but distinct ice formations outside each playing edge', () => {
  const first = icicleBank(10.38, 1547)
  assert.deepEqual(first.attributes.position.array, icicleBank(10.38, 1547).attributes.position.array)
  for (let side = 0; side < 4; side++) {
    const bank = side === 0 ? first : icicleBank(10.38, 1547 + 731 * side)
    if (side) assert.notDeepEqual(bank.attributes.position.array, first.attributes.position.array)
    bank.computeBoundingBox()
    const { min, max } = bank.boundingBox
    assert.ok(min.z > 0.4 && max.z < 0.6)
    assert.ok(min.y < -0.8 && max.y < 0)
    const { position, normal, uv } = bank.attributes
    let roots = 0,
      tips = 0
    for (let i = 0; i < position.count; i++) {
      if (uv.getX(i) === 0) {
        roots++
        assert.ok(position.getY(i) > -0.31 && position.getY(i) < -0.24)
      }
      if (uv.getX(i) === 1) tips++
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 0.001)
    }
    assert.ok(roots > 0)
    assert.equal(roots, tips)
  }
})
