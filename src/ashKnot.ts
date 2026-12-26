import * as T from 'three'
import type { ArmyRace } from './armyRaces'

export const boundRoles = ['mirror', 'prism', 'shield'] as const
export type BoundRole = typeof boundRoles[number]

// Coordinates relative to the face of the piece, +Z towards the viewer.
// Width and depths are measured at the binding, not at the widest part of the crown.
type Fit = [halfWidth: number, front: number, back: number, height: number, thickness: number, offset?: number]
const fit: Record<ArmyRace, Record<BoundRole, Fit>> = {
  human: {
    shield: [.335, .282, .258, .184, .049],
    mirror: [.315, .174, .155, .113, .036],
    prism: [.286, .102, .104, .107, .038],
  },
  orc: {
    shield: [.399, .358, .311, .153, .042],
    mirror: [.338, .156, .208, .119, .037],
    prism: [.309, .207, .204, .108, .036],
  },
  elf: {
    shield: [.38, .273, .248, .166, .047],
    mirror: [.121, .085, .091, .097, .034],
    prism: [.161, .095, .11, .086, .031],
  },
  undead: {
    shield: [.271, .211, .166, .147, .044],
    mirror: [.111, .065, .105, .131, .036, -.05],
    prism: [.336, .053, .082, .087, .033],
  },
  beast: {
    shield: [.319, .198, .173, .167, .047],
    mirror: [.286, .077, .229, .133, .042],
    prism: [.193, .136, .124, .124, .039],
  },
}

// Vertical grips in face coordinates. Use separate measurements for the
// shoulder, the open beam lane and the ridge where both sides meet.
type Grip = [rim: number, front: number, rear: number, lane: number, crownX: number, crownY: number]
const grip: Record<ArmyRace, Record<BoundRole, Grip>> = {
  human: {
    shield: [.338, .243, .069, .134, .144, .772],
    mirror: [.414, .042, .116, .174, .153, .58],
    prism: [.361, .067, .068, .17, .138, .806],
  },
  orc: {
    shield: [.405, .307, .19, .159, .154, .797],
    mirror: [.413, .048, .187, .148, .157, .602],
    prism: [.421, .175, .175, .083, .136, .837],
  },
  elf: {
    shield: [.381, .211, .163, .138, .154, .707],
    mirror: [.327, .035, .059, .139, .109, .634],
    prism: [.326, .031, .035, .134, .082, .557],
  },
  undead: {
    shield: [.253, .21, .078, .114, .13, .707],
    mirror: [.293, .074, .106, .177, .111, .718],
    prism: [.39, .046, .099, .163, .122, .734],
  },
  beast: {
    shield: [.337, .165, .084, .133, .153, .781],
    mirror: [.338, .078, .122, .184, .132, .791],
    prism: [.341, .066, .063, .144, .116, .75],
  },
}

const smooth = T.MathUtils.smoothstep
const tau = Math.PI * 2
type Point = [number, number, number]

// Bake all strands of one knot into one draw. Each cross section unfurls at
// its own time. Future sections have zero radius until the tip reaches them.
function timber() {
  const coordinates: number[] = [], uv: number[] = [], triangles: number[] = []
  const sections: { start: number; end: number; center: T.Vector3; time: number }[] = []
  function strand(path: Point[], radius: number, delay: number, span: number, main = false, tip = false) {
    const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)))
    const steps = main ? 68 : 16, sides = main ? 16 : 8
    const { normals, binormals } = curve.computeFrenetFrames(steps, false)
    const length = curve.getLength()
    const phase = sections.length * 1.213
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, p = curve.getPointAt(u)
      const start = coordinates.length / 3
      const taper = tip ? 1 - .995 * smooth(u, .14, 1)
        : main ? (.37 + .63 * smooth(u, 0, .23)) * (1 - .57 * smooth(u, .61, 1)) : .19 + .81 * smooth(u, 0, .86)
      for (let j = 0; j <= sides; j++) {
        const a = tau * j / sides
        const twist = a + .65 * Math.sin(6*u + phase) + u * 1.5
        const r = radius * taper * (1 + .092*Math.sin(5*twist) + .065*Math.sin(3*a + u*14) + .05*Math.sin(27*u + phase))
        const v = p.clone().addScaledVector(normals[i], r*Math.cos(a)).addScaledVector(binormals[i], r*Math.sin(a))
        coordinates.push(v.x, v.y, v.z)
        uv.push(j / sides + .068 * Math.sin(u*8 + phase) + phase, u * length / .67 + phase)
        if (i && j) {
          const b = start+j, c = b-sides-1
          triangles.push(c-1, c, b-1, b-1, c, b)
        }
      }
      sections.push({ start, end: start + sides + 1, center: p, time: delay + span * u })
    }
  }
  function build() {
    const geometry = new T.BufferGeometry()
    const position = new T.Float32BufferAttribute(coordinates, 3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position', position)
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(triangles)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    let last = 1
    function grow(progress: number) {
      if (progress === last) return false
      for (const { start, end, center, time } of sections) {
        const k = smooth(progress, time, time + .14)
        if (k === 1 && last >= time + .14 || k === 0 && last <= time) continue
        for (let i = start; i < end; i++) {
          position.setXYZ(i,
            center.x + (coordinates[i*3] - center.x)*k,
            center.y + (coordinates[i*3+1] - center.y)*k,
            center.z + (coordinates[i*3+2] - center.z)*k)
        }
      }
      position.needsUpdate = true
      last = progress
      return true
    }
    return { geometry, grow }
  }
  return { strand, build }
}

function bark(oak: T.Texture, pulse: T.IUniform<number>) {
  const mat = new T.MeshStandardMaterial({
    map: oak, bumpMap: oak, bumpScale: .48, roughness: .79, color: 0xffdbb5,
  })
  mat.onBeforeCompile = shader => {
    shader.uniforms.sap = pulse
    shader.fragmentShader = 'uniform float sap;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec2 q = vMapUv;
      float grain = texture2D(map, q * vec2(1., .46)).r;
      float twist = q.x + .052*sin(15.*q.y) + .019*sin(39.*q.y) + .07*grain;
      float seam = abs(fract(3.*twist)-.5);
      float vein = (1. - smoothstep(.014,.035 + min(.08,fwidth(seam)),seam));
      float flow = smoothstep(-.74,.38,sin(q.y*11.+q.x*6.) + .36*sin(q.y*33.));
      totalEmissiveRadiance += sap * flow * (vec3(2.7,.82,.075)*vein
        + vec3(.86,.21,.008)*exp(-12.*seam));
      diffuseColor.rgb *= .86 + .3 * sin(89.*twist) + grain;
      `)
  }
  return mat
}

function sprig() {
  const group = new T.Group()
  const stem = new T.Mesh(new T.CylinderGeometry(.001, .0028, .071, 6),
    new T.MeshStandardMaterial({ color: 0x94702d }))
  stem.position.y = .035
  group.add(stem)
  const leaf = new T.BufferGeometry()
  leaf.setAttribute('position', new T.Float32BufferAttribute([
    0,0,0, .017,.009,.009, .021,.013,0, .017,.009,-.009, .038,.017,0,
  ], 3))
  leaf.setIndex([0,1,2, 2,1,4, 0,2,3, 3,2,4])
  leaf.computeVertexNormals()
  const material = new T.MeshStandardMaterial({ color: 0xb0c732, side: T.DoubleSide, emissive: 0x494004 })
  const leaves = new T.InstancedMesh(leaf, material, 7)
  const blade = new T.Object3D()
  for (let i = 0; i < leaves.count; i++) {
    blade.position.y = .02 + i*.008
    blade.rotation.y = i*2.88
    blade.rotation.z = .04*i + (i === 6 ? .76 : -.18)
    blade.scale.setScalar(1.13 - .08*i)
    blade.updateMatrix()
    leaves.setMatrixAt(i, blade.matrix)
  }
  group.add(leaves)
  return group
}

export function ashKnot(race: ArmyRace, role: BoundRole, oak: T.Texture) {
  const [w, front, back, h, r, x0 = 0] = fit[race][role]
  const [rim, breast, spine, lane, crownX, crownY] = grip[race][role]
  const shield = role === 'shield'
  const ratchet = race === 'orc' && role === 'prism'
  const dropAnchor = new T.Vector3()
  const root = new T.Group()
  root.name = 'AshKnot'
  const wood = timber()
  const pulse = { value: 1 }
  const shoots: T.Group[] = []
  for (const side of [1, -1]) {
    const d = side === 1 ? front : back
    const reach = Math.min(.421, Math.max(.258, w+.087))
    // Mirrors face the diagonal. Fork the toes along the tile edge.
    const depth = Math.min(.45, d + .167, role === 'shield' ? .45 : .777 - reach)
    const outer = Math.min(reach+.024, role === 'shield' ? .456 : .71-depth)
    for (const sign of [-1, 1]) {
      const x = (value: number) => x0 + sign*value
      const z = (value: number) => side*value
      // Separate roots rise from the four corners. The front and back
      // strands converge in pairs above the crown, locking the piece down.
      const surface = side > 0 ? breast : spine
      const phase = sign * side
      const delay = (sign > 0 ? .067 : 0) + (side < 0 ? .043 : 0)
      const thick = shield ? .041 : ratchet ? .032 : .034
      const inset = shield ? .028 : .012
      const pass = shield || ratchet ? lane + phase*inset : Math.max(surface+.11, lane + phase*inset)
      const high = crownY + .008
      const cap = crownX - sign*.014
      const foot: Point = [x(w*.74), .062, z(d+.044)]
      const fork: Point = [x(w*.49), h, z(d+.034)]
      const waist: Point = [sign*pass, .34, z(surface)]
      const bend: Point = [sign*(cap+phase*.032), .34 + (high-.34)*.55, z(surface+.012)]
      const arch: Point = [sign*cap, high, 0]
      const curve: Point[] = [
        [x(reach*.71), -.036, z(depth)],
        [x(reach*.65), .018, z(depth-.034)], foot, fork,
        [sign*(pass-phase*.018), (h+.34)*.5, z((d+surface)*.5+.01)],
        waist, bend,
        [sign*(cap+.024), high-.045, z(surface*.92)],
        [sign*cap, high-.006, z(surface*.56)], arch,
        [sign*(cap-.011), high-.027, -z(.027)],
      ]
      wood.strand(curve, thick, delay, .73, true)
      // A second trunk spirals around the outer edge and curls back into
      // the frame. The central pair stays visible against the silver glass.
      const shoulder = Math.max(.23, high*(phase > 0 ? .74 : .65))
      const outside = Math.min(.442, rim+.018)
      const elbow: Point = [sign*(rim*.84), shoulder*.72, z(surface+.034)]
      const gripPoint: Point = [sign*(rim*.94), shoulder, z(surface+.008)]
      wood.strand([
        [x(reach+.024), -.032, z(d*.21)],
        [x(reach-.008), .023, z(d*.54)],
        [x(w+.023), h*.67, z(d*.62)],
        [sign*(rim*.91), h+.049, z((d+surface)*.5+.028)],
        elbow, gripPoint,
        [sign*outside, shoulder+.038, z(surface*.52)],
        [sign*outside, shoulder+.034, 0],
        [sign*(rim*.98), shoulder-.033, -z(surface*.64)],
      ], r*.91, delay+.04, .64, true)
      // Forks travel up the same side of the model as their parent.
      const forkLane = Math.max(lane + .107, surface + .123)
      const join: Point = [sign*(forkLane-.024), .34+(high-.34)*.32, z(surface+.025)]
      wood.strand([
        [x(reach*.28), -.026, z(depth+.013)],
        [x(reach*.33), .022, z(depth-.026)], fork,
        [sign*(forkLane-.02), .237, z(surface+.039)],
        [sign*forkLane, .331, z(surface+.014)], join, bend,
        [sign*(cap-.026), high-.061, z(surface+.033)],
        [sign*(cap-.06), high-.024, z(surface*.91)],
      ], thick*.76, delay+.08, .668, true, true)
      wood.strand([
        elbow, [sign*(rim*.73), shoulder*.9, z(surface+.032)],
        [sign*(rim*.62), shoulder+.016, z(surface+.01)],
        [sign*(rim*.58), shoulder+.084, z(surface+.008)],
        [sign*(rim*.49), shoulder+.114, z(surface*.74)],
      ], thick*.61, delay+.37, .37, false, true)
      wood.strand([
        [x(outer), -.025, z(depth-.041)], [x(outer-.012), .011, z(depth-.062)],
        [x(w+.013), .022, z(d+.038)], foot, fork,
      ], r*.58, delay, .265)
      wood.strand([
        [x(reach*.47), -.018, z(depth+.02)], [x(reach*.53), .011, z(depth-.018)],
        [x(reach*.62), .024, z(depth-.046)], foot,
      ], r*.44, delay, .18)
      if (side === 1 && sign < 0) dropAnchor.set(...fork).z += thick*.95
      if (side === 1 || sign === -1) {
        const shoot = sprig()
        shoot.position.set(...gripPoint)
        shoot.position.y += r*.67
        shoot.rotation.set(side*.29, sign*.58, sign*.45)
        if (sign > 0) shoot.rotation.z = .7
        shoots.push(shoot)
        root.add(shoot)
      }
    }
  }
  const { geometry, grow } = wood.build()
  const mesh = new T.Mesh(geometry, bark(oak, pulse))
  mesh.castShadow = mesh.receiveShadow = true
  root.add(mesh)

  // Local contact shading around the strands emerging through the slate.
  const shade = new T.Mesh(new T.CircleGeometry(.49, 64), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      footprint: { value: new T.Vector3(w, front, back) },
      strength: { value: 1 },
    },
    vertexShader: `
      varying vec2 p;
      void main(){
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec3 footprint;
      uniform float strength;
      void main(){
        float depth = p.y < 0. ? footprint.y : footprint.z;
        vec2 edge = abs(p) - vec2(footprint.x, depth);
        float contact = length(max(edge, vec2(0.)));
        float toe = length(edge - vec2(-.02,.074));
        float fade = 1. - smoothstep(.44,.49,length(p));
        float alpha = .36*exp(-83.*contact*contact) + .44*exp(-98.*toe*toe);
        gl_FragColor = vec4(.034,.016,.012,alpha*strength*fade);
      }`,
  }))
  shade.rotation.x = -Math.PI/2
  shade.position.y = .003
  root.add(shade)

  const gold = new T.MeshBasicMaterial({ color: 0xffd062 })
  const radius = Math.min(.469, Math.max(.345, w+.082, front+.068))
  const hoop = new T.Mesh(new T.TorusGeometry(radius, .0034, 6, 96), gold)
  hoop.rotation.x = Math.PI / 2
  root.add(hoop)
  const haze = new T.MeshBasicMaterial({ color: 0xff920e, blending: T.AdditiveBlending, transparent: true, depthWrite: false })
  for (const width of [.008, .016, .028])
    hoop.add(new T.Mesh(new T.TorusGeometry(radius, width, 6, 96), haze))

  const drop = new T.Mesh(new T.LatheGeometry([
    [0,-.056],[.011,-.052],[.015,-.043],[.014,-.036],[.006,-.018],[0,.005],
  ].map(([x,y]) => new T.Vector2(x,y)), 16),
  new T.MeshStandardMaterial({ color: 0xffab18, emissive: 0xe06803, roughness: .16, metalness: .26 }))
  drop.position.copy(dropAnchor)
  const spark = new T.Mesh(new T.SphereGeometry(.0038, 8, 5), gold)
  spark.position.set(-.006, -.039, .013)
  drop.add(spark)
  root.add(drop)
  const dust = new T.BufferGeometry()
  const dustPosition = new T.BufferAttribute(new Float32Array(36*3), 3)
  dust.setAttribute('position', dustPosition)
  const motes = new T.Points(dust, new T.PointsMaterial({
    color: 0xffc138, size: .012, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
  }))
  motes.frustumCulled = false
  root.add(motes)

  function sample(progress: number, time: number) {
    root.visible = progress > 0
    const changed = grow(progress)
    if (!root.visible) return changed
    shade.material.uniforms.strength.value = smooth(progress, .01, .43)
    pulse.value = .85 + .15*Math.sin(time*3.6)
    hoop.position.y = (h + .041 + .007*Math.sin(time*2.6)) * smooth(progress, .15, .89)
    hoop.scale.setScalar(.82 + .18*smooth(progress, .16, .85))
    hoop.visible = progress > .16
    haze.opacity = .18*pulse.value
    drop.scale.setScalar(smooth(progress, .6, .9))
    drop.rotation.z = .115*Math.sin(time*3)
    for (let i = 0; i < shoots.length; i++)
      shoots[i].scale.setScalar((i === 0 ? .68 : .79) * smooth(progress, .58 + i*.05, .96))
    for (let i = 0; i < dustPosition.count; i++) {
      const u = (i*.618 + time*.67) % 1
      const a = i*2.401 + .15*u
      const d = radius + .024*Math.cos(61*i)
      dustPosition.setXYZ(i, Math.cos(a)*d, u*(.14 + .1*Math.sin(i)), Math.sin(a)*d)
    }
    dustPosition.needsUpdate = true
    motes.material.opacity = .7*smooth(progress, .03, .51)
    return changed
  }
  return { root, sample }
}
