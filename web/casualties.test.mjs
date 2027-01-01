import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clearOfLog } from './src/layout.ts'

const area = { left: 30, top: 130, width: 1380, height: 690 }
const panel = { width: 108, height: 320 }
const log = (left, top, open = true, width = 345) => ({ left, top, right: left + width, bottom: area.top + area.height - 16, open })
const top = { inset: 88, top: 16 }
const home = { inset: 16, bottom: 16 }

test('the casualty panel stands in its corner while the battle log is elsewhere', () => {
  assert.deepEqual(clearOfLog(area, panel, 'orc', top), home)
  const right = log(area.left + area.width - 16 - 345, 650)
  assert.deepEqual(clearOfLog(area, panel, 'human', top, right), home)
  // A log dragged to the top right corner leaves the bottom free.
  assert.deepEqual(clearOfLog(area, panel, 'orc', top, { ...right, top: 146, bottom: 300 }), home)
  // A docked log reports nothing and a log beside the board is outside its view.
  assert.deepEqual(clearOfLog(area, panel, 'orc', top, { ...right, left: 1420, right: 1760 }), home)
})
test('the casualty panel stands above the folded log', () => {
  const button = log(area.left + area.width - 16 - 160, 760, false, 160)
  assert.deepEqual(clearOfLog(area, panel, 'orc', top, button), { inset: 16, bottom: 72 })
  assert.deepEqual(clearOfLog(area, panel, 'human', top, button), home)
})
test('a growing log never moves or covers the casualty panel', () => {
  const at = (y) => clearOfLog(area, panel, 'orc', top, log(area.left + area.width - 16 - 345, y))
  assert.deepEqual(at(700), { inset: 88, top: 16, room: 326 })
  for (const y of [650, 560, 478]) assert.deepEqual(at(y), at(700))
  // The same on the left side when the log is dragged there.
  assert.deepEqual(clearOfLog(area, panel, 'human', top, log(area.left + 16, 650)), at(700))
  // A low view has no room for both.
  const low = { ...area, height: 480 }
  const open = { left: 1049, top: 400, right: 1394, bottom: 594, open: true }
  assert.deepEqual(clearOfLog(low, panel, 'orc', top, open), home)
})
test('on a wide screen the casualty panel stands between the board and the open log', () => {
  const wide = { left: 40, top: 130, width: 1840, height: 860 }
  const open = { left: 1500, top: 300, right: 1864, bottom: 974, open: true }
  assert.deepEqual(clearOfLog(wide, panel, 'orc', top, open), { inset: 392, bottom: 16 })
})
