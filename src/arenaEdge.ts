import * as T from 'three'
import { noise } from './crucible'
import { bake, group, half, mat, mesh, pi } from './shapes'

// Small patches of porous clinker or moss. The split between the two materials
// lies in the cracks: glowing seams in slag, darker damp crevices in moss.
function crust(foundry: boolean) {
  const material = mat(0xffffff, foundry ? 0.17 : 0.01, 0.87, { vertexColors: true })
  material.customProgramCacheKey = () => (foundry ? 'clinker' : 'lichen')
  material.onBeforeCompile = (s) => {
    const pre = 'varying vec3 ridgeP;\n'
    s.vertexShader =
      pre + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nridgeP=position;')
    s.fragmentShader =
      pre +
      noise +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 p=ridgeP;
      float grit=grain(p*258.);
      float grainSize=grain(p*72.);
      float coal=grain(p*23.+2.*grainSize);
      float v=.52*coal+.3*grainSize+.18*grit;
      outgoingLight*=.22+1.75*smoothstep(.25,.79,v);
      ${
        foundry
          ? `
        float vein=1.-smoothstep(.003,.052,abs(coal-.42));
        float heat=grain(p*6.+7.);
        float burn=max(.84*vein,smoothstep(.54,.77,v))*smoothstep(.36,.69,heat);
        outgoingLight+=vec3(1.,.056,.002)*burn*1.72+vec3(1.,.37,.019)*pow(burn,3.);
      `
          : `
        outgoingLight+=vec3(.19,.22,.014)*smoothstep(.63,.89,grit)*smoothstep(.34,.68,coal);
      `
      }
      #include <opaque_fragment>
    `,
      )
  }
  return material
}

// A leaf consists of two folded halves flanking a fine central vein.
// Bake the whole fringe, including the hanging sprigs, in a single indexed mesh.
function foliage(root: T.Group, rand: () => number) {
  const vertices: number[] = [],
    uv: number[] = [],
    colours: number[] = [],
    indices: number[] = []
  const palette = [0x7a9937, 0x435f18, 0x687e23, 0x96ac37, 0x405918, 0x9dac42]
  const yAxis = new T.Vector3(0, 1, 0)
  function leaf(p: T.Vector3, dir: T.Vector3, w: number, hue: number) {
    const axis = dir.clone().normalize()
    const lateral = new T.Vector3(0, 0, 1)
      .cross(axis)
      .normalize()
      .applyAxisAngle(axis, rand() * 0.97 - 0.48)
    const normal = axis.clone().cross(lateral)
    const start = vertices.length / 3
    const color = new T.Color(hue)
    const bias = rand() - 0.5
    for (let i = 0; i < 4; i++) {
      const t = [0, 0.3, 0.66, 1][i],
        span = w * [0.035, 1, 0.73, 0.004][i]
      for (let j = 0; j < 3; j++) {
        const point = p
          .clone()
          .addScaledVector(dir, t)
          .addScaledVector(lateral, span * (j - 1 + bias * t))
          .addScaledVector(normal, w * (Math.sin(pi * t) * (j === 1 ? 0.77 : 0.29) - 0.53 * t * t))
        vertices.push(...point.toArray())
        uv.push(j - 1, t)
        const k = (0.42 + t * 0.68) * [0.71, 1.52, 0.98][j]
        colours.push(color.r * k, color.g * k, color.b * k)
        if (i > 0 && j > 0) {
          const a = start + i * 3 + j
          indices.push(a - 4, a - 1, a, a - 4, a, a - 3)
        }
      }
    }
  }
  return {
    grow(x: number, y: number, z: number, length: number) {
      const angle = rand() * pi * 2
      for (let j = 0; j < 6; j++) {
        const a = angle + j * 2.4
        leaf(
          new T.Vector3(x, y, z - 0.09),
          new T.Vector3(0.129 * Math.cos(a), 0.02 + rand() * 0.113, 0.135 * Math.sin(a)),
          0.017 + rand() * 0.017,
          palette[j],
        )
      }
      if (length < 0.13) return
      const bend = rand() - 0.5
      const count = Math.ceil(length * 20)
      const point = (t: number) =>
        new T.Vector3(
          x + length * t * bend + 0.028 * Math.sin(t * 5 + angle),
          y - t * length,
          z + 0.056 * Math.sin(t * 3) + 0.037 * t - 0.12 * Math.exp(-t * 12),
        )
      const stem = new T.TubeGeometry(
        new T.CatmullRomCurve3([point(0), point(0.35), point(0.68), point(1)]),
        9,
        0.005,
        4,
      )
      mesh(root, stem, stemMat)
      for (let j = 0; j < count; j++) {
        const d = j % 2 ? 1 : -1
        const t = j / count
        const h = 0.125 * (1 - 0.61 * t) * (0.75 + rand() * 0.52)
        const tilt = new T.Vector3(d * h, -h * (0.24 + t * 0.82), 0.012).applyAxisAngle(
          yAxis,
          (rand() - 0.5) * 0.8,
        )
        leaf(point(t), tilt, h * (0.15 + rand() * 0.18), palette[Math.floor(rand() * palette.length)])
      }
    },
    finish() {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geometry.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      const leaf = mat(0xffffff, 0, 0.74, { vertexColors: true, side: T.DoubleSide })
      leaf.onBeforeCompile = (s) => {
        const pre = 'varying vec2 leafUV;\n'
        s.vertexShader =
          pre + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nleafUV=uv;')
        s.fragmentShader =
          pre +
          s.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          float d=abs(leafUV.x);
          float vein=1.-smoothstep(.01,.075,d);
          float lines=pow(max(0.,cos(leafUV.y*41.-d*5.)),12.);
          outgoingLight+=vec3(.18,.2,.018)*(.61*vein+.29*lines*(1.-d)+.38*smoothstep(.81,1.,d));
          #include <opaque_fragment>
        `,
          )
      }
      mesh(root, geometry, leaf)
    },
  }
}
const stemMat = mat(0x48501e, 0, 0.83)

export function dressEdge(scene: T.Scene, foundry: boolean) {
  let seed = foundry ? 10991 : 21583
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const bank = crust(foundry)
  const root = group(scene)
  const shades = foundry ? [0x302923, 0x201b1b, 0x473731, 0x66524a] : [0x4c651e, 0x72942b, 0x304311, 0x577320]
  for (let side = 0; side < 4; side++) {
    const row = group(root)
    row.rotation.y = (side * pi) / 2
    const trim = group(row, 0, 0, half + 0.4)
    const ivy = foundry ? undefined : foliage(trim, rand)
    for (let x = -half + 0.25; x < half - 0.25;) {
      const width = 0.28 + rand() ** 2 * 1.64
      const end = Math.min(x + width, half - 0.23)
      const height = 0.048 + rand() * 0.074
      const bed = new T.PlaneGeometry(1, 1, Math.ceil(width * 26), 10)
      const surface = bed.attributes.position
      const shade = new T.BufferAttribute(new Float32Array(surface.count * 3), 3)
      const base = new T.Color(shades[2])
      for (let k = 0; k < surface.count; k++) {
        const t = surface.getX(k) + 0.5
        const a = surface.getY(k) * pi * 2
        const bulk = Math.min(1, Math.sin(t * pi) * 4) * (0.68 + 0.13 * Math.sin(27 * t) + 0.31 * rand())
        const l = 0.68 + 0.34 * Math.cos(a)
        surface.setXYZ(
          k,
          t * (end - x),
          0.021 + height * 0.7 * Math.cos(a) * bulk,
          0.006 + (0.125 * bulk + 0.043) * Math.sin(a),
        )
        shade.setXYZ(k, base.r * l, base.g * l, base.b * l)
      }
      bed.setAttribute('color', shade)
      bed.computeVertexNormals()
      mesh(trim, bed, bank, x)
      for (let i = 0; i < width * 29; i++) {
        const t = rand()
        const r = (0.29 + 0.71 * Math.sin(pi * t)) * (0.22 + rand() * 0.84)
        const geo = new T.IcosahedronGeometry(1, foundry ? 0 : 1)
        const pos = geo.attributes.position
        const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
        const c = new T.Color(shades[Math.floor(rand() * shades.length)])
        for (let k = 0; k < pos.count; k++) {
          const a = pos.getX(k),
            b = pos.getY(k),
            v = pos.getZ(k)
          const irregular = 1 + 0.19 * Math.sin(13 * a + 18 * b + 7 * v + i)
          const l = (0.54 + 0.5 * b + 0.14 * v) * irregular
          pos.setXYZ(k, a * r * 0.16 * irregular, b * height * r * irregular, v * r * 0.106 * irregular)
          tint.setXYZ(k, c.r * l, c.g * l, c.b * l)
        }
        geo.setAttribute('color', tint)
        geo.computeVertexNormals()
        mesh(trim, geo, bank, x + (end - x) * t, 0.018 + r * 0.022, -0.039 + rand() * 0.103)
      }
      if (ivy)
        for (let i = 0; i < width * 4; i++) {
          const u = x + (end - x) * rand()
          ivy.grow(u, height * 0.52, 0.14, Math.abs(u) < 0.53 ? 0.09 : 0.13 + rand() ** 2 * 0.53)
        }
      x = end + 0.045 + rand() ** 2 * 0.51
    }
    ivy?.finish()
  }
  bake(root)
}
