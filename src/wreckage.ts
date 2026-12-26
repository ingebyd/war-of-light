import * as T from 'three'
import { variation } from './fracture.ts'
import { noise } from './crucible.ts'
import type { ArmyRace } from './armyRaces'
import type { Unit } from './match'

const tau = 2 * Math.PI

// Stamp the burn and the contact shadows onto a single small, mipmapped decal.
// Texture rows run towards +Z on the board.
function scorch() {
  const n = 128
  const pixels = new Uint8Array(n * n * 4)
  function stamp(x: number, z: number, a: number, w: number, h: number, alpha: number) {
    const s = Math.sin(a),
      c = Math.cos(a)
    const r = Math.ceil(Math.max(w, h) * n)
    const cx = (x + 0.5) * n,
      cy = (z + 0.5) * n
    for (let j = Math.max(0, Math.floor(cy) - r); j <= Math.min(n - 1, cy + r); j++) {
      for (let i = Math.max(0, Math.floor(cx) - r); i <= Math.min(n - 1, cx + r); i++) {
        const dx = (i + 0.5 - cx) / n,
          dz = (j + 0.5 - cy) / n
        const d = ((dx * c + dz * s) / w) ** 2 + ((dz * c - dx * s) / h) ** 2
        if (d >= 1) continue
        const k = 4 * (j * n + i)
        pixels[k] = 17
        pixels[k + 1] = 12
        pixels[k + 2] = 10
        pixels[k + 3] += (255 - pixels[k + 3]) * alpha * (1 - d) ** 2
      }
    }
  }
  const map = new T.DataTexture(pixels, n, n)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const uv = plane.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
  return { stamp, pixels, mesh: new T.Mesh(plane, material) }
}

// Surface codes are carried per face so one draw covers slag, torn edges,
// enamel, wood and the sky reflected in freshly fractured silver glass.
const slag = 0,
  plate = 1,
  edge = 2,
  glass = 3,
  timber = 4
function finish() {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    metalness: 0.32,
    roughness: 0.68,
  })
  material.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 shardPoint; varying float surface;\n'
    shader.vertexShader =
      shared +
      'attribute float finishId;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nshardPoint=position;surface=finishId;',
      )
    shader.fragmentShader =
      shared +
      noise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      float fine = 1. - smoothstep(.002,.012,length(fwidth(shardPoint)));
      float pitting = grain(shardPoint*83.);
      float grit = mix(.5,grain(shardPoint*340.),fine);
      float scale = grain(shardPoint*29.)*.6 + pitting*.4;
      if (surface < 1.5 || surface > 3.5) {
        diffuseColor.rgb *= (.29 + 1.2*scale) * (.43 + grit) * (.62 + smoothstep(.0,.045,shardPoint.y)*.5);
        if (surface > .5 && surface < 1.5) {
          float chip = smoothstep(.61,.71,.45*pitting+.55*grit);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.21,.17,.13),chip);
        }
      }
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      if (surface > 2.5 && surface < 3.5) {
        vec3 ray = reflect(-normalize(vViewPosition),normal);
        float shine = smoothstep(.71,.95,sin(ray.x*10.+ray.y*7.));
        outgoingLight = diffuseColor.rgb*(.34+.5*ray.y*ray.y)+vec3(.42,.55,.66)*shine;
      }
      #include <opaque_fragment>
    `,
        )
  }
  return material
}

export function wreckage(
  seed: string,
  role: Unit['role'],
  race: ArmyRace,
  color: ArmyRace,
  incoming: T.Vector3,
  wood = race === 'elf',
) {
  const random = variation(seed)
  const between = (a: number, b: number) => a + (b - a) * random()
  const undead = race === 'undead'
  const mirror = role === 'mirror'
  const paint = undead ? (color === 'human' ? 0x566fcc : 0x934abb) : color === 'human' ? 0x214e7d : 0x922e17
  const exposed = undead ? 0xcdb58b : wood ? 0x996137 : race === 'orc' ? 0x996439 : 0x85888a
  const debris = undead ? [0x282331, 0x403647, 0x775634]
    : wood ? [0x271c13, 0x4a2b19, 0x57331c] : [0x282426, 0x484346, 0x423329]
  const angle = Math.atan2(incoming.z, incoming.x)
  const { stamp, pixels, mesh: soot } = scorch()
  const positions: number[] = [],
    colors: number[] = [],
    surfaces: number[] = []
  const tint = new T.Color()
  type V = T.Vector3
  function triangle(a: V, b: V, c: V, hex: number, type: number, light = 1) {
    tint.setHex(hex).multiplyScalar(light)
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z)
      colors.push(tint.r, tint.g, tint.b)
      surfaces.push(type)
    }
  }
  function strip(a: V, b: V, c: V, d: V, hex: number, type: number, light = 1) {
    triangle(a, b, c, hex, type, light)
    triangle(a, c, d, hex, type, light)
  }
  // The same incoming vector rotates the ejecta, scorch streaks and contact shadows.
  function scatter(r: number) {
    const a = between(0, tau)
    const x = r * (Math.cos(a) * 0.82 + 0.18),
      z = r * Math.sin(a) * 0.83
    return [x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle)]
  }
  stamp(0, 0, angle, 0.43, 0.33, 0.68)
  for (let i = 0; i < 150; i++) {
    const [x, z] = scatter(0.42 * Math.sqrt(random()))
    const r = 0.01 + 0.13 * random() ** 4
    stamp(
      x,
      z,
      Math.atan2(z, x),
      Math.min(r, 0.49 - Math.hypot(x, z)),
      r * between(0.12, 0.65),
      between(0.17, 0.58),
    )
  }

  // Irregular radial hulls with a sheared rim, exposed lip and buckled top.
  function chip(
    x: number,
    z: number,
    a: number,
    w: number,
    h: number,
    thickness: number,
    hex: number,
    type: number,
  ) {
    const crystal = type === glass
    const n = crystal ? 3 + Math.floor(random() * 2) : 5 + Math.floor(random() * 4)
    const bend = between(0.15, 0.8) * thickness
    const c = Math.cos(a),
      s = Math.sin(a)
    const center = new T.Vector3(x, 0, z)
    const rim: T.Vector3[] = [],
      lip: T.Vector3[] = [],
      foot: T.Vector3[] = []
    for (let i = 0; i < n; i++) {
      const t = ((i + between(-0.21, 0.21)) * tau) / n
      const dx = w * Math.cos(t) * between(0.64, 1),
        dz = h * Math.sin(t) * between(0.58, 1)
      const p = new T.Vector3(x + dx * c - dz * s, 0, z + dx * s + dz * c)
      foot.push(p)
      const y = thickness + (bend * dx) / w + (crystal ? 0 : between(0, 0.51) * thickness)
      rim.push(p.clone().setY(y * 0.8))
      lip.push(
        p
          .clone()
          .lerp(center, crystal ? 0.04 : 0.065)
          .setY(y),
      )
    }
    center.y = crystal ? thickness : thickness * between(0.86, 1.28)
    const raw = crystal ? 0xbdd7de : type === timber ? 0x925c31 : type === slag ? hex : 0x918879
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      triangle(center, lip[j], lip[i], hex, type, crystal ? 1 : between(0.62, 1.16))
      strip(lip[i], lip[j], rim[j], rim[i], raw, edge, between(0.4, 1.2))
      strip(rim[i], rim[j], foot[j], foot[i], hex, slag, 0.48)
    }
    stamp(x, z, a, w * 1.51, h * 1.75, 0.92)
  }

  // Broken section of the mirror bezel or a bent reinforcement strap.
  if ((!wood && !undead) || mirror) {
    const [x, z] = scatter(0.12)
    const start = angle + between(0, tau)
    const span = mirror ? between(1.5, 2.7) : between(0.74, 1.6)
    const radius = between(0.124, 0.205)
    const width = wood ? 0.012 : between(0.022, 0.04)
    const rimColor = undead ? 0xa4793f : wood ? 0xba8834 : race === 'orc' ? 0x86502b : 0x78818b
    function section(t: number) {
      const a = start + span * t
      const r = radius + 0.01 * Math.sin(t * 8)
      const y = 0.017 + 0.033 * t * t + 0.005 * Math.sin(t * 12)
      const point = (d: number, h: number) => new T.Vector3(x + Math.cos(a) * d, h, z + Math.sin(a) * d)
      return [
        point(r, 0),
        point(r, y),
        point(r - width * 0.16, y + 0.004),
        point(r - width, y),
        point(r - width, 0),
      ]
    }
    let prior = section(0)
    strip(prior[0], prior[1], prior[3], prior[4], exposed, plate)
    for (let i = 1; i <= 14; i++) {
      const next = section(i / 14)
      for (let j = 0; j < 4; j++)
        strip(
          prior[j],
          prior[j + 1],
          next[j + 1],
          next[j],
          j === 1 ? 0xd7c4a3 : rimColor,
          j === 1 ? edge : plate,
          j === 2 ? 1 : 0.55,
        )
      stamp(next[2].x, next[2].z, 0, 0.073, 0.073, 0.48)
      prior = next
    }
    strip(prior[0], prior[1], prior[3], prior[4], exposed, plate)
  }
  const count = role === 'core' ? 20 : role === 'shield' ? 13 : 9
  for (let i = 0; i < count + 35; i++) {
    const large = i < count
    const w = large ? between(0.055, 0.134) : between(0.008, 0.041)
    const [x, z] = scatter(Math.sqrt(random()) * (0.46 - w))
    const metal = large && !wood
    const hex = metal && i % 3 === 0 ? paint : i % 7 === 0 ? exposed : debris[i % 3]
    chip(
      x,
      z,
      angle + between(-1.45, 1.45),
      w,
      w * between(0.15, wood ? 0.32 : 0.71),
      w * between(0.09, metal ? 0.22 : 0.38),
      hex,
      wood ? timber : metal ? plate : slag,
    )
  }
  if (mirror && !undead)
    for (let i = 0; i < 14; i++) {
      const w = between(0.017, 0.087)
      const [x, z] = scatter(Math.sqrt(random()) * (0.47 - w))
      chip(x, z, angle + between(0, tau), w, w * between(0.17, 0.63), between(0.003, 0.011), 0x859eac, glass)
    }

  // A lost bearing and fasteners. Orc pinions have chipped, uneven teeth.
  if (undead) {
    // Splintered phalanges and pieces of the seal, without glass or machinery.
    for (let i = 0; i < 9; i++) {
      const [x, z] = scatter(between(0.08, 0.3))
      const a = angle + between(-1.4, 1.4)
      const length = between(0.055, 0.112)
      chip(x, z, a, length, 0.014, 0.022, exposed, slag)
      chip(x + length * Math.cos(a), z + length * Math.sin(a), a, 0.022, 0.021, 0.029, exposed, slag)
    }
  } else if (!wood) {
    for (let i = 0; i < 5; i++) {
      const [x, z] = scatter(i ? between(0.21, 0.38) : 0.16)
      const radius = i ? between(0.016, 0.032) : between(0.053, 0.083)
      const cog = !i && race === 'orc'
      const steps = i ? 6 : cog ? 40 : 18
      const offset = angle + random() * tau
      const metal = i % 2 ? 0x5f5750 : exposed
      const slope = between(-0.19, 0.19)
      function ring(j: number) {
        const a = offset + (j * tau) / steps
        const outer = cog && (j % 4 < 2 || j < 7) ? 0.74 : 1
        const point = (r: number, h: number) =>
          new T.Vector3(
            x + radius * r * Math.cos(a),
            radius * h * (1 + slope * Math.sin(a - offset)),
            z + radius * r * Math.sin(a),
          )
        return [
          point(outer, 0),
          point(outer, 0.42),
          point(outer - 0.07, 0.5),
          point(0.52, 0.5),
          point(0.46, 0.39),
          point(0.46, 0),
        ]
      }
      let prev = ring(0)
      for (let j = 1; j <= steps; j++) {
        const next = ring(j)
        for (let k = 0; k < 5; k++) {
          const bevel = k === 1 || k === 3
          strip(
            prev[k],
            next[k],
            next[k + 1],
            prev[k + 1],
            bevel ? 0xb3aa99 : metal,
            bevel ? edge : plate,
            k === 0 || k === 4 ? 0.44 : 1,
          )
        }
        prev = next
      }
      stamp(x, z, 0, radius * 1.65, radius * 1.65, 0.92)
    }
  } else {
    for (let i = 0; i < 19; i++) {
      const [x, z] = scatter(between(0.08, 0.31))
      chip(
        x,
        z,
        angle + between(-0.48, 0.48),
        between(0.044, 0.123),
        between(0.003, 0.009),
        between(0.005, 0.015),
        i % 3 ? 0x4c2c17 : 0xaa743a,
        timber,
      )
    }
  }
  // Fine soot and metal filings break up the soft contact patches.
  for (let i = 3; i < pixels.length; i += 4) {
    pixels[i] = Math.min(255, pixels[i] * between(0.74, 1.21))
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('finishId', new T.Float32BufferAttribute(surfaces, 1))
  geometry.computeVertexNormals()
  const rubble = new T.Mesh(geometry, finish())
  rubble.castShadow = rubble.receiveShadow = true
  const root = new T.Group()
  root.add(soot, rubble)
  return {
    root,
    rubble,
    dispose() {
      root.removeFromParent()
      soot.material.map?.dispose()
      soot.material.dispose()
      soot.geometry.dispose()
      rubble.material.dispose()
      geometry.dispose()
    },
  }
}
