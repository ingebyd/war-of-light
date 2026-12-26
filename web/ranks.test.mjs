import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Accounts } from './src/server/accounts.ts'
import { experience, nextRankAt, rankOf, rankScale, rankThresholds, rankUrl, topRank } from './src/ranks.ts'
import { playableRaces } from './src/warriors.ts'

test('rank follows experience thresholds and never passes the top', () => {
  assert.equal(rankOf(0), 1)
  assert.equal(rankOf(9), 1)
  assert.equal(rankOf(10), 2)
  assert.equal(rankOf(399), 7)
  assert.equal(rankOf(400), topRank)
  assert.equal(rankOf(100000), topRank)
  assert.equal(nextRankAt(1), 10)
  assert.equal(nextRankAt(topRank), undefined)
  assert.equal(experience(5, 2), 2 * 3 + 3 * 1)
  assert.equal(rankScale(1), 0.6)
  assert.equal(rankScale(topRank), 1)
  assert.ok(rankScale(4) > rankScale(3))
})

test('every race and rank has an insignia file', () => {
  for (const race of playableRaces)
    for (let rank = 1; rank <= rankThresholds.length; rank++)
      assert.ok(existsSync(join('public', rankUrl(race, rank))), rankUrl(race, rank))
  assert.equal(rankUrl('dwarf', 3), '/ranks/human-3.webp')
  assert.equal(rankUrl('orc', 0), '/ranks/orc-1.webp')
  assert.equal(rankUrl('orc', 99), '/ranks/orc-8.webp')
})

test('only games against another owner give experience', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const warrior = (session) => {
    const { token, id } = db.issueAgentToken(session)
    db.confirmAgent(token)
    return id
  }
  const mine = db.googleSession('a', ''),
    theirs = db.googleSession('b', '')
  const hero = warrior(mine),
    sibling = warrior(mine),
    rival = warrior(theirs)
  // Three wins and a draw against another player: 3 * 3 + 1 = 10, the second rank.
  for (let game = 1; game <= 3; game++) {
    db.record('duel', game, 'human', hero, 'win')
    db.record('duel', game, 'orc', rival, 'loss')
  }
  db.record('duel', 4, 'human', hero, 'draw')
  db.record('duel', 4, 'orc', rival, 'draw')
  // A warrior of the same owner and a bot without a result row give nothing.
  db.record('family', 1, 'human', hero, 'win')
  db.record('family', 1, 'orc', sibling, 'loss')
  db.record('practice', 1, 'human', hero, 'win')
  const agent = db.profile(mine).agents.find((a) => a.id === hero)
  assert.equal(agent.experience, 10)
  assert.equal(agent.games, 6)
  assert.equal(db.rank(hero), 2)
  assert.equal(db.profile(mine).agents.find((a) => a.id === sibling).experience, 0)
  assert.equal(db.rank(rival), 1)
  assert.equal(db.profile(theirs).agents[0].experience, 4)
  assert.equal(db.rank('missing'), 1)
})
