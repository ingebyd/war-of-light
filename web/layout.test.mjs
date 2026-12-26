import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseJournal } from './src/layout.ts'

test('the battle log returns to its saved place and ignores broken data', () => {
  const layout = { mode: 'sidebar', docked: true, pos: { x: 100, y: 40 } }
  assert.deepEqual(parseJournal(JSON.stringify(layout)), layout)
  for (const saved of [null, '', '{', 'null', '[]', '{"mode":"sidebar"}',
    JSON.stringify({ ...layout, mode: 'other' }), JSON.stringify({ ...layout, pos: { x: 120, y: 0 } })])
    assert.equal(parseJournal(saved), undefined)
})
