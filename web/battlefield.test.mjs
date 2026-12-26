import assert from 'node:assert/strict'
import test from 'node:test'
import { selectArena } from './src/server/battlefield.ts'
import { battleMusic } from './src/battleMusic.ts'

test('the undead open on the Veil with their own soundtrack from either seat', () => {
  for (const side of ['human', 'orc']) {
    const room = { heroes: { [side]: { race: 'undead' } } }
    assert.equal(selectArena(room, side), 'veil')
    assert.equal(battleMusic[room.arenaMap], '/music/veil.mp3')
  }
})

test('the field follows the opening warrior each round, even with swapped races', () => {
  const room = { heroes: { human: { race: 'orc' }, orc: { race: 'elf' } } }
  assert.equal(selectArena(room, 'orc'), 'grove')
  assert.equal(selectArena(room, 'human'), 'foundry')
  assert.equal(selectArena(room, 'orc'), 'grove')
})

test('without chosen warriors each seat uses its default home field', () => {
  const room = {}
  assert.equal(selectArena(room, 'human'), 'whitePass')
  assert.equal(selectArena(room, 'orc'), 'foundry')
})

test('both warriors of one race share their home field', () => {
  const room = { heroes: { human: { race: 'orc' }, orc: { race: 'orc' } } }
  assert.equal(selectArena(room, 'human'), 'foundry')
  assert.equal(selectArena(room, 'orc'), 'foundry')
})

test('either pack can open a round in Pack Hollow', () => {
  for (const side of ['human', 'orc']) {
    const room = { heroes: { [side]: { race: 'beast' } } }
    assert.equal(selectArena(room, side), 'hollow')
    assert.equal(battleMusic[room.arenaMap], '/music/beastfolk.mp3')
  }
})
