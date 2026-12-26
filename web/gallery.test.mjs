import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exhibits, sizeComparison } from './src/gallery.ts'

test('the scale preview lines up all five armies by role with a clear row between them', () => {
  const units = sizeComparison()
  assert.equal(units.length, 25)
  assert.equal(new Set(units.map((unit) => unit.id)).size, units.length)
  assert.equal(new Set(units.map((unit) => unit.at.join(','))).size, units.length)
  for (const role of ['source', 'mirror', 'core', 'prism', 'shield']) {
    const column = units.filter((unit) => unit.role === role)
    assert.deepEqual(column.map((unit) => unit.race), ['human', 'elf', 'orc', 'undead', 'beast'])
    assert.deepEqual(column.map((unit) => unit.at[1]), [8, 6, 4, 2, 0])
    assert.equal(new Set(column.map((unit) => unit.at[0])).size, 1)
  }
})

test('the armory fits two adjacent finishes of each playable model on one board', () => {
  const models = exhibits()
  assert.equal(models.length, 50)
  assert.equal(new Set(models.map((m) => m.id)).size, models.length)
  assert.equal(new Set(models.map((m) => m.at.join(','))).size, models.length)
  for (const model of models) {
    assert.ok(model.at.every((v) => Number.isInteger(v) && v >= 0 && v < 10))
  }
  for (const race of ['human', 'orc', 'elf', 'undead', 'beast']) {
    for (const role of ['source', 'shield', 'mirror', 'prism', 'core']) {
      const pair = models.filter((m) => m.race === race && m.role === role)
      assert.deepEqual(
        pair.map((m) => m.side),
        ['human', 'orc'],
      )
      const [x, y] = pair[0].at
      assert.deepEqual(pair[1].at, [x + 1, y])
    }
  }
})
