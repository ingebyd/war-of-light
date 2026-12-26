import {test} from 'node:test'
import assert from 'node:assert/strict'
import {QueryClient} from '@tanstack/react-query'
import {matchQuery, turnsQuery} from './src/queries.ts'

test('read-only match snapshots and event order', async (t) => {
  const client = new QueryClient()
  t.after(() => client.clear())
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    assert.ok(options.signal instanceof AbortSignal)
    assert.equal(options.method ?? 'GET', 'GET')
    if (url.endsWith('/turns')) return Response.json([{from:[7,2]}, {from:[6,3]}])
    return Response.json({id:'abc', ply:1})
  })
  const {id, ply} = await client.fetchQuery(matchQuery('abc'))
  assert.deepEqual(await client.fetchQuery(turnsQuery(id, ply)), [{from:[7,2]}])
  assert.deepEqual(await client.fetchQuery(turnsQuery(id, ply + 1)), [{from:[7,2]}, {from:[6,3]}])
  assert.deepEqual(calls, ['/api/matches/abc','/api/matches/abc/turns','/api/matches/abc/turns'])
})

test('an empty history renders as an empty list', async (t) => {
  const client = new QueryClient()
  t.after(() => client.clear())
  t.mock.method(globalThis, 'fetch', async () => Response.json(null))
  assert.deepEqual(await client.fetchQuery(turnsQuery('abc', 0)), [])
})
