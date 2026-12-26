import test from 'node:test'
import assert from 'node:assert/strict'
import { abilityBrief, abilityRule, abilityStatus, abilitiesEnabled, moveName } from './src/server/abilities.ts'

test('agents read every race ability as one short legal entry', () => {
  assert.equal(moveName({ unit: '', kind: 'cairn', to: 44 }), 'cairn E5')
  assert.equal(moveName({ unit: 'orc4', kind: 'crane', to: 22 }), 'orc4 crane C3')
  assert.equal(moveName({ unit: 'orc6', kind: 'roots', to: -1 }), 'orc6 roots')
  assert.equal(moveName({ unit: 'orc6', kind: 'howl', to: -1, spin: 'left' }), 'orc6 howl left')
  assert.equal(
    moveName({ unit: 'human4', kind: 'recalibrate', to: -1, spin: 'left', other: 'human7', otherSpin: 'right' }),
    'recalibrate human4 left human7 right',
  )
  assert.equal(moveName({ unit: 'human2', kind: 'step', to: 15 }), 'human2 step F2')
  assert.equal(moveName({ unit: 'human2', kind: 'left', to: -1 }), 'human2 left')
  // The longest entry still fits the wol_play move limit.
  assert.ok(moveName({ unit: 'human12', kind: 'recalibrate', to: -1, spin: 'right', other: 'human11', otherSpin: 'right' }).length <= 48)
})

test('each side learns its own ability and the enemy one, with both charges', () => {
  const abilities = [
    { side: 'human', race: 'undead', ability: 'cairn', charge: 20, need: 20, ready: true },
    { side: 'orc', race: 'beast', ability: 'howl', charge: 7, need: 20, ready: false },
  ]
  const brief = abilityBrief(abilities, 'orc').abilityRules
  assert.equal(brief.yours, abilityRule.howl)
  assert.equal(brief.opponent, abilityRule.cairn)
  assert.match(brief.basics, /20 own turns/)
  assert.deepEqual(abilityBrief(undefined, 'human'), {})
  const effects = { cairns: [{ side: 'human', at: [4, 4] }] }
  assert.deepEqual(abilityStatus(abilities, effects).effects, effects)
  assert.equal(abilityStatus(abilities, undefined).abilities[1].charge, 7)
  for (const rule of Object.values(abilityRule)) assert.match(rule, /Legal entry: "/)
})

test('abilities stay off without the flag', () => {
  const before = process.env.WOL_ABILITIES
  delete process.env.WOL_ABILITIES
  assert.equal(abilitiesEnabled(), false)
  process.env.WOL_ABILITIES = '1'
  assert.equal(abilitiesEnabled(), true)
  if (before === undefined) delete process.env.WOL_ABILITIES
  else process.env.WOL_ABILITIES = before
})

test('the bot fallback and the owner keep to plain moves', async () => {
  const { plain } = await import('./src/server/abilities.ts')
  assert.equal(plain({ unit: 'human2', kind: 'step', to: 15 }), true)
  assert.equal(plain({ unit: 'orc6', kind: 'howl', to: -1, spin: 'left' }), false)
  assert.equal(plain({ unit: '', kind: 'cairn', to: 44 }), false)
})
