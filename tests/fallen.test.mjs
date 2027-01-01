import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLosses } from '../src/fallen.ts'
import opening from '../web/src/opening.ts'

test('the casualty panels group the missing pieces of each side', () => {
  const army = opening.units
  assert.deepEqual(countLosses(army, army), { human: [], orc: [] })
  const gone = ['human2', 'human4', 'human5', 'orc1', 'orc3', 'orc4']
  assert.deepEqual(countLosses(army, army.filter((u) => !gone.includes(u.id))), {
    human: [{ role: 'mirror', count: 2 }, { role: 'shield', count: 1 }],
    orc: [{ role: 'core', count: 1 }, { role: 'mirror', count: 1 }, { role: 'shield', count: 1 }],
  })
})
