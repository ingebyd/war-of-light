import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import { BoardCamera } from '../src/boardCamera.ts'

function setup() {
  const camera = new PerspectiveCamera(32, 1.6, 0.1, 130)
  camera.position.set(0, 10, 10)
  const doc = Object.assign(new EventTarget(), { querySelector: () => null, defaultView: new EventTarget() })
  const canvas = Object.assign(new EventTarget(), {
    clientHeight: 700,
    ownerDocument: doc,
    style: {},
    setPointerCapture() {},
    releasePointerCapture() {},
  })
  const view = new BoardCamera(camera, canvas)
  const send = (to, type, data) =>
    to.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), data))
  function drag(button, dx, dy, shiftKey = false) {
    const base = {
      pointerId: 1,
      button,
      isPrimary: true,
      shiftKey,
      clientX: 100,
      clientY: 120,
      pointerType: 'mouse',
    }
    send(canvas, 'pointerdown', base)
    const end = { ...base, clientX: 100 + dx, clientY: 120 + dy }
    send(canvas, 'pointermove', end)
    send(doc, 'pointermove', end)
    send(canvas, 'pointerup', end)
    send(doc, 'pointerup', end)
  }
  return { camera, view, doc, canvas, send, drag }
}

test('drag, orbit, roll and zoom share the new screen centre', () => {
  const { camera, view, canvas, send, drag } = setup()
  drag(0, 2, 1)
  assert.equal(view.target.length(), 0)
  drag(0, 130, 82)
  const pivot = view.target.clone()
  assert.ok(pivot.x < 0 && pivot.z < 0 && pivot.y === 0)
  const radius = view.getDistance()
  drag(1, 87, 34)
  assert.ok(Math.abs(view.getAzimuthalAngle()) > 0.3 && view.getPolarAngle() < 0.75)
  assert.ok(Math.abs(view.getDistance() - radius) < 1e-6)
  send(canvas, 'wheel', { deltaY: -110, deltaMode: 0 })
  assert.ok(view.getDistance() < radius)
  drag(1, 90, 0, true)
  assert.ok(view.roll > 0.2)
  view.advance(0.02)
  camera.updateMatrixWorld()
  assert.ok(view.target.distanceTo(pivot) < 1e-7)
  const ndc = pivot.project(camera)
  assert.ok(Math.hypot(ndc.x, ndc.y) < 1e-7)
  view.dispose()
})

test('movement follows orbit, ignores text fields and stops on blur', () => {
  const { doc, send, view } = setup()
  view.rotateLeft(-Math.PI / 2)
  send(doc, 'keydown', { code: 'KeyW' })
  view.advance(0.1)
  assert.ok(view.target.x < -0.2 && Math.abs(view.target.z) < 1e-7)
  send(doc, 'keydown', { code: 'ArrowRight' })
  view.advance(0.1)
  assert.ok(view.target.z < 0)
  const stop = view.target.clone()
  send(doc.defaultView, 'blur', {})
  doc.activeElement = { closest: () => true }
  send(doc, 'keydown', { code: 'KeyS' })
  view.advance(0.1)
  assert.deepEqual(view.target, stop)
  view.dispose()
})
