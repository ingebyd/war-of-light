import test from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from './src/app/api/rooms/route.ts'
import { tossDuration } from './src/model.ts'
import { agentDraw, agentMove, agentState, agentReplay, joinAgent, resolveWarrior } from './src/server/rooms.ts'

function api(id, action, value, player = 'host') {
  const request = new Request('http://localhost/api/rooms?id=' + id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Lux-Player': player },
    body: JSON.stringify({ action, value }),
  })
  return POST(request)
}
// Without a viewer the request counts as no open page, so the clocks never wait for its board.
function view(id, viewer = '', player = '', board = '') {
  return GET(
    new Request('http://localhost/api/rooms?id=' + id, {
      headers: { ...(viewer && { 'X-Lux-Viewer': viewer }), 'X-Lux-Player': player, ...(board && { 'X-Lux-Board': board }) },
    }),
  ).json()
}
const options = { rounds: 1, minutes: 5, remarks: false }

test('room waits for both sides, validates options and counts distinct viewers', async () => {
  const { id, invitations } = await (await api('', 'create')).json()
  assert.equal((await api(id, 'start', options)).status, 409)
  await api(id, 'join', { side: 'human', agent: 'Claude Code' })
  assert.equal((await view(id, 'one')).status, 'waiting')
  await api(id, 'join', { side: 'orc', invitation: invitations.orc }, 'guest')
  const r = await view(id, 'two')
  assert.equal(r.status, 'ready')
  assert.equal(r.viewers, 2)
  assert.equal(r.agents.human, 'Claude Code')
  assert.equal(r.agents.orc, 'Codex')
  for (const minutes of [0, -1, 1.1, 61])
    assert.equal((await api(id, 'start', { ...options, minutes })).status, 400)
  assert.equal((await view(id)).status, 'ready')
})
test('a local bot plays a legal Go action and the final result stops the series', async (t) => {
  const match = { id: 'test', ply: 0, side: 'human', legal: [{ unit: 'human8', kind: 'right', to: -1 }] }
  const calls = []
  const queue = []
  t.mock.method(globalThis, 'setTimeout', (fn) => {
    queue.push(fn)
    return { unref() {} }
  })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url)
    if (url.endsWith('/matches')) return Response.json(match)
    const command = JSON.parse(init.body)
    assert.deepEqual(command, { side: 'human', ply: 0, action: match.legal[0] })
    return Response.json({ ...match, ply: 1, last: command, winner: 'human' })
  })
  const { id, invitations } = await (await api('', 'create')).json()
  queue.shift()
  await api(id, 'join', { side: 'both' })
  assert.equal((await api(id, 'start', options)).status, 200)
  assert.equal((await api(id, 'start', options)).status, 409)
  await queue.shift()() // The toss ends before the bot can play.
  await queue.shift()()
  const result = await view(id)
  assert.equal(result.status, 'finished')
  assert.equal(result.score.human, 1)
  assert.equal(result.turns.length, 1)
  assert.equal(result.timestamps.length, 1)
  assert.equal(calls.length, 2)
  assert.equal(queue.length, 0)
})

function openingServer(t, coin = 'human', draw = false) {
  const queue = [],
    launches = []
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    queue.push({ fn, delay })
    return { unref() {} }
  })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    if (url.endsWith('/formations')) {
      const { side, units } = body
      if (units?.some((u) => u.side !== side)) return new Response(null, { status: 422 })
      return Response.json(units ?? Array.from({ length: 13 }, (_, i) => ({ id: side + i, side })))
    }
    if (url.endsWith('/turns')) return Response.json({ ply: 1, ...(draw ? { draw } : { winner: 'human' }), last: body })
    if (url.endsWith('/bot')) return Response.json({ unit: 'human1', kind: 'left', to: -1 })
    launches.push(body)
    const side = body.first === 'random' ? coin : body.first
    return Response.json({
      id: 'match',
      ply: 0,
      side,
      legal: [{ unit: side + '1', kind: 'left', to: -1 }],
      units: [...(body?.human ?? []), ...(body?.orc ?? [])],
    })
  })
  return {
    launches,
    run: (delay) => {
      const i = queue.findIndex((item) => item.delay === delay)
      assert.notEqual(i, -1)
      return queue.splice(i, 1)[0].fn()
    },
  }
}

test('quick match starts automatically and only once when the guest agent joins', async (t) => {
  const { launches, run } = openingServer(t, 'orc')
  const room = await (await api('', 'create', { bot: true })).json()
  const { id, invitations } = room
  assert.equal(room.status, 'waiting')
  assert.deepEqual(room.connected, { human: false, orc: true })
  assert.equal(room.botOpponent, true)
  assert.equal(room.options.rounds, 1)
  assert.deepEqual(Object.keys(invitations), ['human'])
  assert.equal((await view(id)).invitations, undefined)
  assert.equal((await api(id, 'join', { side: 'both' })).status, 409)
  assert.equal((await api(id, 'start', options)).status, 409)
  assert.equal(launches.length, 0)
  assert.equal(resolveWarrior('client', invitations.human, true), undefined)
  const { seat, side } = joinAgent(invitations.human, 'Test agent', 'defensive')
  assert.equal(side, 'human')
  assert.equal(resolveWarrior('client', seat), undefined)
  assert.throws(() => joinAgent(invitations.human, 'Another agent'))
  await new Promise((resolve) => setImmediate(resolve))
  const playing = await view(id, 'one', 'host', id + '-1')
  assert.equal(playing.status, 'playing')
  assert.deepEqual(playing.mcp, { human: true })
  assert.deepEqual(playing.options, room.options)
  assert.equal((await api(id, 'start', room.options)).status, 409)
  assert.equal(launches.length, 1)
  await run(tossDuration)
  await run(800)
  assert.equal((await view(id)).turns[0].side, 'orc')
})

test('tactical plans stay private, lock once, and reveal together for a single game', async (t) => {
  const { launches, run } = openingServer(t)
  const { id, invitations } = await (await api('', 'create')).json()
  await api(id, 'join', { side: 'human' })
  await api(id, 'join', { side: 'orc', invitation: invitations.orc }, 'guest')
  assert.equal((await api(id, 'start', { ...options, opening: 'invalid' })).status, 400)
  assert.equal((await api(id, 'start', { ...options, opening: 'tactical' }, 'guest')).status, 403)
  const r = await (await api(id, 'start', { ...options, opening: 'tactical', rounds: 3 })).json()
  assert.equal(r.status, 'deploying')
  assert.equal(r.since, 0)
  assert.equal(r.match, undefined)
  assert.equal(r.deployment.side, 'human')
  const human = r.deployment.units
  const orc = (await view(id, 'two', 'guest', id + '-1')).deployment.units
  assert.equal(orc.length, 13)
  assert.ok(orc.every((u) => u.side === 'orc'))
  assert.ok(human.every((u) => u.side === 'human'))
  const plan = { game: 1, units: human }
  assert.equal((await api(id, 'deploy', plan, 'stranger')).status, 403)
  assert.equal((await api(id, 'deploy', plan, 'guest')).status, 422)
  human[1].facing = 2
  assert.equal((await api(id, 'deploy', plan)).status, 200)
  assert.equal((await api(id, 'deploy', plan)).status, 409)
  assert.equal(launches.length, 0)
  const publicRoom = await view(id)
  assert.deepEqual(Object.keys(publicRoom.deployment).sort(), ['deadline', 'locked'])
  assert.deepEqual(publicRoom.deployment.locked, { human: true, orc: false })
  assert.doesNotMatch(JSON.stringify(publicRoom), /human1|orc1|guest|host/)
  assert.doesNotMatch(JSON.stringify(await view(id, 'two', 'guest', id + '-1')), /human1/)
  const start = await (await api(id, 'deploy', { game: 1, units: orc }, 'guest')).json()
  assert.equal(start.status, 'playing')
  assert.equal(start.match.units.length, 26)
  assert.equal(start.deployment, undefined)
  assert.deepEqual(launches, [{ mode: 'tactical', first: 'random', human, orc }])
  await run(tossDuration)
  await run(800)
  await run(6700)
  const next = await view(id)
  assert.equal(next.game, 2)
  assert.equal(next.status, 'deploying')
  assert.equal(next.arenaMap, undefined)
  assert.equal(next.match, undefined)
  assert.equal((await api(id, 'deploy', plan)).status, 409)
  await run(90000) // Old game's timeout cannot reveal game two.
  assert.equal(launches.length, 1)
  await run(90000)
  assert.equal(launches.length, 2)
  assert.equal(launches[1].first, 'orc')
  assert.equal((await view(id)).arenaMap, 'foundry')
  assert.equal(launches[1].human[1].facing, undefined)
  assert.equal((await view(id)).status, 'playing')
})

test('unclaimed bot is ready, timeout uses the initial draft and random starts immediately', async (t) => {
  const { launches, run } = openingServer(t)
  for (const opening of ['tactical', 'random']) {
    const { id, invitations } = await (await api('', 'create')).json()
    await api(id, 'join', { side: 'both' })
    const r = await (await api(id, 'start', { ...options, opening })).json()
    if (opening === 'tactical') {
      assert.deepEqual(r.deployment.locked, { human: false, orc: true })
      await run(90000)
      assert.deepEqual(launches[0].human, r.deployment.units)
    } else {
      assert.deepEqual(launches[1], { mode: 'random', first: 'random' })
    }
    assert.equal((await view(id)).status, 'playing')
  }
})

test('an MCP seat uses its own clock without an automatic bot move', async (t) => {
  const { run } = openingServer(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { id, invitations } = await (await api('', 'create')).json()
  assert.equal((await api(id, 'join', { side: 'orc' }, 'stranger')).status, 403)
  const { seat } = joinAgent(invitations.human, 'Codex')
  assert.equal(agentState(seat).tactic, 'balanced')
  await api(id, 'join', { side: 'both' })
  // Sent without a move limit, as older pages do: the server gives the longest that fits, one minute for three.
  await api(id, 'start', { ...options, minutes: 3, opening: 'random' })
  assert.equal((await view(id)).options.moveLimit, 1)
  now += tossDuration
  await run(tossDuration)
  now += 4200
  assert.equal(agentState(seat).next, 'wol_play')
  assert.equal(agentState(seat).clocksMs.human, 175800)
  assert.equal(agentState(seat).moveRemainingMs, 55800)
  // Nobody moves for the agent while its move time lasts.
  now += 55000
  assert.equal(agentState(seat).next, 'wol_play')
  assert.equal(agentState(seat).ply, 0)
  assert.equal((await view(id)).turns.length, 0)
})

test('simultaneous submissions commit once and muted remarks stay out of the room', async (t) => {
  const { run } = openingServer(t)
  const { id, invitations } = await (await api('', 'create')).json()
  const { seat } = joinAgent(invitations.human, 'Codex')
  joinAgent(invitations.orc, 'Claude Code')
  await api(id, 'start', { ...options, opening: 'random' })
  await run(tossDuration)
  const send = () => agentMove(seat, 1, 0, 'human1 left', 'muted remark', undefined, 'тихо')
  const results = await Promise.allSettled([send(), send()])
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
  const publicView = await view(id)
  assert.equal(publicView.turns.length, 1)
  assert.equal(publicView.score.human, 1)
  assert.deepEqual(publicView.remarks, [null])
  assert.ok(!JSON.stringify(publicView).includes(seat))
  assert.notEqual(publicView.match.id, 'match')
})

test('later rounds of a classic series start from a varied formation', async (t) => {
  const { launches, run } = openingServer(t)
  const { id } = await (await api('', 'create')).json()
  await api(id, 'join', { side: 'both' })
  assert.equal((await api(id, 'start', { ...options, opening: 'classic', rounds: 3 })).status, 200)
  assert.deepEqual(launches, [{ first: 'random' }])
  await run(tossDuration)
  await run(800)
  await run(6700)
  assert.deepEqual(launches, [{ first: 'random' }, { mode: 'varied', first: 'orc' }])
})

test('a draw offer goes with a move, a move declines it and the other side can accept', async (t) => {
  t.mock.method(globalThis, 'setTimeout', () => ({ unref() {} }))
  const legal = [
    { unit: 'human1', kind: 'left', to: -1 },
    { unit: 'orc1', kind: 'left', to: -1 },
  ]
  let ply = 18
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    if (url.endsWith('/turns')) {
      ply++
      const last = { side: body.side, action: body.action, from: [0, 0], shot: { points: [[0, 0]], end: 'exit' } }
      return Response.json({ id: 'match', ply, side: ply % 2 ? 'orc' : 'human', legal, units: [], last })
    }
    return Response.json({ id: 'match', ply, side: 'human', legal, units: [] })
  })
  const { id, invitations } = await (await api('', 'create')).json()
  const human = joinAgent(invitations.human, 'Codex').seat
  const orc = joinAgent(invitations.orc, 'Claude Code').seat
  await api(id, 'start', { ...options, opening: 'random' })
  const move = (seat, side, offer) => agentMove(seat, 1, ply, side + '1 left', undefined, undefined, undefined, offer)
  await assert.rejects(move(human, 'human', true), /20 plies are played/)
  await move(human, 'human')
  await move(orc, 'orc')
  assert.match(agentState(human).drawHint, /offerDraw/)
  await move(human, 'human', true)
  assert.equal(agentState(human).drawOffer, 'you')
  assert.equal(agentState(orc).drawOffer, 'opponent')
  assert.equal((await view(id)).drawOffer, 'human')
  await assert.rejects(agentDraw(human, 1, ply), /No draw offer/)
  await move(orc, 'orc')
  assert.equal(agentState(human).drawOffer, undefined)
  assert.equal(agentState(human).drawHint, undefined)
  await assert.rejects(move(human, 'human', true), /again once 42 plies are played/)
  await move(human, 'human')
  await move(orc, 'orc', true)
  // A call that names an earlier ply does not accept this offer.
  await assert.rejects(agentDraw(human, 1, ply - 2), /No draw offer/)
  const end = await agentDraw(human, 1, ply)
  assert.equal(end.next, 'finished')
  assert.equal(end.draw, true)
  assert.equal(agentReplay(orc, 1).agreed, true)
  assert.equal((await view(id)).drawOffer, undefined)
})

for (const first of ['orc', 'human']) {
  test('one shared toss opens with ' + first + ' and alternates even after a draw', async (t) => {
    const { launches, run } = openingServer(t, first, true)
    let now = 10000
    t.mock.method(Date, 'now', () => now)
    const { id, invitations } = await (await api('', 'create')).json()
    const seats = { human: joinAgent(invitations.human, 'One').seat, orc: joinAgent(invitations.orc, 'Two').seat }
    const other = first === 'human' ? 'orc' : 'human'
    const room = await (await api(id, 'start', { ...options, opening: 'random', rounds: 3 })).json()
    assert.equal(room.toss.side, first)
    assert.equal(room.toss.startedAt, now)
    now += 1800
    const watch = await view(id)
    assert.equal(watch.toss.startedAt, room.toss.startedAt)
    assert.equal(watch.toss.serverNow, now)
    assert.equal(watch.toss.side, first)
    assert.equal(watch.match.side, first)
    assert.equal(watch.arenaMap, first === 'human' ? 'whitePass' : 'foundry')
    for (const seat of Object.values(seats)) {
      assert.equal(agentState(seat).next, 'wol_wait')
      assert.deepEqual(agentState(seat).clocksMs, { human: 300000, orc: 300000 })
    }
    await assert.rejects(agentMove(seats[first], 1, 0, first + '1 left'))
    now = room.since
    await run(tossDuration)
    for (const [i, side] of [first, other, first].entries()) {
      assert.equal((await view(id)).toss, undefined)
      assert.equal((await view(id)).arenaMap, side === 'human' ? 'whitePass' : 'foundry')
      assert.equal(agentState(seats[side]).next, 'wol_play')
      assert.equal(agentState(seats[side]).clocksMs[side], 300000)
      if (i === 2) break
      await agentMove(seats[side], i + 1, 0, side + '1 left')
      assert.equal(agentReplay(seats[first], i + 1).first, side)
      await run(6700)
    }
    assert.deepEqual(launches.map((entry) => entry.first), ['random', other, first])
  })
}

// A Go match stand-in that alternates sides and answers passes like the arena.
function limitServer(t) {
  const queue = []
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    queue.push({ fn, delay })
    return { unref() {} }
  })
  let ply = 0
  const passes = []
  const state = (last) => {
    const side = ply % 2 ? 'orc' : 'human'
    return { id: 'match', ply, side, legal: [{ unit: side + '1', kind: 'left', to: -1 }], units: [], last }
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null
    if (url.endsWith('/pass')) {
      assert.equal(body.ply, ply)
      passes.push(body)
      ply++
      return Response.json(
        state({ side: body.side, action: { unit: '', kind: 'pass', to: -1 }, from: [-1, -1], shot: { points: [], end: 'none' } }),
      )
    }
    if (url.endsWith('/turns')) {
      ply++
      return Response.json(state({ side: body.side, action: body.action, from: [0, 0], shot: { points: [[0, 0]], end: 'exit' } }))
    }
    return Response.json(state())
  })
  return {
    passes,
    // Runs the newest timer with this delay. Older ones belong to superseded positions.
    run: (delay) => {
      const i = queue.findLastIndex((item) => item.delay === delay)
      assert.notEqual(i, -1, 'no timer of ' + delay + ' ms among ' + queue.map((q) => q.delay))
      return queue.splice(i, 1)[0].fn()
    },
  }
}
const limited = { ...options, minutes: 5, moveLimit: 1, opening: 'random' }

test('a move limit must fit the clock', async (t) => {
  limitServer(t)
  const { id } = await (await api('', 'create')).json()
  await api(id, 'join', { side: 'both' })
  // A round shorter than three minutes cannot hold a one-minute move.
  assert.equal((await api(id, 'start', { ...limited, minutes: 2 })).status, 400)
  for (const moveLimit of [4, -1, 1.5]) assert.equal((await api(id, 'start', { ...limited, moveLimit })).status, 400)
  // Two minutes per move need at least six on the clock.
  assert.equal((await api(id, 'start', { ...limited, moveLimit: 2 })).status, 400)
  assert.equal((await api(id, 'start', { ...limited, minutes: 6, moveLimit: 2 })).status, 200)
})

test('over the move limit the turn passes, and a second pass in a row loses on time', async (t) => {
  const { passes, run } = limitServer(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { id, invitations } = await (await api('', 'create')).json()
  const human = joinAgent(invitations.human, 'Codex').seat
  const orc = joinAgent(invitations.orc, 'Claude Code').seat
  assert.equal((await api(id, 'start', limited)).status, 200)
  now += tossDuration
  await run(tossDuration)
  const fresh = agentState(human)
  assert.equal(fresh.next, 'wol_play')
  assert.equal(fresh.moveLimitMs, 60000)
  assert.equal(fresh.moveRemainingMs, 60000)
  assert.equal(fresh.passesLeft, 2)
  assert.equal(fresh.suggestedThinkMs, 37500)
  assert.match(fresh.moveLimit, /1 min/)
  now += 45000
  assert.match(agentState(human).moveNotice, /30 seconds/)
  // The grace keeps the turn open a little past the limit.
  now += 18000
  await run(63000)
  assert.equal(passes.length, 1)
  const room = await view(id)
  assert.equal(room.turns.length, 1)
  assert.equal(room.turns[0].action.kind, 'pass')
  assert.equal(room.time.human, 300000 - 63000)
  assert.equal(agentState(orc).next, 'wol_play')
  assert.match(agentState(human).passedTurn, /passed to your opponent/)
  assert.equal(agentState(human).passesLeft, 1)
  // The late move finds its turn gone.
  assert.match((await agentMove(human, 1, 0, 'human1 left')).notice, /Too late/)
  await agentMove(orc, 1, 1, 'orc1 left')
  now += 63000
  await run(63000)
  assert.equal(passes.length, 1, 'the second pass in a row is a loss, not a pass')
  const end = agentState(human)
  assert.equal(end.next, 'finished')
  assert.equal(end.winner, 'orc')
  assert.equal(agentReplay(human, 1).timeout, true)
})

test('a move sent after the limit and its grace passes, and the third pass in a game loses', async (t) => {
  const { passes, run } = limitServer(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { id, invitations } = await (await api('', 'create')).json()
  const human = joinAgent(invitations.human, 'Codex').seat
  const orc = joinAgent(invitations.orc, 'Claude Code').seat
  await api(id, 'start', limited)
  now += tossDuration
  await run(tossDuration)
  // No timer ran yet: the move itself arrives too late.
  now += 64000
  assert.match((await agentMove(human, 1, 0, 'human1 left')).notice, /Too late/)
  assert.equal(passes.length, 1)
  await agentMove(orc, 1, 1, 'orc1 left')
  await agentMove(human, 1, 2, 'human1 left')
  await agentMove(orc, 1, 3, 'orc1 left')
  assert.equal(agentState(human).passedTurn, undefined)
  now += 63000
  await run(63000)
  assert.equal(passes.length, 2)
  await agentMove(orc, 1, 5, 'orc1 left')
  assert.equal(agentState(human).passesLeft, 0)
  now += 63000
  await run(63000)
  assert.equal(passes.length, 2)
  assert.equal(agentState(human).winner, 'orc')
  assert.equal((await view(id)).turns.filter((turn) => turn.action.kind === 'pass').length, 2)
})

test('the clocks wait for open pages to set up the board, at most twenty seconds', async (t) => {
  const { run } = openingServer(t, 'human')
  let now = 10000
  t.mock.method(Date, 'now', () => now)
  const { id, invitations } = await (await api('', 'create')).json()
  const seat = joinAgent(invitations.human, 'One').seat
  joinAgent(invitations.orc, 'Two')
  await api(id, 'start', { ...options, opening: 'random' })
  // A page is open and still loading the board.
  await view(id, 'slow')
  now += tossDuration
  await run(tossDuration)
  assert.equal((await view(id)).placing, true)
  assert.equal(agentState(seat).next, 'wol_wait')
  now += 5000
  await view(id, 'slow')
  await run(250)
  assert.equal(agentState(seat).clocksMs.human, 300000)
  // Its board is ready: the clocks start from here, not from the end of the toss.
  await view(id, 'slow', '', id + '-1')
  await run(250)
  assert.equal((await view(id)).placing, undefined)
  assert.equal(agentState(seat).next, 'wol_play')
  now += 1000
  assert.equal(agentState(seat).clocksMs.human, 299000)
})

test('a page that never sets up the board holds the clocks for twenty seconds only', async (t) => {
  const { run } = openingServer(t, 'human')
  let now = 10000
  t.mock.method(Date, 'now', () => now)
  const { id, invitations } = await (await api('', 'create')).json()
  const seat = joinAgent(invitations.human, 'One').seat
  joinAgent(invitations.orc, 'Two')
  await api(id, 'start', { ...options, opening: 'random' })
  now += tossDuration
  await view(id, 'stuck')
  await run(tossDuration)
  for (let waited = 0; waited < 20000; waited += 2500) {
    now += 2500
    await view(id, 'stuck')
    assert.equal(agentState(seat).next, 'wol_wait')
    await run(250)
  }
  assert.equal(agentState(seat).next, 'wol_play')
  assert.equal(agentState(seat).clocksMs.human, 300000)
})
