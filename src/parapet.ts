import * as T from 'three'
import { size } from './optics'
import { box, half, mat, mesh, pi } from './shapes'
import { glacierGlass, icicleBank } from './icefall'
import { noise } from './crucible'

export function passMaterials(slate: T.Texture, snow: T.Texture) {
  slate.wrapS = slate.wrapT = snow.wrapS = snow.wrapT = T.RepeatWrapping
  const stone = mat(0xb9c3ce, 0.08, 0.83, { map: slate, bumpMap: slate, bumpScale: 0.021 })
  const snowcap = mat(0xf0f7ff, 0, 0.92, { map: snow, bumpMap: snow, bumpScale: 0.012 })
  const coping = mat(0xf5dfb3, 0.18, 0.52, { map: slate, bumpMap: slate, bumpScale: 0.012 })
  const silver = mat(0xffe6bc, 0.61, 0.31)
  const gilt = mat(0xffce80, 0.29, 0.37, { map: slate, bumpMap: slate, bumpScale: 0.003, flatShading: true })
  const cobalt = mat(0x3162b6, 0.22, 0.37, { map: slate, bumpMap: slate, bumpScale: 0.003 })
  // Keep the small relief legible on the two faces turned away from the sun.
  gilt.color.multiplyScalar(1.85)
  cobalt.color.multiplyScalar(1.45)
  const glass = glacierGlass()
  for (const m of [stone, coping, snowcap, cobalt, gilt]) {
    m.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 wall;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        wall=position;
        vec3 axis=abs(normal);
        vec2 face=axis.y>.68?position.xz:vec2(axis.x>axis.z?position.z:position.x,position.y);
        vMapUv=face*.54+.5;
        vBumpMapUv=vMapUv;
      `,
        )
      shader.fragmentShader =
        'varying vec3 wall;\n' +
        noise +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        float fleck=grain(wall*104.);
        float blot=grain(wall*6.);
        float patina=.77+.35*blot+.24*fleck;
        float occlusion=.76+.24*smoothstep(-.46,-.2,wall.y);
        outgoingLight*=patina*occlusion;
        #include <opaque_fragment>
      `,
        )
    }
  }
  return { stone, snowcap, coping, silver, glass, cobalt, gilt }
}
type Materials = ReturnType<typeof passMaterials>

// The stone ledge rounds over both its top and its underside. Varying the
// cross section along the edge leaves wind-scoured patches between drifts.
function drift(
  parent: T.Group,
  snow: T.Material,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  seed: number,
) {
  const steps = Math.ceil(width * 24)
  const rows = 12
  const geo = new T.PlaneGeometry(1, 1, steps, rows)
  const pos = geo.attributes.position
  for (let i = 0; i <= steps; i++) {
    const f = i / steps,
      u = (f - 0.5) * width
    const d =
      0.71 +
      0.27 * Math.sin(u * 4 + seed) +
      0.19 * Math.sin(u * 9.3 + seed * 3) +
      0.13 * Math.sin(u * 27.6 + seed)
    const taper = Math.min(1, Math.sin(f * pi) * Math.max(1.1, width * 2.4))
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows) * 2 * pi
      const noise = 1 + 0.079 * Math.sin(a * 3 + u * 21 + seed) + 0.042 * Math.cos(a * 5 - u * 43)
      pos.setXYZ(
        i + j * (steps + 1),
        u,
        Math.cos(a) * height * d * noise * taper,
        Math.sin(a) * depth * (0.28 + 0.72 * d) * noise * taper,
      )
    }
  }
  geo.computeVertexNormals()
  mesh(parent, geo, snow, x, y, z)
}

function stonework(side: T.Group, m: Materials) {
  box(side, m.stone, size + 0.8, 0.235, 0.47, 0, -0.21, half + 0.206)
  box(side, m.coping, size + 0.82, 0.064, 0.061, 0, -0.19, half + 0.42)
  box(side, m.coping, size + 0.86, 0.076, 0.099, 0, -0.342, half + 0.407)
  for (let i = 0; i <= size * 2; i++) {
    box(side, m.stone, 0.482, 0.127, 0.09, i * 0.5 - half, -0.244, half + 0.412, 0.009)
  }
}

export function parapet(side: T.Group, m: Materials, index: number, arches: boolean) {
  if (!arches) stonework(side, m)
  const ledge = arches ? -0.466 : -0.268
  drift(side, m.snowcap, 0, ledge, half + 0.454, size + 0.57, 0.094, arches ? 0.041 : 0.073, index * 3.73)
  for (let i = 0; i < size; i++) {
    const n = index * 29 + i * 13.34
    const x = i - half + 0.39 + 0.25 * Math.cos(n)
    drift(
      side,
      m.snowcap,
      x,
      0.019,
      half + 0.435,
      0.76 + 0.46 * Math.sin(n),
      0.076,
      0.037 + 0.016 * Math.cos(n * 4),
      n,
    )
    drift(
      side, m.snowcap, x, ledge + 0.016, half + 0.461,
      0.71 + 0.28 * Math.cos(n * 11), 0.116, arches ? 0.052 : 0.083, n * 23,
    )
  }
  mesh(side, icicleBank(size + 0.38, 1547 + index * 731), m.glass, 0, ledge + 0.268, half)
  for (const sign of [-1, 1]) {
    drift(side, m.snowcap, (half - 0.39) * sign, 0.023, half + 0.453, 0.94, 0.085, 0.051, sign * 31 + index)
  }
}
