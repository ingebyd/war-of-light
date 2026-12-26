import * as T from 'three'
import { noise } from './crucible'
import { size } from './optics'
import { half, mat } from './shapes'

export function turf(map: T.Texture) {
  const material = mat(0xf1e8db, 0, 0.96, { map, vertexColors: true })
  material.onBeforeCompile = (s) => {
    const pre = 'varying vec2 ground;\n'
    s.vertexShader =
      pre + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nground=position.xz;')
    s.fragmentShader =
      pre +
      noise +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 sharp=texture2D(map,vMapUv,-.45).rgb;
      vec3 mean=texture2D(map,vMapUv,1.6).rgb;
      vec3 grass=max(sharp*.5,sharp+.48*(sharp-mean));
      // Leave a dark, narrow joint and catch the light on the exposed lip.
      vec2 cell=abs(fract(ground)-.5);
      float edge=.5-max(cell.x,cell.y);
      float rim=1.-smoothstep(.019,.029,edge);
      float growth=smoothstep(.024,.105,edge+.07*(grass.g-.15));
      grass=mix(grass,vec3(.102,.151,.062),.23);
      grass*=vec3(.83,.92,1.48)*(.42+.58*growth);
      // Damp cushions trail down the joints and gather in the four corners.
      vec2 margin=vec2(${half.toFixed(1)})-abs(ground);
      float border=min(margin.x,margin.y);
      float detail=1.-smoothstep(.004,.02,length(fwidth(ground)));
      if (border<.7) {
        vec3 p=vec3(ground,1.27);
        float patchiness=grain(p*4.7);
        float tuft=grain(p*22.);
        float tips=mix(clamp(.5+4.*(sharp.g-mean.g),0.,1.),grain(p*93.),detail);
        float corner=1.-smoothstep(.12,.68,max(margin.x,margin.y));
        float spread=.42*patchiness+.23*tuft+.11*tips+.21*corner+.13*(1.-growth);
        float cushion=smoothstep(.02,.16,spread-border)*(1.-smoothstep(.53,.7,border));
        float light=smoothstep(.19,.78,.36*tuft+.44*tips+.2*patchiness);
        vec3 moss=mix(vec3(.004,.028,.013),vec3(.22,.47,.038),light*light);
        grass=mix(grass,moss*(.42+.58*growth),cushion);
      }
      diffuseColor.rgb*=mix(grass,vec3(.255,.175,.064),rim);
    `,
      )
  }
  return material
}

// One draw call for the whole meadow. Each clump fans out in seven curved
// ribbons. Keep even the tallest tips below the move overlay at y=0.04.
export function grassTufts(root: T.Group) {
  let seed = 4351
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4
    const x = Math.cos(angle),
      z = Math.sin(angle)
    const reach = 0.009 + rand() * 0.026
    const height = 0.039 - reach * 0.37
    const start = points.length / 3
    for (const [t, side, hue] of [
      [0, -1, 0x233412],
      [0, 1, 0x263d12],
      [0.58, -0.72, 0x76a136],
      [0.58, 0.72, 0x628624],
      [1, 0, 0xc8d975],
    ]) {
      const d = 0.003 + reach * t * t
      const w = 0.0027 * side
      points.push(x * d - z * w, height * t * (1.55 - 0.55 * t) - 0.001, z * d + x * w)
      colors.push(...new T.Color(hue).toArray())
    }
    indices.push(
      start,
      start + 1,
      start + 2,
      start + 1,
      start + 3,
      start + 2,
      start + 2,
      start + 3,
      start + 4,
    )
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const clusters = 14
  const count = clusters * 4 * size * size
  const grass = new T.InstancedMesh(geo, material, count)
  const transform = new T.Object3D()
  const tint = new T.Color()
  for (let i = 0; i < count;) {
    const tile = Math.floor(i / (clusters * 4))
    const x = (tile % size) + 0.5 - size / 2
    const z = Math.floor(tile / size) + 0.5 - size / 2
    let dx = (rand() - 0.5) * 0.8,
      dz = (rand() - 0.5) * 0.8
    if (rand() < 0.7) {
      const edge = (rand() < 0.5 ? -1 : 1) * (0.33 + 0.094 * rand())
      if (rand() < 0.5) dx = edge
      else dz = edge
    }
    const h = 0.32 + 0.68 * T.MathUtils.smoothstep(Math.max(Math.abs(dx), Math.abs(dz)), 0.19, 0.44)
    const sun = 0.55 + 0.45 * rand()
    for (let j = 0; j < 4; j++) {
      transform.position.set(x + dx + 0.05 * (rand() - 0.5), 0, z + dz + 0.05 * (rand() - 0.5))
      transform.rotation.y = rand() * Math.PI * 2
      const outer = Math.max(Math.abs(x + dx), Math.abs(z + dz)) > half - 0.72
      transform.scale.set(1, h * (0.58 + 0.42 * rand()) * (outer ? 0.7 : 1), 1)
      transform.updateMatrix()
      grass.setMatrixAt(i, transform.matrix)
      grass.setColorAt(i++, tint.setRGB(sun * (0.65 + 0.45 * rand()), sun, sun))
    }
  }
  root.add(grass)
  woodlandEdge(root, rand)
}

// Moss and dew stay below the fallen leaves baked into the grove border.
function woodlandEdge(root: T.Group, rand: () => number) {
  const dome = new T.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)
  const tips = new T.BufferAttribute(new Float32Array(dome.attributes.position.count * 3), 3)
  const color = new T.Color()
  const sprout = new T.Color(0xbbdb45)
  const surface = dome.attributes.position
  for (let i = 0; i < tips.count; i++) {
    const y = surface.getY(i)
    surface.setY(i, y * (0.81 + 0.18 * Math.sin(surface.getX(i) * 13 + surface.getZ(i) * 9)))
    const hue = color.set(0x123b1d).lerp(sprout, y ** 3 * (0.25 + rand() * 0.7))
    tips.setXYZ(i, hue.r, hue.g, hue.b)
  }
  dome.computeVertexNormals()
  dome.setAttribute('color', tips)
  const moss = new T.InstancedMesh(dome, mat(0xffffff, 0, 0.92, { vertexColors: true }), 4 * size * 20)
  const water = mat(0xa3e6b4, 0, 0.12)
  water.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        vec3 eye=normalize(vViewPosition);
        vec3 reflected=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
        float sun=pow(max(0.,dot(reflected,normalize(vec3(-.7,.9,-.5)))),16.);
        float sky=smoothstep(.32,.94,reflected.y);
        float edge=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
        outgoingLight=.22*outgoingLight+vec3(.54,.84,1.)*(.54*sky+edge)+vec3(2.8,2.6,2.)*sun;
        #include <opaque_fragment>
      `,
    )
  }
  const drops = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), water, 4 * size * 6)
  const transform = new T.Object3D()
  let mossCount = 0
  let dropCount = 0
  for (let side = 0; side < 4; side++) {
    for (let cell = 0; cell < size; cell++) {
      const corner = cell === 0 || cell === size - 1
      const center = corner ? (cell === 0 ? 0.3 : 0.7) : 0.24 + 0.52 * rand()
      function place(u: number, v: number, y: number, width: number, height: number, length: number) {
        const along = cell - half + u
        const across = (side < 2 ? 1 : -1) * (half - v)
        transform.position.set(side % 2 ? across : along, y, side % 2 ? along : across)
        transform.rotation.y = rand() * 2 * Math.PI
        transform.scale.set(width, height, length)
        transform.updateMatrix()
        return transform.matrix
      }
      const density = corner ? 20 : 5 + Math.floor(12 * rand())
      for (let j = 0; j < density; j++) {
        const u = T.MathUtils.clamp(center + (rand() - 0.5) * 0.65, 0.12, 0.88)
        const v = 0.115 + rand() ** 2 * (corner ? 0.38 : 0.19)
        const radius = 0.024 + 0.055 * rand()
        const height = 0.009 + 0.01 * rand()
        moss.setMatrixAt(mossCount, place(u, v, -0.001, radius, height, radius * 0.74))
        moss.setColorAt(mossCount++, color.setRGB(0.54 + 0.52 * rand(), 0.6 + 0.53 * rand(), 0.71))
        if (j >= 6) continue
        const r = 0.007 + 0.009 * rand()
        drops.setMatrixAt(dropCount++, place(u, v, height * 0.81, r, 0.64 * r, r))
      }
    }
  }
  moss.count = mossCount
  drops.count = dropCount
  for (const batch of [moss, drops]) {
    batch.receiveShadow = true
    root.add(batch)
  }
}
