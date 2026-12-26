import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { size } from './optics'
import { mat, mesh, pi, world } from './shapes'

const smooth = T.MathUtils.smoothstep
const segments = 24
const width = 0.967

// A small, filtered copy of the painted snow locates rock seams at mesh resolution.
function sampleGround(texture: T.Texture<HTMLImageElement>) {
  const canvas = document.createElement('canvas')
  const n = 192
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(texture.image, 0, 0, n, n)
  const pixels = ctx.getImageData(0, 0, n, n).data
  return (u: number, v: number) => pixels[4 * (Math.floor(u * n) + Math.floor((1 - v) * n) * n)] / 255
}

// Split slate with a steep, fractured face and an uneven cap of snow.
function crag(x: number, z: number, height: number, random: () => number) {
  const rock = new T.CylinderGeometry(0.7, 1, 1, 5, 2, false, random() * pi)
  const pos = rock.attributes.position
  const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const slope = random() * 0.42
  const tone = 0.07 + random() * 0.13
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i),
      b = pos.getZ(i),
      h = pos.getY(i) + 0.5
    const y = h * (1 + a * slope + b * 0.14)
    pos.setXYZ(i, (a * 0.61 + 0.39 * h) * height, y * height, b * height * 0.48)
    const cap = smooth(y, 0.71, 1.04)
    const c = tone + (0.96 - tone) * cap
    tint.setXYZ(i, c, c * 0.98, c)
  }
  rock.setAttribute('color', tint)
  rock.rotateY(0.44 + (random() - 0.5) * 0.44)
  rock.translate(x, -0.004, z)
  return rock
}

export function snowField(scene: T.Scene, texture: T.Texture<HTMLImageElement>, slate: T.Texture) {
  const sample = sampleGround(texture)
  const tiles: T.BufferGeometry[] = []
  const rocks: T.BufferGeometry[] = []
  // Independent seed so every viewer gets the same terrain, even after an arena remount.
  let seed = 17953
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const center = world([col, row])
      const tile = new T.PlaneGeometry(width, width, segments, segments).rotateX(-pi / 2)
      const pos = tile.attributes.position
      const uv = tile.attributes.uv
      const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
      const span = 0.38 + random() * 0.19
      const u0 = random() * (1 - span),
        v0 = random() * (1 - span)
      const turn = (Math.floor(random() * 4) * pi) / 2
      const shade = 0.72 + 0.14 * random()
      const outer = col === 0 || row === 0 || col === size - 1 || row === size - 1
      const seams: number[] = []
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          z = pos.getZ(i)
        const u = u0 + span * uv.getX(i),
          v = v0 + span * uv.getY(i)
        uv.setXY(i, u, v)
        const snow = sample(u, v)
        const edge = smooth(Math.max(Math.abs(x), Math.abs(z)), 0.42, 0.485)
        const drift = smooth(Math.hypot(x, z), 0.26, 0.47)
        const stone = 1 - smooth(snow, 0.42, 0.69)
        const relief = 0.004 + 0.004 * (snow - 0.6) + drift * (outer ? 0.006 : 0.002) * stone
        pos.setY(i, relief * (1 - edge) - 0.004 * edge)
        const c = shade * (1 - 0.4 * edge)
        tint.setXYZ(i, c, c, c)
        if (outer && snow < 0.51 && drift > 0.75 && Math.max(Math.abs(x), Math.abs(z)) < 0.41) seams.push(i)
      }
      tile.setAttribute('color', tint)
      tile.computeVertexNormals()
      // Keep the central footprint clear and build ledges only where the painting exposes slate.
      const ledges: number[] = []
      for (let j = 0; j < 16 && seams.length && ledges.length < 1; j++) {
        const i = seams[Math.floor(random() * seams.length)]
        const x = pos.getX(i),
          z = pos.getZ(i)
        if (ledges.some((k) => Math.hypot(pos.getX(k) - x, pos.getZ(k) - z) < 0.29)) continue
        ledges.push(i)
        for (let n = -2; n <= 2; n++) {
          const dx = 0.036 * n
          const rx = x + dx,
            rz = z - dx * 0.6 + (random() - 0.5) * 0.024
          if (Math.max(Math.abs(rx), Math.abs(rz)) > 0.418) continue
          const h = (0.029 + random() * 0.015) * (1 - Math.abs(n) * 0.21)
          const rock = crag(rx, rz, h, random)
          const coords = rock.attributes.uv
          for (let k = 0; k < coords.count; k++) {
            coords.setXY(k, 0.62 + coords.getX(k) * 0.06, 0.74 + coords.getY(k) * 0.075)
          }
          rocks.push(rock.rotateY(turn).translate(center.x, 0, center.z))
        }
      }
      tiles.push(tile.rotateY(turn).translate(center.x, 0, center.z))
    }
  }

  // Keep the surface indexed and batch the entire board into two draws.
  const params = { map: texture, bumpMap: texture, bumpScale: 0.008, vertexColors: true }
  const flagstone = mat(0xffffff, 0.04, 0.72, { ...params, map: slate, bumpMap: slate, bumpScale: 0.009 })
  // Wind polishes the centre. Snow sticks in the seams, especially where
  // the outer stones meet the raised trim. Both maps share per-tile UVs.
  flagstone.onBeforeCompile = (shader) => {
    shader.uniforms.snowMap = { value: texture }
    shader.uniforms.halfSize = { value: size / 2 }
    shader.vertexShader =
      'varying vec2 board;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      board=position.xz;`,
      )
    shader.fragmentShader =
      'uniform sampler2D snowMap; uniform float halfSize; varying vec2 board;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      vec3 powder=texture2D(snowMap,vMapUv).rgb;
      vec2 tile=abs(fract(board)-.5);
      float edge=smoothstep(.23,.49,max(tile.x,tile.y));
      float outside=smoothstep(halfSize-.62,halfSize,max(abs(board.x),abs(board.y)));
      float accumulation=smoothstep(.36,.82,powder.r+.33*outside+.1*edge);
      diffuseColor.rgb=mix(diffuseColor.rgb,powder,accumulation*(.027+.115*edge+.64*outside));
    `,
      )
  }
  mesh(scene, mergeGeometries(tiles), flagstone)
  if (rocks.length)
    mesh(scene, mergeGeometries(rocks), mat(0xffffff, 0.04, 0.85, { ...params, flatShading: true }))
}
