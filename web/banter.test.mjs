import test from 'node:test'
import assert from 'node:assert/strict'
import recordings from './src/landing/replays.json' with { type: 'json' }
import { bilingual, botRemark, demoRemark, spoken } from './src/banter.ts'

const square = /(?<![\p{L}\p{N}])[A-JА-Я](10|[1-9])(?!\p{N})/u

test('remarks never name board squares', () => {
  const recorded = recordings.flatMap(({ remarks }) => Object.values(remarks).flat())
  const demo = ['human', 'orc', 'elf', 'undead', 'beast'].flatMap((race) =>
    ['en', 'ru'].flatMap((locale) => [0, 1, 2, 3, 4, 5].map((i) => demoRemark(i, race, locale))),
  )
  for (const line of [...recorded, ...demo]) assert.doesNotMatch(line, square)
})

test('the bot speaks for its race, not its seat, and mirror matches do not echo', () => {
  const turn = (side) => ({ side, shot: { end: 'exit', points: [] } })
  assert.equal(botRemark(turn('orc'), 0, 'orc'), botRemark(turn('orc'), 0))
  assert.notEqual(botRemark(turn('orc'), 0, 'elf'), botRemark(turn('orc'), 0))
  assert.match(botRemark(turn('human'), 2, 'undead', 'ru'), /Мёртвые/)
  assert.notEqual(botRemark(turn('human'), 0, 'orc'), botRemark(turn('orc'), 1, 'orc'))
})

test('each viewer reads a remark in their language, a single language is shown to everyone', () => {
  const both = bilingual(' Boom! ', 'Бум!')
  assert.equal(spoken(both, 'en'), 'Boom!')
  assert.equal(spoken(both, 'ru'), 'Бум!')
  for (const one of [bilingual('Boom!'), bilingual('Boom!', ' '), bilingual(undefined, 'Boom!')])
    for (const locale of ['en', 'ru']) assert.equal(spoken(one, locale), 'Boom!')
  assert.equal(bilingual(' ', ''), null)
  const turn = { side: 'orc', shot: { end: 'exit', points: [] } }
  assert.match(botRemark(turn, 2, 'orc', 'ru'), /палка/)
})

test('each side of a long battle hears every line for its race, and a mirror match never echoes', () => {
  const miss = (side, i, race) => botRemark({ side, shot: { end: 'exit', points: [] } }, i, race)
  for (const race of ['human', 'orc', 'elf', 'undead', 'beast']) {
    for (const [side, first] of [['human', 0], ['orc', 1]]) {
      const heard = new Set([0, 2, 4, 6, 8, 10].map((n) => miss(side, first + n, race)))
      assert.equal(heard.size, race === 'undead' ? 4 : 3, race + ' ' + side)
    }
    for (let i = 0; i < 12; i++)
      assert.notEqual(miss(i % 2 ? 'orc' : 'human', i, race), miss(i % 2 ? 'human' : 'orc', i + 1, race))
  }
})
test('a remark with both languages glued into one field is split', () => {
  assert.deepEqual(bilingual('Me stomp. Graah! / Моя топать. Гр!'), { en: 'Me stomp. Graah!', ru: 'Моя топать. Гр!' })
  assert.deepEqual(bilingual(undefined, 'Моя топать! | Me stomp!'), { en: 'Me stomp!', ru: 'Моя топать!' })
  assert.deepEqual(bilingual('Boom! / Бум!', 'Бабах!'), { en: 'Boom!', ru: 'Бабах!' })
  // A slash inside one language stays as written.
  assert.equal(bilingual('Left / right, all mine.'), 'Left / right, all mine.')
  assert.deepEqual(bilingual('Boom!', 'Бум / бах!'), { en: 'Boom!', ru: 'Бум / бах!' })
})
test('a glued remark from an older battle shows one language', () => {
  assert.equal(spoken('Boom-stick go far. Grrraah! / Бум-палка лететь. Гы!', 'ru'), 'Бум-палка лететь. Гы!')
  assert.equal(spoken('Boom-stick go far. Grrraah! / Бум-палка лететь. Гы!', 'en'), 'Boom-stick go far. Grrraah!')
})
