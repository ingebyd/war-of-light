import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { groveTransfer } from '../src/groveMotion.ts'

for (const swap of [false, true]) {
  test('Elves wither, travel as seeds and regrow' + (swap ? ' in a swap' : ''), () => {
    const scene = new T.Scene()
    const bark = new T.MeshStandardMaterial()
    const make = (x) => {
      const tree = new T.Group()
      tree.position.x = x
      const trunk = new T.Mesh(new T.BoxGeometry(0.3, 0.8, 0.3), bark)
      trunk.castShadow = true
      tree.add(trunk)
      scene.add(tree)
      return tree
    }
    const first = make(0)
    const second = make(1)
    const move = groveTransfer(scene, new T.Texture(), first, second.position, swap ? second : undefined)
    move.sample(0.25)
    assert.ok(first.scale.y < 1)
    assert.equal(first.position.x, 0)
    assert.notEqual(first.children[0].material, bark)
    move.sample(0.5)
    assert.equal(first.visible, false)
    assert.equal(second.visible, !swap)
    if (swap)
      assert.ok(
        scene.children[2].children[0].position.distanceTo(scene.children[3].children[0].position) > 0.5,
      )
    move.sample(0.75)
    assert.equal(first.visible, true)
    assert.equal(first.position.x, 1)
    move.sample(0)
    assert.equal(first.position.x, 0)
    move.sample(1)
    move.dispose()
    assert.equal(first.position.x, 1)
    assert.equal(second.position.x, swap ? 0 : 1)
    assert.equal(scene.children.length, 2)
    for (const tree of [first, second]) {
      assert.equal(tree.children[0].castShadow, true)
      assert.equal(tree.children[0].material, bark)
      assert.equal(tree.scale.y, 1)
    }
  })
}
