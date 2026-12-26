import * as T from 'three'
import { group, halo, radial, world } from './shapes'
import type { Point } from './optics'
import type { Unit } from './match'
import type { ArmyRace } from './armyRaces'
import { ridgeImpact } from './ridge'
import { mawImpact } from './maw'
import { sealImpact } from './seal'
import { fracture, variation } from './fracture'
import { groveFire } from './groveFire'
import { rootFire } from './rootFire'
import { wreckage } from './wreckage'

const clamp = (t: number) => T.MathUtils.clamp(t, 0, 1)
const up = new T.Vector3(0, 1, 0)

// These groups own only temporary effects, never meshes or materials from the army.
function release(node: T.Group) {
  node.removeFromParent()
  node.traverse((child) => {
    if (
      child instanceof T.Mesh ||
      child instanceof T.Sprite ||
      child instanceof T.Points ||
      child instanceof T.Line
    ) {
      if (!(child instanceof T.Sprite)) child.geometry.dispose()
      if (child instanceof T.InstancedMesh) child.dispose()
      child.material.dispose()
    }
  })
}

export function scars(scene: T.Scene) {
  const marks = new Map<string, ReturnType<typeof wreckage>>()
  return {
    burn(at: Point, seed: string, unit: Unit & { race?: ArmyRace }, color: ArmyRace, incoming: T.Vector3, wood?: boolean) {
      const key = at.join()
      marks.get(key)?.dispose()
      const remains = wreckage(seed, unit.role, unit.race ?? unit.side, color, incoming, wood)
      remains.root.position.copy(world(at, 0.007))
      scene.add(remains.root)
      marks.set(key, remains)
    },
    occupy(units: Unit[]) {
      for (const u of units) {
        const remains = marks.get(u.at.join())
        if (remains) remains.rubble.visible = false
      }
    },
    clear() {
      for (const remains of marks.values()) remains.dispose()
      marks.clear()
    },
  }
}

// Screen the incoming hemisphere with a travelling hexagonal interference pattern.
function field(parent: T.Group, dir: T.Vector3, spectral?: number) {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, spectral: { value: new T.Color(spectral ?? 0) } },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec3 p;
      void main(){
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p;
      uniform float time;
      uniform vec3 spectral;
      void main(){
        vec2 uv=p.xy*6.4;
        vec2 cell=vec2(1.,1.73205);
        vec2 a=mod(uv,cell)-.5*cell;
        vec2 b=mod(uv+.5*cell,cell)-.5*cell;
        vec2 h=abs(dot(a,a)<dot(b,b)?a:b);
        float line=smoothstep(.429,.49,max(h.x,dot(h,vec2(.5,.866))));
        float d=length(p-vec3(0.,0.,1.));
        float wave=exp(-96.*pow(abs(d-time*2.4),2.));
        float alpha=(.075+line*.64+wave*.63)*smoothstep(-.05,.47,p.z)*(1.-smoothstep(.34,.83,time));
        gl_FragColor=vec4(mix(vec3(.015,.32,1.),vec3(.29,1.,1.),wave+line*.33),alpha);
        if(length(spectral) > 0.){
          float ripple = .5+.5*sin(31.*d + time*19. + 4.*sin(p.y*15.));
          gl_FragColor=vec4(spectral,alpha*(.46+ripple));
        }
        #include <colorspace_fragment>
      }`,
  })
  const dome = new T.Mesh(new T.SphereGeometry(1, 48, 32), material)
  dome.position.y = 0.34
  dome.scale.setScalar(0.49)
  dome.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), dir.clone().negate())
  parent.add(dome)
  return (t: number) => (material.uniforms.time.value = t)
}

function seams(parent: T.Group) {
  const bands: Array<{ band: T.Mesh<T.TubeGeometry, T.MeshBasicMaterial>; delay: number }> = []
  for (const column of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    const path = []
    const delta = Math.abs(column)
    // Follow the tapered white blades from the brass hinge to the shoulder.
    for (let i = 0; i <= 10; i++) {
      const y = 0.104 + delta * 0.032 + ((0.665 - 0.068 * delta) * i) / 10
      const x = column * (0.042 + 0.09 * y)
      const z = -0.306 + 0.224 * y + 0.57 * x * x - (delta < 1 ? 0.023 : 0) - 0.021 * clamp((y - 0.49) * 9)
      path.push(new T.Vector3(x, y, z))
    }
    const band = new T.Mesh(
      new T.TubeGeometry(new T.CatmullRomCurve3(path), 12, 0.006, 5, false),
      new T.MeshBasicMaterial({
        color: 0x4bfbff,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    parent.add(band)
    bands.push({ band, delay: delta * 0.052 })
  }
  return (t: number) => {
    for (const { band, delay } of bands) {
      const age = t - delay
      band.material.opacity = clamp(age * 15) * clamp((0.52 - age) * 3)
    }
  }
}

function spray(parent: T.Group, random: () => number, count: number, snow: boolean, dir: T.Vector3) {
  const points = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  points.setAttribute('position', positions)
  const material = new T.PointsMaterial({
    color: snow ? 0xe4f6ff : 0xffb343,
    size: snow ? 0.15 : 0.052,
    map: radial,
    transparent: true,
    depthWrite: false,
    blending: snow ? T.NormalBlending : T.AdditiveBlending,
  })
  const cloud = new T.Points(points, material)
  cloud.frustumCulled = false
  parent.add(cloud)
  const speeds = Array.from({ length: count }, (_, i) => {
    const r = (snow ? 0.25 : 0.44) + random() * (snow ? 0.72 : 1.85)
    return new T.Vector3(
      Math.sin(i * 2.4) * r,
      0.42 + random() * (snow ? 0.94 : 2.44),
      Math.cos(i * 2.4) * r,
    ).addScaledVector(dir, snow ? 0.17 : 0.87)
  })
  return (time: number) => {
    cloud.visible = time >= 0 && time < 0.94
    if (!cloud.visible) return
    material.opacity = clamp(1 - time * 1.1)
    for (const [i, v] of speeds.entries()) {
      const t = time * (0.8 + (0.2 * (i % 5)) / 4)
      const y = t * (v.y - (snow ? 1.7 : 5) * t)
      positions.setXYZ(i, t * v.x, y < -0.04 ? -5 : y, t * v.z)
    }
    positions.needsUpdate = true
  }
}

export function collision(
  scene: T.Scene,
  model: T.Group,
  unit: Unit,
  blocked: boolean,
  point: T.Vector3,
  dir: T.Vector3,
  seed: string,
  reduced: boolean,
) {
  const fx = group(scene)
  fx.position.copy(model.position)
  const at = point.clone().sub(model.position)
  const random = variation(seed)
  const citadel = unit.role === 'core'
  const throne = citadel && model.userData.splitThrone
  const crown = citadel && model.userData.emberCrown
  const source = unit.role === 'source'
  const reaper = source && model.userData.reaper
  const howl = source && model.userData.howl
  const rotation = model.quaternion.clone()
  const origin = model.position.clone()
  const duration = reduced ? 0.19 : blocked ? 0.89 : citadel ? 2.9 : 1.55
  const fragments = blocked || reduced ? undefined : fracture(model, dir, random)
  const fire =
    fragments && model.userData.elven ? groveFire(fx, fragments.root, at, citadel, random) : undefined
  const roots = fragments && crown ? rootFire(fx, model) : undefined
  if (fragments) scene.add(fragments.root)
  if (!blocked) model.visible = false
  const glow = halo(fx, blocked ? 0x36ceff : 0xff8532, 1, ...at.toArray())
  const flare = halo(fx, 0xffffff, 0.52, ...at.toArray())
  const mechanism = group(fx)
  mechanism.quaternion.copy(rotation)
  const jaw =
    blocked && !reduced && unit.role === 'shield' ? mawImpact(model) : undefined
  const ridge = blocked && !reduced && unit.role === 'shield' ? ridgeImpact(model) : undefined
  if (ridge) glow.material.color.setHex(0xd5fa40)
  const seal = blocked && !reduced && model.userData.sarcophagus ? sealImpact(model) : undefined
  const team = model.userData.team
  const spirit = team === 'human' ? 0x819eff : 0xc866ff
  if (reaper || model.userData.portal || model.userData.sarcophagus) glow.material.color.setHex(spirit)
  const grizzly = blocked && model.userData.grizzly
  if (howl || grizzly) glow.material.color.setHex(0xff4512)
  const steam = jaw
    ? Array.from({ length: 12 }, (_, i) => {
        const side = i % 2 === 0 ? -1 : 1
        const mist = halo(mechanism, 0xe2edf6, 0.1, side * 0.4, 0.53, 0)
        mist.material.blending = T.NormalBlending
        return { side, mist, delay: 0.09 + 0.048 * Math.floor(i / 2) }
      })
    : []
  const absorb =
    blocked && !reduced
      ? source
        ? field(fx, dir, howl ? 0xff4512 : reaper ? spirit : undefined)
        : model.getObjectByName('Bastion')
          ? seams(mechanism)
          : undefined
      : undefined
  const snow = spray(fx, random, 68, !crown && !model.userData.grizzly, dir)
  const contact = group(fx, ...at.toArray())
  const sparks = spray(contact, random, crown ? 180 : 52, false, dir)
  const smoke = Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.4
    const sprite = halo(fx, 0x262537, 0.31, 0, 0, 0)
    sprite.material.blending = T.NormalBlending
    return { sprite, x: Math.sin(a) * 0.24, z: Math.cos(a) * 0.24 }
  })
  const shock = new T.Mesh(
    new T.RingGeometry(0.965, 1, 80),
    new T.MeshBasicMaterial({
      color: throne ? spirit : crown ? 0xff3c0b : fire ? 0xffb244 : 0x98efff,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  )
  shock.rotation.x = -Math.PI / 2
  shock.position.y = 0.036
  fx.add(shock)
  const nucleus = model.getObjectByName('Nucleus')
  const arcs: T.Line[] = []
  if (citadel && nucleus) {
    glow.position.copy(nucleus.getWorldPosition(new T.Vector3())).sub(origin)
    flare.position.copy(glow.position)
    glow.material.color.setHex(throne ? spirit : crown ? 0xff3706 : fire ? 0xffad21 : 0x4ddaff)
    if (!reduced && !crown)
      for (let i = 0; i < 9; i++) {
        const a = (i * Math.PI * 2) / 9
        const spoke = new T.Vector3(Math.cos(a), random() - 0.5, Math.sin(a)).normalize()
        const path = Array.from({ length: 12 }, (_, j) => {
          const offset = spoke.clone().multiplyScalar(0.11 + j * 0.032)
          return offset.add(
            new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.062),
          )
        })
        const line = new T.Line(
          new T.BufferGeometry().setFromPoints(path),
          new T.LineBasicMaterial({
            color: throne ? spirit : fire ? 0xffdb72 : 0x93fbff,
            transparent: true,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        )
        line.position.copy(glow.position)
        fx.add(line)
        arcs.push(line)
      }
  }
  const tilt = new T.Quaternion()
  function update(t: number) {
    if (crown) model.userData.crownImpact = t
    if (grizzly) model.userData.clawHit = t
    const blast = citadel ? t - 1.27 : t
    const peak = clamp(1 - Math.abs(blast) * 2.7)
    const charge = citadel && t < 1.28 ? (crown ? clamp(t - 0.76) : clamp(t * 1.14)) : 0
    for (const [i, line] of arcs.entries()) {
      line.visible = charge > 0 && Math.sin(i * 5 + t * 19) > 0.04
      line.scale.setScalar(0.36 + 0.78 * charge)
      line.rotation.y = t * 0.53
    }
    glow.material.opacity = reduced ? 0.4 : peak * 0.94 + charge * 0.65
    glow.scale.setScalar(citadel ? 1.1 * charge + 3.4 * peak : grizzly ? 0.58 : blocked ? 1.13 : 0.93)
    flare.material.opacity = reduced ? 0 : clamp(peak * 1.6 + charge)
    flare.scale.setScalar(citadel ? 0.7 * charge + 1.5 * peak : 0.33 * peak)
    shock.visible = citadel && !reduced && blast >= 0 && blast < 0.68
    shock.scale.setScalar(0.12 + 2.48 * clamp(blast / 0.68))
    shock.material.opacity = clamp(1 - blast / 0.68)
    if (!reduced) {
      absorb?.(t)
      jaw?.(t)
      ridge?.(t)
      seal?.(t)
      for (const { side, mist, delay } of steam) {
        const age = clamp((t - delay) / 0.55)
        mist.position.set(
          side * (0.39 + 0.25 * (1 - (1 - age) ** 3)),
          0.53 + 0.29 * age * age,
          Math.sin(31 * delay + age * 3) * age * 0.11,
        )
        mist.scale.setScalar(0.055 + 0.31 * age)
        mist.material.opacity = 0.64 * Math.sin(Math.PI * Math.sqrt(age)) * (1 - age)
      }
      fragments?.update(t)
      fire?.update(t)
      roots?.(t)
      if (blocked && !source && !jaw && !ridge && !seal && !grizzly) {
        const recoil = Math.sin(Math.min(1, t / 0.54) * Math.PI) * Math.exp(-3 * t)
        tilt.setFromAxisAngle(new T.Vector3(1, 0, 0), 0.135 * recoil)
        mechanism.quaternion.copy(rotation).multiply(tilt)
        mechanism.position.copy(dir).multiplyScalar(0.034 * recoil)
        model.quaternion.copy(mechanism.quaternion)
        model.position.copy(origin).add(mechanism.position)
      }
      if (source) {
        const f = T.MathUtils.smoothstep(t, 0.18, 0.71)
        if (reaper || howl) model.userData.absorb = Math.sin(f * Math.PI)
        glow.position.copy(at).lerp(new T.Vector3(0, 0.33, 0), f)
        glow.material.opacity = 0.91 * (1 - f)
      }
    }
    snow(!reduced && !source ? blast - 0.07 : -1)
    sparks(!blocked && !reduced ? blast : -1)
    for (const [i, { sprite, x, z }] of smoke.entries()) {
      const age = blast - 0.07 * i
      sprite.visible = !reduced && !blocked && age > 0
      sprite.position.set(x + age * 0.12, 0.13 + age * 0.6, z)
      sprite.scale.setScalar(0.52 + age * 0.53)
      sprite.material.opacity = 0.68 * clamp(age * 6) * clamp(1 - blast / 1.57)
    }
  }
  update(0)
  return {
    duration,
    update,
    dispose() {
      if (crown) model.userData.crownImpact = 0
      if (grizzly) model.userData.clawHit = 0
      if (blocked) {
        if (reaper || howl) model.userData.absorb = 0
        jaw?.(0)
        ridge?.(0)
        seal?.(0)
        model.position.copy(origin)
        model.quaternion.copy(rotation)
      }
      fire?.dispose()
      fragments?.dispose()
      release(fx)
    },
  }
}
