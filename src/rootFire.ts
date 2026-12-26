import * as T from 'three'
import { noise } from './crucible'

// Pick points on the actual perimeter of the stump. Every strip starts
// on the tile and climbs inward along the slope of the flared roots.
export function rootFire(parent: T.Group, model: T.Group) {
  const wood = model.getObjectByName('Totems') as T.Mesh
  const position = wood.geometry.getAttribute('position')
  const roots = Array.from({ length: 40 }, () => new T.Vector3())
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0.027) continue
    const x = position.getX(i), z = position.getZ(i)
    const sector = Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * roots.length) % roots.length
    if (roots[sector].lengthSq() < x * x + z * z) roots[sector].set(x, 0, z)
  }
  const anchors = roots.filter((p) => p.lengthSq() > 0.04)
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 coord;
      varying float seed;
      void main() {
        seed = float(gl_InstanceID)*12.03;
        coord = uv;
        vec3 foot = instanceMatrix[3].xyz;
        float h = uv.y * instanceMatrix[1].y;
        vec3 anchor = foot*(1.-.26*smoothstep(.0,.3,h));
        anchor.y = .001 + h;
        vec4 view = modelViewMatrix*vec4(anchor,1.);
        view.x += position.x*instanceMatrix[0].x;
        gl_Position = projectionMatrix*view;
      }`,
    fragmentShader: noise + `
      varying vec2 coord;
      varying float seed;
      uniform float time;
      void main() {
        float h = coord.y;
        float x = coord.x*2.-1.;
        vec3 p = vec3(x*1.65, h*3.7-time*4.6, seed+time*.84);
        float roll = grain(p*.81) - .5;
        float ragged = grain(p*2.3+roll)+.42*grain(p*5.7);
        float path = x + roll*(.25+1.25*h) + .13*(grain(p*4.7)-.5);
        float fuel = .91 - 1.23*h - abs(path)*1.18 + .83*(ragged-.67) + roll*.34;
        float alpha = smoothstep(.0,.47,fuel) * (1.-smoothstep(.75,1.,h));
        alpha *= smoothstep(.0,.09+.1*ragged,h)*(1.-smoothstep(.48,1.,abs(x)));
        vec3 color = mix(vec3(1.,.004,.0),vec3(1.,.105,.001),smoothstep(.12,.88,fuel));
        color += vec3(0.,.23,.042)*smoothstep(.8,1.3,fuel);
        gl_FragColor = vec4(color, alpha*.57);
        #include <colorspace_fragment>
      }`,
  })
  const strips = new T.InstancedMesh(new T.PlaneGeometry(1, 1, 1, 10), material, anchors.length)
  strips.name = 'RootFire'
  strips.frustumCulled = false
  strips.quaternion.copy(model.quaternion)
  const light = new T.PointLight(0xff450d, 0, 0.78)
  light.position.y = 0.14
  parent.add(strips, light)
  const pose = new T.Object3D()
  const smooth = T.MathUtils.smoothstep
  return (t: number) => {
    time.value = t
    const pulse = smooth(t, 0, 0.52) * (1 - smooth(t, 1.4, 2.65))
    light.intensity = pulse * (0.39 + 0.045 * Math.sin(t * 22))
    for (const [i, root] of anchors.entries()) {
      const phase = i * 5.71
      const delay = 0.14 * (1 + Math.sin(phase))
      const growth = smooth(t, delay, delay + 0.51) * (1 - smooth(t, 1.31 + delay, 2.57))
      const flicker = 0.8 + 0.16 * Math.sin(phase + t * 11) + 0.09 * Math.sin(phase * 2.1 + t * 23)
      pose.position.copy(root).multiplyScalar(1.018)
      pose.scale.set(0.142 * growth, (0.35 + 0.13 * Math.sin(phase)) * growth * flicker, 1)
      pose.updateMatrix()
      strips.setMatrixAt(i, pose.matrix)
    }
    strips.instanceMatrix.needsUpdate = true
  }
}
