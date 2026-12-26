import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'

// The claws now share a continuous skin. Measure their deformed vertices.
export function clawBounds(arm, digit) {
  arm.updateMatrixWorld(true)
  const skin = arm.getObjectByName('Palm')
  const bone = arm.getObjectByName('Digit' + digit + 'Hook')
  const id = skin.skeleton.bones.indexOf(bone)
  assert.ok(id >= 0)
  const { skinIndex, skinWeight } = skin.geometry.attributes
  const box = new Box3()
  const v = new Vector3()
  for (let i = 0; i < skinIndex.count; i++) {
    for (let j = 0; j < 4; j++) {
      if (skinIndex.getComponent(i, j) === id && skinWeight.getComponent(i, j) >= 0.5) {
        box.expandByPoint(skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld))
        break
      }
    }
  }
  assert.ok(!box.isEmpty())
  return box
}
