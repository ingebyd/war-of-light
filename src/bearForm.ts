import * as T from 'three'
import { splitModel, variation } from './fracture'
import { group, radial } from './shapes'

const smooth = T.MathUtils.smootherstep
const pi = Math.PI

// The same ten sections leave the shield and land around the forepaws.
// Pull the leading planks clear of the muzzle before the animal takes off.
function timbers(model: T.Group, root: T.Group) {
  const plates = splitModel(model, false)
  const pose = Array.from(plates, ([name, part]) => {
    const start = new T.Box3().setFromObject(part, true).getCenter(new T.Vector3())
    const side = Math.sign(start.x)
    const brace = name.startsWith('Brace')
    const rank = Math.floor(Math.abs(start.x) / 0.116)
    const delay = brace ? .041 : .014 * rank
    const depth = brace ? .34 : rank === 0 ? .23 : rank === 1 ? -.32 : -.205
    for (const child of part.children) {
      child.position.sub(start)
      child.castShadow = child.receiveShadow = true
    }
    part.name = name
    root.add(part)
    return (t: number, direction: number) => {
      const split = smooth(t, .11 + delay, .32) - smooth(t, landing + delay, .91 + delay)
      const burst = smooth(t, .304 + delay, .478 + delay)
      const close = smooth(t, .552 + delay, .826 + delay)
      const fan = burst - close
      const opening = smooth(t, .107, .276) - burst
      const leading = side === direction
      const lag = crossing(t - delay - .058) - crossing(t)
      const trail = leading ? .34 : .07
      const lift = brace ? .13 : .22 - .059 * rank
      const arc = smooth(t, .31 + delay, .41 + delay) - smooth(t, .41 + delay, .58 + delay)
      part.position.copy(start)
      part.position.x += side * .091 * split + direction * (lag - trail * fan)
      if (leading) {
        part.position.x -= direction * (.15 + Math.abs(start.x)) * opening
        part.position.z += (.26 + .42 * Math.abs(start.x)) * opening
      }
      part.position.y += .087 * arc - (start.y - .107 - lift) * fan
      part.position.z += depth * (fan + .35 * arc)
      part.rotation.set(.26 * side * fan, (.61 - .39 * rank) * fan, -side * (.19 * split + 1.24 * fan))
      if (leading) part.rotation.y -= direction * 1.12 * opening
      part.scale.setScalar(1 - .52 * fan)
    }
  })
  return (t: number, direction: number) => {
    for (const update of pose) update(t, direction)
  }
}

// Bark chips follow short ballistic arcs at the two ends of the move.
export function splinters(parent: T.Group, inFlight: boolean) {
  const random = variation('grizzly')
  const count = 44
  const flakes = new T.InstancedMesh(
    new T.OctahedronGeometry(1), new T.MeshStandardMaterial({ roughness: 1 }), count,
  )
  const scratch = new T.Object3D()
  const spray = Array.from({ length: count }, (_, i) => {
    const a = random() * 2 * pi
    flakes.setColorAt(i, new T.Color([0xa65e25, 0x6b3920, 0xd2a36a, 0x543623][i % 4]))
    return { x: Math.cos(a), z: Math.sin(a), lift: .5 + random(), delay: random() * .18,
      radius: .16 + random() * .16, size: .006 + random() * .018 }
  })
  flakes.frustumCulled = false
  parent.add(flakes)
  return (p: number) => {
    flakes.visible = p > .06 && p < .96
    if (!flakes.visible) return
    spray.forEach(({ x, z, lift, delay, radius, size }, i) => {
      const t = Math.max(0, (p - .06 - delay) * .65)
      const r = radius + t * .52
      const y = (inFlight ? .36 : 0) + t * (lift - 4.6 * t)
      scratch.position.set(x * r, Math.max(.008, y), z * r)
      scratch.scale.setScalar(t > 0 ? size * (1 - smooth(t, .21, .44)) : 0)
      scratch.scale.y *= .16
      scratch.scale.z *= .46
      scratch.rotation.set(y > 0 ? t * 13 : 0, i + t * 4, y > 0 ? t * 11 : 0)
      scratch.updateMatrix()
      flakes.setMatrixAt(i, scratch.matrix)
    })
    flakes.instanceMatrix.needsUpdate = true
  }
}

// Constant horizontal velocity during flight. Short ramps at takeoff and
// touchdown keep the centre of mass moving as the planted limbs extend.
const takeoff = .364
const landing = 1 - takeoff
export function crossing(t: number) {
  const ramp = .052
  const speed = 1 / (landing - takeoff + ramp)
  const u = Math.max(0, Math.min(t, 1 - t) - takeoff + ramp)
  const distance = speed * (u < ramp ? .5 * u * u / ramp : u - .5 * ramp)
  return t < .5 ? distance : 1 - distance
}

export function jumpHeight(t: number) {
  const flight = T.MathUtils.clamp((t - takeoff) / (landing - takeoff), 0, 1)
  return 4 * .355 * flight * (1 - flight)
}

type Bear = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

// Bind once in model space (+Z towards the muzzle). Weight by rest position
// so that duplicated UV vertices stay welded even at maximum extension.
function bindBear(bear: Bear) {
  const positions = bear.geometry.getAttribute('position') as T.BufferAttribute
  const rest = positions.array.slice()
  positions.setUsage(T.DynamicDrawUsage)
  const weights = new Float32Array(rest.length)
  for (let i = 0; i < rest.length; i += 3) {
    const y = rest[i+1], z = rest[i+2]
    const mask = smooth(z, .193, .332) * smooth(y, .135, .253)
    const limb = (1 - smooth(y, .085, .34)) * (1 - mask)
    weights[i] = limb
    weights[i+1] = mask
    weights[i+2] = limb * smooth(y, .072, .169)
  }

  return (t: number) => {
    const gather = smooth(t, .225, .317) - smooth(t, .317, .376)
    const absorb = smooth(t, .615, .679) - smooth(t, .679, .758)
    const press = .087 * gather + .102 * absorb
    const reach = smooth(t, .31, .432) - smooth(t, .535, .693)
    const push = smooth(t, .313, .404) - smooth(t, .465, .65)
    const tuck = smooth(t, .396, .516) - smooth(t, .53, .689)
    const lead = smooth(t, .306, .412) - smooth(t, .44, .567)
    const down = smooth(t, .49, .616) - smooth(t, .638, .726)
    const pitch = .26 * lead - .245 * down
    const nod = .08 * (gather + absorb) - .12 * lead + .09 * down
    const cx = Math.cos(nod), sx = Math.sin(nod)
    const extend = .044 * push - .041 * gather + .035 * absorb
    const frontLift = .11 * lead + .054 * tuck
    const rearLift = .125 * tuck + .032 * down
    for (let i = 0; i < rest.length; i += 3) {
      const x = rest[i], y = rest[i+1], z = rest[i+2]
      const leg = weights[i], head = weights[i+1], knee = weights[i+2]
      const front = z > -.108
      const body = 1 - leg
      const dz = z - .235, dy = y - .355
      const nose = dz * cx + dy * sx
      const bend = front ? -.062 * (gather + absorb) : .073 * (gather + tuck + absorb)
      const footZ = front ? .127 * reach : -.111 * push + .052 * tuck
      const footY = front ? frontLift : rearLift
      // The chest leads the jump. Forefeet land first, with the hindquarters
      // still tucked, then the shoulders sink to take the load.
      positions.setXYZ(i / 3,
        x + .012 * Math.sign(x) * leg * absorb,
        y + body * (pitch * (z + .05) - press) + leg * footY + head * (dy * (cx - 1) - dz * sx),
        z + body * (extend - pitch * (y - .32)) + leg * footZ + knee * bend + head * (nose - dz),
      )
    }
    positions.needsUpdate = true
  }
}

export function bearForm(model: T.Group, bear: Bear) {
  const wood = model.getObjectByName('Palisade')!
  // The moving shape lives beside the unit. Raycasts for the next shot
  // must never hit a hidden paw or a folded copy of the shield.
  const root = group(model.parent!)
  root.name = 'BearForm'
  root.visible = false
  const heading = group(root)
  const boards = group(root)
  boards.name = 'Timbers'
  const scatter = timbers(model, boards)
  const launch = group(root)
  const burst = splinters(launch, true)
  const impact = group(root)
  const dust = splinters(impact, false)
  const jump = bindBear(bear)
  heading.add(bear)
  bear.frustumCulled = false
  const flash = new T.PointLight(0xff6c1c, 0, .86)
  flash.position.set(0, .32, .31)
  heading.add(flash)
  const shadow = new T.Mesh(new T.PlaneGeometry(1.02, 1.32), new T.MeshBasicMaterial({
    transparent: true, map: radial, depthWrite: false, color: 0x180b05,
  }))
  shadow.rotation.x = -pi / 2
  shadow.position.y = .009
  heading.add(shadow)

  return (t: number, direction: number) => {
    const stage = Math.min(t, 1 - t)
    root.visible = stage > 0
    wood.visible = !root.visible
    if (!root.visible) return
    root.position.copy(model.position)
    root.quaternion.copy(model.quaternion)
    const body = smooth(t, .102, .36) - smooth(t, landing, .864)
    heading.rotation.y = direction * .5 * pi
    scatter(t, direction)
    launch.position.x = -direction * crossing(t)
    impact.position.x = direction * (1 - crossing(t))
    burst((t - .314) * 3.55)
    dust((t - landing + .021) * 3.25)
    const height = jumpHeight(t)
    shadow.material.opacity = (.76 - height * 1.32) * body
    shadow.scale.setScalar(1 + height * .56)
    flash.intensity = .29 * Math.sin(pi * body) ** 2
    bear.visible = body > 0
    if (bear.visible) {
      const emerge = smooth(t, .116, .322) - smooth(t, .675, .855)
      const reveal = smooth(t, .102, .19) - smooth(t, .782, .864)
      bear.scale.set(.32 + .61 * body, .39 + .54 * body, .32 + .61 * emerge).multiplyScalar(reveal)
      bear.position.y = height
      jump(t)
    }
  }
}
