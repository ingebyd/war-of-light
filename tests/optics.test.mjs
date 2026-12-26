import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeText, trace, destinations, staging, label, emitter, lynx, boar } from '../src/optics.ts'

test('fixture positions', () => assert.deepEqual([emitter, lynx, boar].map(label), ['A1', 'A4', 'F4']))
test('unturned beam exits at F10', () =>
  assert.deepEqual(trace(false, null).points, [
    [0, 0],
    [0, 3],
    [5, 3],
    [5, 9.5],
  ]))
test('quarter turn sends only the last segment to F1', () =>
  assert.deepEqual(trace(true, null).points, [
    [0, 0],
    [0, 3],
    [5, 3],
    [5, -0.5],
  ]))
test('readout displays last occupied row in each direction', () => {
  assert.equal(routeText(trace(false, null)), 'A1 → A4 → F4 → F10')
  assert.equal(routeText(trace(true, null)), 'A1 → A4 → F4 → F1')
})

test('move from G8 to F8 crosses only the northern path', () => {
  assert.equal(destinations(staging).length, 8)
  assert.ok(destinations(staging).map(label).includes('F8'))
  assert.equal(trace(false, staging).hit, null)
  assert.deepEqual(trace(false, [5, 7]).hit, [5, 7])
  assert.equal(routeText(trace(false, [5, 7])), 'A1 → A4 → F4 → F8 · Попадание')
  assert.equal(trace(true, [5, 7]).hit, null)
})
test('movement excludes occupied tiles and board edges', () => {
  assert.deepEqual(destinations([0, 9]).map(label), ['A9', 'B9', 'B10'])
  assert.equal(destinations([1, 1]).length, 7)
  assert.equal(destinations([1, 3]).length, 7)
  assert.equal(destinations([4, 3]).length, 7)
})
test('an early hit stops before the next mirror', () => {
  assert.deepEqual(trace(false, [0, 2]).points, [emitter, [0, 2]])
  assert.deepEqual(trace(true, [3, 3]).points, [emitter, lynx, [3, 3]])
  assert.deepEqual(trace(true, [5, 0]).hit, [5, 0])
  assert.equal(trace(true, null).hit, null)
})
