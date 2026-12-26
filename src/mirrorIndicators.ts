import * as T from 'three'
import type { Unit } from './match'
import type { ArmyRace } from './armyRaces'

// Only the overhead camera sees these hints. Keep them out of the model,
// shadow map and picking ray (all on the default layer).
export const indicatorLayer = 1
const triangle = new T.CircleGeometry(0.108, 3, -Math.PI / 2).rotateX(-Math.PI / 2)
const border = new T.RingGeometry(0.108, 0.135, 3, 1, -Math.PI / 2).rotateX(-Math.PI / 2)
const outline = new T.MeshBasicMaterial({ color: 0x0a1c31 })
const human = new T.MeshBasicMaterial({ color: 0x50edff })
const orc = new T.MeshBasicMaterial({ color: 0xff813c })
const elf = new T.MeshBasicMaterial({ color: 0x96ed9c })
const undead = new T.MeshBasicMaterial({ color: 0xc79bff })
const moonlit = new T.MeshBasicMaterial({ color: 0x8abaff })

export function addMirrorIndicators(model: T.Group, unit: { side: ArmyRace; role: Unit['role']; race: ArmyRace }) {
  const color = unit.race === 'undead'
    ? unit.side === 'human' ? moonlit : undead
    : { human, orc, elf, undead, beast: orc }[unit.side]
  for (const side of unit.role === 'prism' ? [1, -1] : [1]) {
    const arrow = new T.Mesh(triangle, color)
    arrow.add(new T.Mesh(border, outline))
    arrow.traverse((part) => part.layers.set(indicatorLayer))
    arrow.rotation.y = side > 0 ? 0.75 * Math.PI : -0.25 * Math.PI
    arrow.position.y = 0.19
    arrow.translateZ(0.265)
    model.add(arrow)
  }
}
