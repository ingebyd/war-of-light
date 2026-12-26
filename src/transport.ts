import * as T from 'three'
import { bake, box, cyl, group, ink, mat, pi, sky, steel } from './shapes'
import { hoist } from './motion'
import { freighter, scrapLift } from './carriers'
import { orcHoist } from './orcHoist'
import type { Side } from './match'

const blue = mat(0x1059b1, 0.32, 0.33)
const signs = [-1, 1]
const up = new T.Vector3(0, 1, 0)

function winch(carriage: T.Group) {
  const pad = group(carriage)
  cyl(pad, ink, 0.17, 0.19, 0.049, 0, 0.018, 0, 16)
  cyl(pad, sky, 0.17, 0.17, 0.013, 0, 0.048, 0, 16)
  cyl(pad, blue, 0.135, 0.18, 0.061, 0, 0.084, 0, 16)
  cyl(pad, ink, 0.086, 0.098, 0.03, 0, 0.126, 0, 12)
  for (let j = 0; j < 8; j++) {
    const lug = group(pad)
    lug.rotation.y = (pi * j) / 4
    box(lug, ink, 0.036, 0.073, 0.049, 0, 0.069, 0.151, 0.004)
    cyl(lug, steel, 0.012, 0.012, 0.019, 0, 0.11, 0.146, 6)
  }
  bake(pad)
  pad.name = 'Gripper'
  const wires = signs.flatMap((s) =>
    signs.map((d) => {
      const wire = cyl(carriage, ink, 0.009, 0.009, 1, 0, 0, 0, 8)
      wire.name = 'HoistCable'
      const anchor = new T.Vector3(s * 0.105, 0.15, d * 0.105)
      const end = new T.Vector3()
      const dir = new T.Vector3()
      return () => {
        end.set(s * 0.105, pad.position.y + 0.091, d * 0.105)
        dir.subVectors(anchor, end)
        wire.scale.y = dir.length()
        wire.position.lerpVectors(anchor, end, 0.5)
        wire.quaternion.setFromUnitVectors(up, dir.normalize())
      }
    }),
  )
  return (drop: number, cable: number) => {
    pad.position.y = T.MathUtils.lerp(0.05, drop - 0.019, cable)
    for (const place of wires) place()
  }
}

function shipHoist(root: T.Group) {
  const first = group(root)
  const second = group(root)
  const lower = winch(first)
  const lowerOther = winch(second)
  first.name = 'AftWinch'
  second.name = 'ForeWinch'
  return (model: T.Group, other: T.Group | undefined, heights: number[], cable: number) => {
    // Recess the cable origins inside the belly. The two runs track the
    // changing radius of the swap without inheriting the hull's bank.
    root.visible = cable > 0
    if (!root.visible) return
    const radius = other ? model.position.distanceTo(other.position) / 2 : 0
    first.position.z = radius
    second.position.z = -radius
    second.visible = !!other
    lower(model.position.y + heights[0] - root.position.y, cable)
    if (other) lowerOther(other.position.y + heights[1] - root.position.y, cable)
  }
}

// A carrier belongs to the moving side, including when a prism swaps with an opponent.
export async function transport(scene: T.Scene, pass: T.Texture) {
  const [ship, rig] = await Promise.all([
    freighter(pass).catch((error) => console.warn('Freighter unavailable', error)),
    scrapLift().catch((error) => console.warn('Scrap lift unavailable', error)),
  ])
  function build(model?: T.Group, rigging?: T.Group) {
    const root = group(scene)
    const gear = group(root)
    const mount = rigging ? orcHoist(gear, rigging) : shipHoist(gear)
    if (model) root.add(model)
    root.visible = false
    return { root, gear, mount }
  }
  const carriers = { human: build(ship?.scene), orc: build(rig?.scene, rig?.rigging) }
  function clear() {
    carriers.human.root.visible = carriers.orc.root.visible = false
  }
  function carry(side: Side, model: T.Group, to: T.Vector3, other?: T.Group, site?: T.Vector3) {
    const { root, gear, mount } = carriers[side]
    const heights = (other ? [model, other] : [model]).map(
      (obj) =>
        obj.getObjectByName('LiftSocket')?.getWorldPosition(new T.Vector3()).y ??
        new T.Box3().setFromObject(obj, true).max.y,
    )
    const direction = to.clone().sub(model.position).normalize()
    const center = model.position.clone().lerp(to, 0.5)
    const highLift = other || model.position.distanceTo(to) > 1.1
    const altitude = highLift ? 2.58 : 2.18
    const top = Math.max(...heights)
    const craneHeight = Math.max(altitude + 0.16, top + (highLift ? 1.12 : 0.64) + (other ? 1 : 0.72))
    const yaw = Math.atan2(-direction.x, -direction.z)
    return (t: number) => {
      root.visible = t > 0 && t < 1
      if (!root.visible) return
      const { inbound, outbound, cable, travel } = hoist(t)
      const away = inbound + outbound
      const cargo = other ? center : model.position
      if (side === 'human' && ship) {
        // On a swap the ship follows the half-turn and flies out nose first.
        const offset = (8 + 12 * away) * (other ? -away : outbound - inbound)
        ship.scene.position.set(
          cargo.x + direction.x * offset,
          altitude + 0.1 + away * 6.4 + 0.022 * Math.sin(t * 28),
          cargo.z + direction.z * offset,
        )
        ship.spin(t)
        ship.scene.rotation.set(
          -0.16 * Math.sin((outbound - inbound) * pi) - Math.sin(travel * pi * 2) * 0.054,
          yaw + (other ? pi * travel : 0),
          0.042 * Math.sin(t * 17),
          'YXZ',
        )
        gear.position.copy(ship.scene.position)
        gear.rotation.y = ship.scene.rotation.y
      } else if (side === 'orc' && rig && site) {
        const drop = cable * (craneHeight - top - model.position.y - (other ? 0.81 : 0.57))
        rig.position(t, site, cargo, craneHeight, gear, drop)
      } else {
        root.visible = false
        return
      }
      mount(model, other, heights, cable)
    }
  }
  return { carry, clear }
}
