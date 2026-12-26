import * as T from 'three'

const smooth = T.MathUtils.smoothstep

// Keep the original bark, glass and sap shaders. Only the moving tree or its
// fragments get a temporary cut surface, never the other copies of the GLB.
export function seasonalSkin(root: T.Group) {
  const edge = { value: new T.Vector3(2, 0, 0) }
  const copies = new Map<T.Material, T.Material>()
  const restore: (() => void)[] = []
  function shade(original: T.Material) {
    // Glass splinters keep their blue highlights even as the frame chars.
    if (original.userData.fragment) return original
    const cached = copies.get(original)
    if (cached) return cached
    const mat = original.clone()
    if (original.defines) mat.defines = { ...original.defines }
    if (mat instanceof T.ShaderMaterial && original instanceof T.ShaderMaterial)
      mat.uniforms = original.uniforms
    mat.customProgramCacheKey = () => original.customProgramCacheKey() + '-season'
    mat.onBeforeCompile = (shader, renderer) => {
      original.onBeforeCompile(shader, renderer)
      shader.uniforms.season = edge
      const varying = 'varying vec3 seasonPoint;\n'
      shader.vertexShader =
        varying +
        shader.vertexShader.replace(
          /void\s+main\s*\(\s*\)\s*\{/,
          `
        void main() {
          seasonPoint = (modelMatrix * vec4(position,1.)).xyz;
      `,
        )
      shader.fragmentShader =
        varying +
        'uniform vec3 season;\n' +
        shader.fragmentShader.replace(
          /}\s*$/,
          `
        vec3 pSeason = seasonPoint;
        float curlSeason = sin(pSeason.x*19. + pSeason.z*24.) + cos(pSeason.z*30. - pSeason.y*14.);
        float cutSeason = season.x - pSeason.y + 0.037*curlSeason
          + 0.018*sin(pSeason.x*74. + pSeason.z*52. + 2.*curlSeason);
        if (cutSeason < 0.) discard;
        float lightSeason = dot(gl_FragColor.rgb, vec3(.29,.57,.14));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.,.58,.2)*lightSeason, season.y);
        gl_FragColor.rgb *= 1. - season.z*.81;
        vec3 tintSeason = mix(vec3(.72,1.,.21),vec3(1.,.46,.035),max(season.y,season.z));
        gl_FragColor.rgb += tintSeason * (.95*exp(-cutSeason*64.) + .24*exp(-cutSeason*11.));
      }
      `,
        )
    }
    copies.set(original, mat)
    return mat
  }
  root.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const material = part.material
    const cast = part.castShadow
    part.material = Array.isArray(material) ? material.map(shade) : shade(material)
    part.castShadow = false
    restore.push(() => {
      part.material = material
      part.castShadow = cast
    })
  })
  return {
    edge: edge.value,
    dispose() {
      for (const reset of restore) reset()
      for (const mat of copies.values()) mat.dispose()
    },
  }
}

function seedFlight(scene: T.Scene, map: T.Texture, model: T.Group, destination: T.Vector3, swap: boolean) {
  const from = model.position.clone()
  const to = destination.clone()
  const lateral = to
    .clone()
    .sub(from)
    .normalize()
    .cross(new T.Vector3(0, 1, 0))
  const scale = model.scale.clone()
  const height = new T.Box3().setFromObject(model, true).max.y + 0.14
  const skin = seasonalSkin(model)
  const fx = new T.Group()
  scene.add(fx)
  const seed = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: 0xffe464,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  const heart = new T.Mesh(new T.OctahedronGeometry(0.029), new T.MeshBasicMaterial({ color: 0xfff9bb }))
  heart.scale.set(0.72, 1.6, 0.72)
  fx.add(seed, heart)
  fx.visible = false
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 1, 0, -0.46, 0.12, 0, 0, -1, 0, 0.46, 0.12, 0, 0, 0, 0.23], 3),
  )
  geometry.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4])
  geometry.computeVertexNormals()
  const leaves = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      roughness: 0.68,
      emissive: 0x291303,
    }),
    78,
  )
  leaves.frustumCulled = false
  fx.add(leaves)
  const leaf = new T.Object3D()
  const amber = new T.Color(0xd78521)
  const green = new T.Color(0x96d338)
  const color = new T.Color()
  function flight(p: T.Vector3, u: number) {
    const arc = Math.sin(u * Math.PI)
    p.lerpVectors(from, to, u).addScaledVector(lateral, arc * (swap ? 0.34 : 0.11))
    p.y = 0.055 + arc * 0.47
  }
  return {
    sample(t: number) {
      const growing = t >= 0.5
      const life = growing ? smooth(t, 0.57, 0.985) : 1 - smooth(t, 0.04, 0.43)
      const fall = growing ? 0 : smooth(t, 0, 0.21)
      model.visible = life > 0
      model.position.copy(growing ? to : from)
      model.scale.copy(scale)
      model.scale.y *= 0.69 + 0.31 * life
      skin.edge.set(life * (height + 0.12) - 0.12, fall, 0)
      const u = smooth(t, 0.37, 0.63)
      flight(seed.position, u)
      heart.position.copy(seed.position)
      heart.rotation.set(0, t * 17, -Math.sin(t * 6) * 0.9)
      const intensity = smooth(t, 0.24, 0.41) * (1 - smooth(t, 0.59, 0.76))
      seed.scale.setScalar(intensity * (0.42 + 0.07 * Math.sin(t * 43)))
      heart.visible = intensity > 0.25
      fx.visible = t > 0 && t < 1
      for (let i = 0; i < leaves.count; i++) {
        const a = i * 2.4
        const delay = ((i * 37) % 79) / 79
        const age = smooth(t, delay * 0.32, 0.68 + delay * 0.32)
        const transit = smooth(age, 0.26, 0.77)
        const spread = Math.sin(age * Math.PI)
        const radius = (0.33 + 0.17 * delay) * (1 - 0.78 * Math.sin(transit * Math.PI))
        flight(leaf.position, transit)
        leaf.position.x += Math.cos(a + age * 6) * radius
        leaf.position.z += Math.sin(a + age * 6) * radius
        leaf.position.y +=
          (1 - spread) * height * (0.82 - 0.5 * delay) + 0.12 * Math.sin(a + age * 5) * spread
        leaf.rotation.set(a + age * 9, age * 14, a + age * 5)
        leaf.scale.setScalar(Math.sqrt(spread) * (0.027 + 0.019 * delay))
        leaf.updateMatrix()
        leaves.setMatrixAt(i, leaf.matrix)
        leaves.setColorAt(i, color.lerpColors(amber, green, transit).multiplyScalar(0.6 + delay))
      }
      leaves.instanceMatrix.needsUpdate = true
      leaves.instanceColor!.needsUpdate = true
    },
    dispose() {
      skin.dispose()
      model.scale.copy(scale)
      model.visible = true
      fx.removeFromParent()
      leaves.dispose()
      geometry.dispose()
      leaves.material.dispose()
      heart.geometry.dispose()
      heart.material.dispose()
      seed.material.dispose()
    },
  }
}

export function groveTransfer(
  scene: T.Scene,
  map: T.Texture,
  model: T.Group,
  to: T.Vector3,
  other?: T.Group,
) {
  const flights = [seedFlight(scene, map, model, to, !!other)]
  if (other) flights.push(seedFlight(scene, map, other, model.position, true))
  return {
    seconds: other ? 3.45 : 3.1,
    sample(t: number) {
      for (const f of flights) f.sample(t)
    },
    dispose() {
      for (const f of flights) f.dispose()
    },
  }
}
