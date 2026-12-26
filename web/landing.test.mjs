import assert from 'node:assert/strict'
import { test } from 'node:test'
import { play } from './src/landing/rules.ts'
import { champions, lessons, parse, trace } from './src/landing/champions.ts'
import recordings from './src/landing/replays.json' with { type: 'json' }

test('the landing rules resolve every recorded match exactly like the Go engine', () => {
  for (const { initial, turns, winner, remarks } of recordings) {
    let state = { units: initial, side: 'human' }
    for (const turn of turns) {
      const next = play(state, turn.action)
      assert.deepEqual(next.turn, turn)
      state = next.state
    }
    assert.equal(state.winner, winner)
    for (const lines of Object.values(remarks)) assert.equal(lines.length, turns.length)
  }
})

test('every champion has four lessons on valid boards', () => {
  for (const { race } of champions) {
    assert.equal(lessons[race].length, 4)
    for (const text of lessons[race]) {
      const pieces = parse(text)
      const cells = new Set(pieces.map(({ x, y }) => x + ',' + y))
      assert.equal(cells.size, pieces.length, text)
      const sources = pieces.filter((piece) => piece.fires)
      assert.ok(sources.length, text)
      for (const source of sources) assert.match(trace(pieces, source).path, /^M[\d. ]+(L[\d. ]+)+$/, text)
    }
  }
})
