import * as T from 'three'

// All trajectories are sampled from elapsed time, including the second bounce.
// Replays can skip frames or change speed without changing the impact pattern.
export function variation(key: string) {
  let state = 2166136261
  for (let i = 0; i < key.length; ++i) state = Math.imul(state ^ key.charCodeAt(i), 16777619)
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function impactSide(incoming: T.Vector3, yaw: number) {
  const dir = incoming.clone().applyAxisAngle(new T.Vector3(0, 1, 0), -yaw)
  return Math.abs(dir.x) > Math.abs(dir.z) ? (dir.x > 0 ? 'left' : 'right') : dir.z > 0 ? 'front' : 'rear'
}

const clamp = (n: number) => Math.max(0, Math.min(n, 1))

// Expand the exported triangle ranges only for the short lifetime of a hit.
// The original GLB and materials stay shared by all intact pieces.
export function splitModel(model: T.Group, rear: boolean) {
  model.updateWorldMatrix(true, true)
  const inverse = model.matrixWorld.clone().invert()
  const groups = new Map<string, T.Group>()
  function piece(key: string) {
    if (!groups.has(key)) groups.set(key, new T.Group())
    return groups.get(key)!
  }
  model.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh) || !mesh.layers.isEnabled(0)) return
    const matrix = inverse.clone().multiply(mesh.matrixWorld)
    if (mesh.name === 'Reflector' || mesh.name === 'Gateway') return
    const ranges: [string, number][] | undefined = mesh.userData.sections
    if (!ranges) {
      const replica = new T.Mesh(mesh.geometry, mesh.material)
      replica.applyMatrix4(matrix)
      const key = mesh.name === 'Nucleus' ? 'Nucleus' : mesh.parent?.name || 'Base'
      const bound = key.startsWith('Leaf') || (model.userData.sarcophagus && !key.startsWith('Brace'))
      piece(rear && bound ? 'Fan' : key).add(replica)
      return
    }
    const flat = mesh.geometry.toNonIndexed()
    let first = 0
    for (const [key, count] of ranges) {
      const geo = new T.BufferGeometry()
      for (const attribute of ['position', 'normal', 'uv', 'color', '_ao', '_wear']) {
        const data = flat.getAttribute(attribute)
        if (data)
          geo.setAttribute(
            attribute,
            new T.BufferAttribute(
              data.array.slice(first * data.itemSize, (first + count) * data.itemSize),
              data.itemSize,
              data.normalized,
            ),
          )
      }
      first += count
      // Preserve local coordinates for material weathering on moving debris.
      geo.userData.fragment = true
      const chunk = new T.Mesh(geo, mesh.material)
      chunk.applyMatrix4(matrix)
      piece(rear && key.startsWith('Leaf') ? 'Fan' : key).add(chunk)
    }
    flat.dispose()
  })
  return groups
}

function glass(model: T.Group, groups: Map<string, T.Group>, random: () => number) {
  const pane = model.getObjectByName('Reflector')
  if (!(pane instanceof T.Mesh)) return
  const transform = model.matrixWorld.clone().invert().multiply(pane.matrixWorld)
  const corners: number[][] = pane.userData.outline ?? [
    [-337, -150],
    [337, -150],
    [362, -125],
    [362, 125],
    [337, 150],
    [-337, 150],
    [-362, 125],
    [-362, -125],
  ]
  const center = new T.Vector3(0, 0, 1)
  const rim: T.Vector3[] = []
  for (const [i, [x, y]] of corners.entries()) {
    const [x2, y2] = corners[(i + 1) % corners.length]
    const count = corners.length > 8 ? 1 : i % 2 ? 1 : i % 4 ? 3 : 7
    for (let j = 0; j < count; j++) {
      const t = (j + (j ? (random() - 0.5) * 0.55 : 0)) / count
      rim.push(new T.Vector3(x + (x2 - x) * t, y + (y2 - y) * t, 1))
    }
  }
  const crystal = new T.MeshStandardMaterial({
    color: 0xacdeff,
    metalness: 0.31,
    roughness: 0.11,
    side: T.DoubleSide,
  })
  crystal.userData.fragment = true
  for (let i = 0; i < rim.length; i++) {
    const shard = new T.Group()
    const geo = new T.BufferGeometry().setFromPoints([center, rim[i], rim[(i + 1) % rim.length]])
    geo.computeVertexNormals()
    geo.applyMatrix4(transform)
    geo.userData.fragment = true
    shard.add(new T.Mesh(geo, crystal))
    groups.set('Shard' + i, shard)
  }
}

export function fracture(model: T.Group, incoming: T.Vector3, random: () => number) {
  const dir = incoming.clone().applyAxisAngle(new T.Vector3(0, 1, 0), -model.rotation.y)
  const rear = impactSide(incoming, model.rotation.y) === 'rear'
  const parts = splitModel(model, rear)
  glass(model, parts, random)
  const mirror = parts.has('Housing')
  const citadel = parts.has('Nucleus') || parts.has('Portcullis')
  const throne = !!model.userData.splitThrone
  const crown = !!model.userData.emberCrown
  const root = new T.Group()
  root.position.copy(model.position)
  root.rotation.copy(model.rotation)
  const tracks: Array<(time: number) => void> = []
  for (const [key, obj] of parts) {
    const bounds = new T.Box3().setFromObject(obj, true)
    const origin = bounds.getCenter(new T.Vector3())
    const half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5)
    for (const child of obj.children) child.position.sub(origin)
    obj.position.copy(origin)
    root.add(obj)
    obj.name = key
    // Ground the lowest vertex of each moving part. Long braces and curved
    // plates cannot land convincingly with a single fixed collision radius.
    const vertices: T.Vector3[] = []
    const seen = new Set<number>()
    for (const child of obj.children) {
      if (!(child instanceof T.Mesh)) continue
      child.updateMatrix()
      const pos = child.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(child.matrix)
        const id = (Math.round(v.x * 1000) * 4096 + Math.round(v.y * 1000)) * 4096 + Math.round(v.z * 1000)
        if (!seen.has(id)) {
          seen.add(id)
          vertices.push(v)
        }
      }
    }
    const down = new T.Vector3()
    const inverse = new T.Quaternion()
    function ground(scale: number) {
      down.set(0, -1, 0).applyQuaternion(inverse.copy(obj.quaternion).invert())
      let height = 0
      for (const v of vertices) height = Math.max(height, v.dot(down))
      obj.position.y = 0.009 + Math.max(height, obj.position.y) * scale
    }
    const leaf = key.startsWith('Leaf')
    const fan = key === 'Fan'
    const shard = key.startsWith('Shard')
    const side = Math.sign(dir.x) || 1
    const edge = Math.sign(origin.x) * (mirror ? -Math.sign(dir.x + dir.z) : side)
    const chain = throne && key.startsWith('Chain')
    const plinth = throne && (key === 'Stairs' || key.startsWith('Crypt'))
    const delay = crown
      ? 1.23 + 0.23 * origin.dot(dir) + random() * 0.08
      : throne
      ? chain ? 0.16 + Number(key.slice(5)) * 0.135 : 0.95 + 0.23 * random() - origin.y * 0.31
      : citadel
      ? 0.74 + random() * 0.19
      : leaf
        ? 0.08 + (3 + Number(key.slice(4)) * side) * 0.052
        : fan
          ? 0.13
          : shard
            ? 0.115 + random() * 0.057
            : key === 'Housing'
              ? 0.28
              : edge < 0
                ? 0.015
                : 0.17
    const duration = citadel ? 2.6 : 1.44
    const speed = shard ? 1.65 : citadel ? 1.36 : 0.69
    const vx = throne
      ? (random() - 0.5) * 0.24 + Math.sign(origin.x) * (chain ? 0.14 : 0.25 + origin.y * 0.91)
      : (random() - 0.5) * speed + dir.x * speed * 0.54 + origin.x * 0.48
    const vz = (random() - 0.5) * speed + dir.z * speed * 0.54 + origin.z * 0.48
    const vy = (shard ? 1.4 : 0.72) + random() * speed
    const spin = new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(shard ? 16 : 8)
    if (throne && !chain) spin.z = -Math.sign(origin.x) * (1.7 + random())
    if (crown) spin.z = -Math.sign(origin.x) * (2.2 + random() * 2)
    const floor = Math.max(0.015, Math.min(half.x, half.y, half.z))
    const flight = (vy + Math.sqrt(vy * vy + 18 * Math.max(0, origin.y - floor))) / 9
    const rebound = (9 * flight - vy) * 0.26
    tracks.push((time) => {
      const t = Math.max(0, time - delay)
      const scale = 1 - T.MathUtils.smoothstep(time, duration - 0.43, duration)
      obj.scale.setScalar(scale)
      if (key === 'Nucleus') {
        obj.scale.setScalar((1 + time * 0.35) * (1 - T.MathUtils.smoothstep(time, 1.02, 1.34)))
        return
      }
      if (shard && time < delay) obj.scale.setScalar(1 - 0.035 * clamp(time / 0.12))
      if (!t) return
      if (plinth) {
        // The heavy crypts crack apart along the steps and sink in place.
        const sink = T.MathUtils.smootherstep(t, 0, 1.32)
        obj.position.copy(origin)
        obj.position.x += Math.sign(origin.x) * 0.125 * sink
        obj.position.y -= (half.y + 0.11) * sink
        obj.rotation.z = -Math.sign(origin.x) * 0.18 * sink
        return
      }
      if (fan || leaf) {
        // The entire front pivots over its lower lip on a rear strike.
        const fall = clamp(t / (fan ? 0.54 : 0.42))
        const angle =
          (Math.PI / 2) * (fall * fall - 0.067 * Math.sin(Math.PI * clamp((t - 0.54) / 0.18)) * (fan ? 1 : 0))
        const offset = half.y * Math.sin(angle)
        obj.position.y = origin.y * Math.cos(angle) + (fan ? 0.129 : 0.055) * Math.sin(angle)
        if (fan) {
          obj.rotation.x = -angle
          obj.position.z = origin.z - offset - 0.061 * fall
        } else {
          obj.rotation.z = -side * angle
          obj.position.x = origin.x + side * (offset + 0.06 * fall)
          obj.position.z = origin.z + vz * 0.55 * fall
          obj.rotation.y = spin.y * 0.14 * fall
        }
        ground(scale)
        return
      }
      const air = Math.min(flight, t)
      const bounce = Math.max(0, t - flight)
      const travel = air + 0.09 * (1 - Math.exp(-bounce * 4))
      obj.position.set(
        origin.x + vx * travel,
        Math.max(floor, origin.y + vy * air - 4.5 * air * air) +
          Math.max(0, rebound * bounce - 4.5 * bounce * bounce),
        origin.z + vz * travel,
      )
      obj.rotation.set(spin.x * travel, spin.y * travel, spin.z * travel)
      if (shard) obj.rotation.x = T.MathUtils.lerp(obj.rotation.x, Math.PI / 2, clamp(bounce * 8))
      ground(scale)
    })
  }
  return {
    root,
    update(time: number) {
      for (const track of tracks) track(time)
    },
    dispose() {
      root.removeFromParent()
      const materials = new Set<T.Material>()
      root.traverse((part) => {
        if (!(part instanceof T.Mesh)) return
        if (part.geometry.userData.fragment) part.geometry.dispose()
        if (part.material.userData.fragment) materials.add(part.material)
      })
      materials.forEach((m) => m.dispose())
    },
  }
}
