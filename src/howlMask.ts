import * as T from 'three'

// The approved "Rise" mark of the Pack Howl (Concepts/Abilities/Howl, picture 03):
// a painted wolf head climbs from behind the target, faces the camera, glows
// through the swing and fades above the piece. Only the piece itself turns.

const smooth = T.MathUtils.smootherstep

// A shallow carved relief with a projecting muzzle, so the flat painting catches light.
function relief() {
  const geometry = new T.PlaneGeometry(1, 1, 80, 80)
  const vertices = geometry.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const x = Math.abs(vertices.getX(i)), y = vertices.getY(i)
    const dome = (cx: number, cy: number, rx: number, ry: number) =>
      Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2))
    const head = .15 * dome(0, .03, .38, .43)
    const brow = .045 * dome(.135, .18, .13, .075) - .025 * dome(.14, .1, .07, .05)
    const muzzle = .13 * dome(0, -.07, .16, .14) + .075 * dome(0, -.29, .19, .13)
    vertices.setZ(i, head + brow + muzzle - .105)
  }
  return geometry
}

// Mask width per target role, measured on the armour or glass.
const widths: Record<string, number> = { shield: .48, mirror: .41, prism: .48 }

export async function howlMask(scene: T.Scene, camera: T.Camera) {
  const map = await new T.TextureLoader().loadAsync('/art/howl-mask.webp')
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const uniforms = { portrait: { value: map }, flare: { value: 0 }, opacity: { value: 0 } }
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      varying vec2 tex;
      varying float height;
      void main(){
        tex = uv;
        height = (modelMatrix * vec4(position,1.)).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D portrait;
      uniform float flare, opacity;
      varying float height;
      varying vec2 tex;
      void main(){
        vec4 color = texture2D(portrait,tex);
        vec2 p = vec2(abs(tex.x-.5),1.-tex.y);
        vec2 eye = (p - vec2(.14,.405))/vec2(.034,.022);
        float fire = exp(-dot(eye,eye));
        color.rgb += vec3(1.6,.44,.054)*flare*fire;
        // It rises out of the board: nothing below the tiles, an ember rim at the surface.
        if(height<0.) discard;
        color.rgb += vec3(1.,.17,.016)*exp(-height*18.);
        color.a *= smoothstep(0.,.085,height);
        gl_FragColor = vec4(color.rgb,color.a*opacity);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(relief(), material)
  mesh.renderOrder = 1000
  mesh.visible = false
  const heat = new T.PointLight(0xff3515, 0, 1.1)
  scene.add(mesh, heat)
  const behind = new T.Vector3()

  // Lead time before the piece starts to turn, so the mask clears its top first.
  const lead = .44

  // t counts seconds from the cast. swing is the turn progress of the piece (0..1).
  function pose(target: T.Object3D, role: string, t: number, swing: number) {
    camera.getWorldDirection(behind).setY(0).setLength(.56)
    behind.add(target.position)
    mesh.quaternion.copy(camera.quaternion)
    const u = T.MathUtils.clamp(t / 1.85, 0, 1)
    const lift = 1 - (1 - u) ** 2.4
    const height = T.MathUtils.lerp(-.55, role === 'mirror' ? 1.38 : 1.63, lift)
    mesh.position.copy(behind).setY(height)
    const glow = smooth(t, 0, .22) * (1 - smooth(t, 1.06, 1.76))
    const strength = .64 + .36 * smooth(height, .48, 1.14)
    const flash = Math.sin(smooth(swing, .12, .83) * Math.PI)
    mesh.visible = glow > 0
    uniforms.opacity.value = glow * strength
    uniforms.flare.value = .38 + flash
    mesh.scale.setScalar(2 * (widths[role] ?? .48))
    heat.position.copy(behind).setY(T.MathUtils.clamp(height, .12, 1.25))
    heat.intensity = glow * (.26 + .35 * (1 - smooth(t, .2, .75)))
  }
  function hide() {
    mesh.visible = false
    heat.intensity = 0
  }
  return { lead, pose, hide }
}
