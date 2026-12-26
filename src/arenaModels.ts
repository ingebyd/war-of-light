import * as T from 'three'
import { inscriptions } from './citadel'
import { dressEdge } from './arenaEdge'
import { installFoundryModels, type FoundryModels } from './foundryModels'
import { cornerOffset, frieze, inlay, mountCorner, type FrameParts } from './realmParts'
import { paving, reliefPanel } from './arenaRelief'
import { noise } from './crucible'
import { size } from './optics'
import { bake, box, cyl, gem, glow, group, half, halo, mat, mesh, pi, radial } from './shapes'

const edge = half + 0.4
const sides = [-1, 1]
const tau = 2 * pi
type XYZ = [number, number, number]

function floor(root: T.Group, map: T.Texture, iron: boolean) {
  const under = mat(iron ? 0x191314 : 0x352818)
  box(root, under, 2 * edge - 0.06, 0.76, 2 * edge - 0.06, 0, -0.48, 0, 0.04)
  paving(root, map, iron)
}

// Local grain stays fixed to the frame through rotation and zoom.
function aged(color: number, wood = false) {
  const material = mat(color, wood ? 0.04 : 0.29, wood ? 0.79 : 0.52)
  material.customProgramCacheKey = () => (wood ? 'oak' : 'scrap')
  material.onBeforeCompile = (s) => {
    const varying = 'varying vec3 localP;\n'
    s.vertexShader =
      varying +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n localP=position;')
    s.fragmentShader =
      varying +
      noise +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 p=localP;
      float wear=grain(p*7.);
      float grit=grain(p*147.);
      float detail=1.-smoothstep(.003,.03,length(fwidth(p)));
      ${
        wood
          ? `
      vec3 rings=p*vec3(3.,74.,58.);
      rings.y+=wear*3.+sin(9.*p.x);
      float fibre=grain(rings);
      diffuseColor.rgb*=.48+.67*wear+.55*fibre+detail*(grit-.56);
      diffuseColor.rgb*=1.-.58*smoothstep(.63,.8,fibre);
      `
          : `
      float corrosion=.39*grain(p*32.)+.33*grit+.28*wear;
      float chip=smoothstep(.61,.73,corrosion)*detail;
      diffuseColor.rgb*=.53+.78*wear+.39*grain(p*vec3(28.,3.,27.))+detail*(grit-.57);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.136,.049,.018),vec3(.42,.36,.29),smoothstep(.67,.75,corrosion)),chip);
      `
      }
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // Warm rim from the forge or the canopy catches bevels and worn edges.
        vec3 n = inverseTransformDirection(normal, viewMatrix);
        vec3 eye = inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        float skyBand = reflect(-eye,n).y;
        float spec = pow(max(0.,1.-abs(skyBand-.48)),10.);
        float graze = pow(1.-clamp(dot(n,eye),0.,1.),3.);
        float lit = smoothstep(-.4,.7,n.y);
        outgoingLight *= .71+.55*lit+.32*wear;
        outgoingLight += (${wood ? '0.14' : '1.0'})*(.14+grit*.88)*(.38*graze+.49*spec)*mix(vec3(.6,.51,.4),diffuseColor.rgb,.34);
        #include <opaque_fragment>
      `,
        )
  }
  return material
}

function branch(parent: T.Group, m: T.Material, points: XYZ[], r: number, tip = r, segments = 24) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
  const geo = new T.TubeGeometry(path, segments, r, 7, false)
  if (tip !== r) {
    const pos = geo.getAttribute('position')
    const v = new T.Vector3()
    for (let i = 0; i <= segments; i++) {
      const c = path.getPointAt(i / segments)
      for (let j = 8 * i; j < 8 * i + 8; j++) {
        v.fromBufferAttribute(pos, j).lerp(c, ((1 - tip / r) * i) / segments)
        pos.setXYZ(j, v.x, v.y, v.z)
      }
    }
    geo.computeVertexNormals()
  }
  return mesh(parent, geo, m)
}

function foundry(side: T.Group, fx: T.Group, trim: T.Texture<HTMLImageElement>, parts?: FoundryModels) {
  const panel = parts?.armour ? null : reliefPanel(trim, true)
  const red = aged(0xb7361e),
    deep = aged(0x772216),
    iron = aged(0x544844),
    brass = aged(0xd48c47),
    ivory = aged(0xffe1a6)
  const pit = mat(0x231a18),
    ember = glow(0xff5205),
    hot = glow(0xffcf42)
  const rim = group(side, 0, 0, edge)
  const bolt = (x: number, y: number, z: number) => {
    cyl(rim, pit, 0.044, 0.049, 0.014, x, y, z, 10).rotation.x = pi / 2
    cyl(rim, iron, 0.028, 0.034, 0.027, x, y, z + 0.013, 6).rotation.x = pi / 2
  }
  box(rim, pit, 2 * edge, 0.79, 0.37, 0, -0.395, -0.21, 0.02)
  box(rim, iron, 2 * edge, 0.087, 0.37, 0, -0.817, -0.2, 0.017)
  box(rim, iron, size, 0.06, 0.24, 0, 0, -0.28, 0.01)
  for (let i = -half; i < half; i++) {
    box(rim, i % 3 ? red : deep, 0.97, 0.16, 0.18, i + 0.5, -0.044, -0.084, 0.013)
    for (const x of [i + 0.2, i + 0.8]) cyl(rim, iron, 0.025, 0.032, 0.023, x, 0.04, -0.081, 6)
    if (i === -half) continue
    box(rim, iron, 0.135, 0.204, 0.206, i, -0.059, -0.084, 0.009)
    bolt(i, -0.06, 0.024)
  }
  function wheel(x: number, y: number, n: number, speed: number) {
    const g = group(fx, x, y, edge + 0.104)
    const r = n * 0.015
    const shape = new T.Shape()
    shape.absarc(0, 0, r - 0.011, 0, tau, false)
    const cutout = new T.Path()
    cutout.absarc(0, 0, r - 0.063, 0, tau, true)
    shape.holes.push(cutout)
    mesh(
      g,
      new T.ExtrudeGeometry(shape, {
        depth: 0.064,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 1,
        curveSegments: n,
      }),
      brass,
      0,
      0,
      -0.032,
    )
    for (const offset of [0.019, 0.055])
      mesh(g, new T.TorusGeometry(r - offset, 0.006, 6, 2 * n), offset > 0.04 ? brass : iron, 0, 0, 0.037)
    for (let j = 0; j < n; j++) {
      const arm = group(g)
      arm.rotation.z = (tau * j) / n
      box(arm, brass, 0.042, 0.052, 0.068, 0, r, 0, 0.005)
      if (j % 3 === 0) {
        box(arm, brass, 0.038, r - 0.05, 0.048, 0, (r - 0.05) / 2, 0, 0.006)
        cyl(arm, iron, 0.011, 0.014, 0.014, 0, r - 0.037, 0.043, 6).rotation.x = pi / 2
      }
    }
    for (const [rad, z, m] of [
      [0.085, 0.013, iron],
      [0.067, 0.032, brass],
      [0.05, 0.053, pit],
      [0.04, 0.068, brass],
      [0.026, 0.082, iron],
    ] as const)
      cyl(g, m, rad, rad, 0.052, 0, 0, z, 8).rotation.x = pi / 2
    bake(g)
    g.userData.speed = speed
  }
  for (const d of sides) {
    for (const y of [-0.65, -0.27]) {
      cyl(rim, iron, 0.038, 0.038, 4, d * 3, y, 0.013).rotation.z = pi / 2
      for (const u of [1.37, 2.2, 3.93, 4.19])
        cyl(rim, iron, 0.07, 0.07, 0.052, d * u, y, 0.013).rotation.z = pi / 2
    }
    wheel(d * 3.33, -0.433, 18, d)
    wheel(d * 2.897, -0.51, 12, -1.5 * d)
    if (panel) {
      // Battered stepped steel sheets sit back from the hinge straps.
      for (const x of [1.844, 4.558]) {
        const left = d < 0
        const inner = x < 3
        const w = inner ? 1.63 : 1.682
        box(rim, pit, w, 0.734, 0.12, d * x, -0.42, 0.034, 0.01)
        const reverse = inner !== left
        panel(
          rim,
          d * x,
          -0.42,
          0.097,
          w,
          0.727,
          reverse ? 0.961 : 0.003,
          reverse ? 0.12 : 0.863,
          inner ? 0 : 0.013,
          inner ? 1 : 0.965,
        )
      }
      for (const x of [1.05, 2.67, 3.733, 5.34]) {
        if (parts?.winch && x === 5.34) continue
        box(rim, iron, 0.127, 0.795, 0.085, x * d, -0.399, 0.149, 0.013)
        for (const y of [-0.092, -0.24, -0.595, -0.738]) bolt(x * d, y, 0.194)
        for (const y of [-0.14, -0.67]) box(rim, deep, 0.166, 0.164, 0.039, x * d, y, 0.193, 0.01)
      }
    }
    for (const y of [-0.167, -0.776]) {
      box(rim, deep, 1.12, 0.112, 0.116, d * 3.2, y, 0.064, 0.016)
      for (let i = -2; i <= 2; i++) bolt(d * 3.2 + i * 0.227, y, 0.13)
    }
  }
  // Furnace throat, upper and lower jaws and two inward-curving tusks.
  const furnace = glow(0xffffff)
  const clock = { value: 0 }
  furnace.onBeforeCompile = (s) => {
    s.uniforms.fireTime = clock
    s.vertexShader =
      'varying vec2 flameUV;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nflameUV=uv;')
    s.fragmentShader =
      'varying vec2 flameUV; uniform float fireTime;\n' +
      noise +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 p=flameUV;
      vec3 flow=vec3(p*vec2(13.,3.)-vec2(0.,fireTime*2.),fireTime*.7);
      float heat=.55*grain(flow)+.28*grain(flow*3.)+.17*grain(flow*8.);
      heat+=.26-.66*abs(p.x-.5)-.72*abs(p.y-.31);
      diffuseColor.rgb=mix(vec3(.52,.012,.001),vec3(1.,.21,.003),smoothstep(.14,.46,heat));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.96,.41),smoothstep(.42,.76,heat));
      float rim = max(abs(p.x-.5)*2.,p.y);
      diffuseColor.rgb *= 1.-.87*smoothstep(.69,1.,rim);
    `,
      )
  }
  if (parts?.jaw) {
    // The recess sits in front of the back plate and behind both rows of teeth.
    mesh(rim, new T.PlaneGeometry(1.26, .532), furnace, 0, -.37, .15)
  } else {
    box(rim, furnace, 1.74, 0.57, 0.055, 0, -0.431, 0.022)
    for (const d of sides) {
      const y = -0.425 + d * 0.329
      box(rim, iron, 1.98, 0.174, 0.23, 0, y, 0.105, 0.027)
      box(rim, pit, 1.64, 0.024, 0.019, 0, y + d * 0.063, 0.22, 0.005)
      box(rim, red, 1.43, 0.019, 0.028, 0, y + d * 0.046, 0.219, 0.005)
      for (let j = -3; j <= 3; j++) {
        const x = 0.233 * j
        bolt(x, y, 0.222)
        const tooth = cyl(
          rim,
          iron,
          0.128,
          0.053,
          0.161 + 0.036 * Math.cos(j * 5 + d),
          x,
          y - d * 0.129,
          0.136,
          4,
        )
        tooth.rotation.z = d === 1 ? 0 : pi
        tooth.scale.z = 0.53
      }
      branch(
        rim,
        ivory,
        [
          [0.88 * d, -0.714, 0.148],
          [0.929 * d, -0.546, 0.232],
          [0.893 * d, -0.3, 0.243],
          [0.773 * d, -0.152, 0.238],
        ],
        0.129,
        0.003,
      )
      for (const [y, r] of [
        [-0.698, 0.142],
        [-0.63, 0.135],
        [-0.574, 0.123],
      ]) {
        cyl(rim, iron, r, r + 0.014, 0.054, 0.908 * d, y, 0.207, 14)
        cyl(rim, brass, r + 0.003, r + 0.007, 0.013, 0.908 * d, y + 0.023, 0.207, 14)
      }
      box(rim, deep, 0.39, 0.113, 0.065, d * 0.191, -0.11, 0.24, 0.012).rotation.z = d * 0.25
    }
  }
  if (!parts?.winch) {
    const vent = group(side, half + 0.168, 0.041, half + 0.168)
    box(vent, iron, 0.521, 0.09, 0.521, 0, -0.017, 0, 0.035)
    box(vent, ember, 0.416, 0.021, 0.416, 0, 0.035)
    box(vent, hot, 0.29, 0.022, 0.29, 0, 0.036)
    for (let j = -2; j <= 2; j++)
      for (const d of [0, 1])
        box(
          vent,
          iron,
          d ? 0.437 : 0.024,
          0.031,
          d ? 0.024 : 0.437,
          d ? 0 : j * 0.081,
          0.052,
          d ? j * 0.081 : 0,
        )
  }
  const fire = halo(fx, 0xff4900, 1.51, 0, -0.447, edge + 0.32)
  fire.scale.x = 2.52
  const corner = parts?.winch ? edge : half + .168
  const heat = halo(fx, 0xff5300, 1.17, corner, parts?.winch ? -.29 : .146, corner)
  return (t: number) => {
    clock.value = t
    const intensity = 0.75 + 0.075 * Math.sin(17 * t) + 0.105 * Math.sin(7 * t)
    fire.material.opacity = intensity
    heat.material.opacity = intensity
    hot.color.g = 0.18 + intensity * 0.29
  }
}

function grove(scene: T.Scene, side: T.Group, fx: T.Group, trim: T.Texture<HTMLImageElement>, frame?: FrameParts) {
  const panel = frame?.crest ? null : reliefPanel(trim, false)
  const oak = aged(0x6e3c20, true),
    bark = aged(0x99603a, true),
    dark = aged(0x39291a, true)
  const gold = aged(0xe3ac55)
  const light = mat(0xffc647, 0.19, 0.21, { emissive: 0xffa41e, emissiveIntensity: 0.61, flatShading: true })
  light.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float n=abs(dot(normalize(vViewPosition),normal));
      float ray=pow(max(0.,dot(normal,normalize(vec3(-.38,.63,.62)))),11.);
      outgoingLight=mix(vec3(.31,.082,.003),vec3(1.,.81,.18),pow(n,3.))+.7*ray+.58*outgoingLight*n;
      #include <opaque_fragment>
    `,
    )
  }
  const rim = group(side, 0, 0, edge)
  box(rim, dark, 2 * edge - 0.03, 0.85, 0.38, 0, -0.41, -0.195, 0.042)
  box(rim, oak, 2 * edge - 0.02, 0.11, 0.15, 0, -0.755, -0.05, 0.022)
  for (const y of [-0.791, -0.708, -0.064]) box(rim, gold, 2 * edge, 0.026, 0.065, 0, y, 0.01, 0.008)
  for (const z of [-0.39, -0.161, -0.008]) box(rim, gold, size, 0.025, 0.024, 0, 0.026, z, 0.007)
  for (const d of sides) {
    for (const strand of sides) {
      const vine: XYZ[] = []
      for (let j = 0; j <= 40; j++)
        vine.push([d * (0.034 + (4.98 * j) / 40), 0.022, -0.084 + 0.057 * strand * Math.sin((j * pi) / 4)])
      branch(rim, gold, vine, 0.009, 0.005, 80)
    }
    if (!panel) continue
    const joint = d > 0 ? 2.44 : 2.87
    const a = d > 0 ? 0 : 1
    for (const [start, end, u, v] of [
      [0.11, joint, a, 1 - a],
      [joint, 5.4, 1 - a, a],
    ]) {
      const mid = (start + end) * 0.5
      panel(rim, d * mid, -0.431, 0.003, end - start, 0.695, u, v)
    }
    // Anchor the butt joint with an outgrown root and a fine gold vein.
    for (const x of [joint, 5.34]) {
      const path: XYZ[] = [
        [d * (x - 0.36), -0.724, -0.058],
        [d * (x - 0.21), -0.69, 0.064],
        [d * (x - 0.1), -0.65, 0.133],
        [d * x, -0.43, 0.16],
        [d * (x - 0.07), -0.239, 0.131],
        [d * x, -0.038, 0.036],
      ]
      branch(rim, bark, path, 0.048, 0.019)
      branch(
        rim,
        gold,
        path.map(([px, y, z]) => [px, y, z + 0.029]),
        0.012,
        0.003,
      )
    }
    branch(
      rim,
      bark,
      [
        [d * 0.03, -0.721, 0.047],
        [d * 0.354, -0.567, 0.103],
        [d * 0.452, -0.22, 0.105],
        [d * 0.94, -0.054, -0.028],
      ],
      0.085,
      0.02,
    )
    branch(
      rim,
      gold,
      [
        [d * 0.03, -0.794, 0.165],
        [d * 0.35, -0.556, 0.198],
        [d * 0.463, -0.217, 0.165],
        [d * 0.99, -0.052, 0.089],
      ],
      0.022,
      0.004,
    )
    branch(
      rim,
      gold,
      [
        [0, -0.791, 0.186],
        [d * 0.237, -0.461, 0.219],
        [d * 0.163, -0.238, 0.204],
        [0, -0.028, 0.174],
      ],
      0.033,
      0.012,
    )
  }
  const clock = { value: 0 }
  if (frame?.crest) {
    inlay(frame.crest, clock, 'seed')
    frieze(scene, frame.crest, 'grove')
  } else {
    gem(rim, gold, 0.219, 0, -0.416, 0.155).scale.set(0.94, 1.64, 0.65)
    mesh(rim, new T.IcosahedronGeometry(0.147, 1), light, 0, -0.411, 0.231).scale.set(0.81, 1.68, 0.72)
    halo(fx, 0xffed92, 0.43, 0, -0.414, edge + 0.347)
  }
  if (frame?.corner) {
    inlay(frame.corner, clock, 'bud')
    mountCorner(fx, frame.corner, 'grove')
  } else {
    const corner = group(side, half + 0.16, 0.034, half + 0.16)
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8
      const l = gem(corner, gold, 0.14, 0.152 * Math.sin(a), 0.011, 0.152 * Math.cos(a))
      l.scale.set(0.43, 0.39, 1)
      l.rotation.y = a
    }
    cyl(corner, gold, 0.156, 0.164, 0.081)
    mesh(corner, new T.IcosahedronGeometry(0.141, 0), light, 0, 0.045, 0).scale.y = 0.84
  }
  const seed = frame?.crest ? null : halo(fx, 0xffb913, 1.28, 0, -0.412, edge + 0.378)
  const offset = frame?.corner ? cornerOffset : half + .16
  const crown = halo(fx, 0xffed55, 1.03, offset, frame?.corner ? .4 : .175, offset)
  return (t: number) => {
    clock.value = t
    if (seed) seed.material.opacity = 0.66 + 0.16 * Math.sin(t * 1.71)
    crown.material.opacity = 0.56 + 0.11 * Math.sin(t * 1.71)
  }
}

export function factionBoard(
  scene: T.Scene,
  map: T.Texture,
  trim: T.Texture<HTMLImageElement>,
  theme: 'foundry' | 'grove',
  parts?: FoundryModels,
  frame?: FrameParts,
) {
  const iron = theme === 'foundry'
  floor(group(scene), map, iron)
  // Clone the baked side and its shared animation resources around the four edges.
  const side = new T.Group()
  const fx = new T.Group()
  const animate = iron ? foundry(side, fx, trim, parts) : grove(scene, side, fx, trim, frame)
  const drive = iron && parts ? installFoundryModels(scene, parts) : undefined
  dressEdge(scene, iron)
  bake(side)
  side.add(fx)
  const gears: T.Object3D[] = []
  for (let i = 0; i < 4; i++) {
    const mount = group(scene)
    mount.rotation.y = (i * pi) / 2
    const assembled = i === 0 ? side : side.clone()
    mount.add(assembled)
    assembled.traverse((o) => {
      if (o.userData.speed) gears.push(o)
    })
    mesh(mount, new T.PlaneGeometry(size, 0.244), inscriptions(i), 0, 0.052, half + 0.115).rotation.x =
      -pi / 2
  }
  const count = 154
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  const motes = new T.Points(
    geo,
    new T.PointsMaterial({
      map: radial,
      size: iron ? 0.104 : 0.148,
      color: iron ? 0xff7b21 : 0xffed76,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  motes.frustumCulled = false
  scene.add(motes)
  return (time: number, _dt: number) => {
    animate(time)
    drive?.(time)
    for (const gear of gears) gear.rotation.z = gear.userData.speed * time * 0.114
    for (let i = 0; i < count; i++) {
      const t = time * (0.67 + 0.21 * Math.cos(i * 3))
      const r = 5.8 + 2.4 * Math.sin(i * 31.7) + 0.28 * Math.cos(t)
      const y = iron ? ((i * 1.874 + t) % 6) - 1.6 : 1.2 + Math.sin(i * 4.3 + t) * 0.94
      pos.setXYZ(i, r * Math.cos(i * 7.1) + 0.33 * Math.sin(i + t), y, r * Math.sin(i * 7.1))
    }
    pos.needsUpdate = true
  }
}
