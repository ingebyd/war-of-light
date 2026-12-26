import * as T from 'three'
import { splinters } from './bearForm'
import { group, radial } from './shapes'

type Bear = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
const smooth = T.MathUtils.smootherstep
const first = .44, second = .54
const nudge = .09

// Keep both strikes on the same clock. Once the pieces are abreast, ease
// through the last arc about 0.1 s sooner, then settle at normal speed.
export function pushPhase(t: number, swap = false) {
  const phase = t + .106 * smooth(t, .34, .535)
  const finish = swap ? .035 * smooth(phase, .73, .885) : 0
  return Math.min(1, phase + finish)
}

function slide(t: number, duration: number) {
  const u = T.MathUtils.clamp(t / duration, 0, 1)
  const ramp = .15
  return u < ramp ? u * u / ramp : 1 - (1 - u) ** 2 / (1 - ramp)
}

// The second paw catches the moving shield before the first impulse dies out.
export function pushDistance(t: number) {
  return nudge * slide(t - first, .14) + (1 - nudge) * slide(t - second, .345)
}

// The jab closes the gap. The second blow sends the pieces around opposite
// sides of the midpoint. Both feet stay on the board throughout the pass.
export function exchangePath(t: number) {
  const start = nudge * slide(t - first, .14)
  const u = T.MathUtils.clamp((t - second) / .38, 0, 1)
  // At the widest point the sideways speed is zero. Carry the impulse
  // through that point by putting the fastest angular motion there.
  const angle = Math.PI * (u - .025 * Math.sin(2 * Math.PI * u))
  return {
    travel: start + (1 - start) * (.5 - .5 * Math.cos(angle)) * smooth(u, 0, .38),
    across: u === 1 ? 0 : .5 * Math.sin(angle) * (1 + .48 * Math.cos(angle) ** 2),
  }
}

export function pushView(t: number) {
  const open = smooth(t, 0, .25) - smooth(t, .758, 1)
  const pan = smooth(t, .49, .98)
  return { x: pan - .48 * open, y: .175 * open, zoom: 1.15 * open }
}

// Bone rotations in the vertical plane, in the bear's rest space (+Z forward).
// Attach the start of each bone to its parent before changing its angle.
function bone() {
  return {
    c: 1, s: 0, y: 0, z: 0,
    set(angle: number, y: number, z: number, parent?: { c: number, s: number, y: number, z: number }) {
      this.c = Math.cos(angle)
      this.s = Math.sin(angle)
      const dc = (parent?.c ?? 1) - this.c, ds = (parent?.s ?? 0) - this.s
      this.y = (parent?.y ?? 0) + dc * y + ds * z
      this.z = (parent?.z ?? 0) + dc * z - ds * y
    },
  }
}

function foreleg() {
  const arm = bone(), wrist = bone()
  return { arm, wrist, hit: 0, fold: 0 }
}

function bindPush(bear: Bear) {
  const pos = bear.geometry.getAttribute('position') as T.BufferAttribute
  const nor = bear.geometry.getAttribute('normal') as T.BufferAttribute
  const rest = pos.array.slice(), normals = nor.array.slice()
  pos.setUsage(T.DynamicDrawUsage)
  nor.setUsage(T.DynamicDrawUsage)
  const spine = bone(), neck = bone()
  const lead = foreleg(), follow = foreleg()
  const legs = [lead, follow]
  const weights = new Float32Array(pos.count * 4)
  for (let v = 0; v < pos.count; v++) {
    const y = pos.getY(v), z = pos.getZ(v)
    const hips = (1 - smooth(z, -.18, -.101)) * (1 - smooth(y, .135, .484))
    const head = smooth(z, .185, .325) * smooth(y, .15, .262)
    const paw = smooth(z, -.105, -.015) * (1 - smooth(y, .235, .443)) * (1 - head)
      * smooth(Math.abs(pos.getX(v)), 0, .066)
    const lower = paw * (1 - smooth(y, .123, .262))
    weights[4*v] = 1 - hips - head - paw
    weights[4*v+1] = head
    weights[4*v+2] = paw - lower
    weights[4*v+3] = lower
  }
  return (t: number, direction: number) => {
    const squat = smooth(t, .09, .185) - smooth(t, .185, .262)
    const rise = smooth(t, .17, .343) - smooth(t, .627, .796)
    const jab = smooth(t, first-.088, first+.01) - smooth(t, first+.01, second)
    const drive = smooth(t, second-.072, second+.04) - smooth(t, second+.04, .765)
    const twist = direction * (jab - drive)
    const drop = smooth(t, .718, .8) - smooth(t, .8, .883)
    spine.set(1.36 * rise - .398 * jab - .63 * drive, .361, -.323)
    spine.z += .098 * jab + .206 * drive
    const sink = .063 * squat + .042 * drop
    spine.y -= sink + .029 * drive
    neck.set(-.065 * rise - .09 * jab - .16 * drive, .411, .25, spine)
    lead.hit = smooth(t, first-.084, first+.006) - smooth(t, first+.012, first+.085)
    follow.hit = smooth(t, second-.075, second+.014) - smooth(t, second+.038, .746)
    lead.fold = smooth(t, .18, .321) - smooth(t, first-.09, first)
    follow.fold = smooth(t, .205, .362) - smooth(t, second-.08, second)
    // Pull the leading elbow down as the other paw comes over it.
    const recoil = smooth(t, first+.012, second-.012) - smooth(t, second+.045, .73)
    const brace = smooth(t, second, second+.022) - smooth(t, second+.022, second+.052)
    for (const leg of legs) {
      const { arm, wrist, fold, hit } = leg
      const pull = leg === lead ? recoil : .43 * jab
      arm.set(1.16 * rise + .35 * fold + .122 * hit - 1.03 * pull, .409, .094, spine)
      wrist.set(1.3 * rise + .65 * fold - .333 * hit + .43 * pull, .198, .081, arm)
      wrist.y += sink
      if (leg === follow) wrist.z -= .043 * brace
    }
    for (let i = 0, j = 0; i < rest.length; i += 3, j += 4) {
      const x = rest[i], y = rest[i+1], z = rest[i+2]
      const { arm, wrist, hit, fold } = x * direction > 0 ? lead : follow
      const a = weights[j], b = weights[j+1], c = weights[j+2], d = weights[j+3]
      const cos = 1 + a*(spine.c-1) + b*(neck.c-1) + c*(arm.c-1) + d*(wrist.c-1)
      const sin = a*spine.s + b*neck.s + c*arm.s + d*wrist.s
      const dy = a*spine.y + b*neck.y + c*arm.y + d*wrist.y
      const dz = a*spine.z + b*neck.z + c*arm.z + d*wrist.z
      // Alternate the shoulders while keeping the hips and muzzle centred.
      const forward = dz + cos*z - sin*y
      const turn = twist * (.24*a + .11*b + .29*c + .18*d)
      pos.array[i] = x * (1 + (.62 * fold - .64 * hit) * (c + d)) - turn * (forward + .23) * a
      pos.array[i+1] = dy + cos*y + sin*z
      pos.array[i+2] = forward + x*turn + d * .048 * hit
      nor.array[i] = normals[i] - turn * (cos*normals[i+2] - sin*normals[i+1])
      nor.array[i+1] = cos*normals[i+1] + sin*normals[i+2]
      nor.array[i+2] = cos*normals[i+2] - sin*normals[i+1] + turn*normals[i]
    }
    pos.needsUpdate = nor.needsUpdate = true
  }
}

export function bearPush(model: T.Group, bear: Bear, prism = false) {
  const diagonal = prism || !!model.userData.boarMoon
  const wood = prism ? model : model.getObjectByName(diagonal ? 'MoonMount' : 'Palisade')!
  return pushRig(model.parent!, wood, bear, diagonal, prism)
}

export function pushRig(parent: T.Object3D, wood: T.Object3D, bear: Bear, diagonal: boolean, prism: boolean) {
  const root = group(parent)
  root.name = 'BearPush'
  root.visible = false
  const pose = bindPush(bear)
  root.add(bear)
  bear.frustumCulled = false
  bear.material.transparent = true
  bear.material.side = T.FrontSide
  function strike(at: number, height: number) {
    const origin = group(root)
    const lead = at === first
    origin.position.set(0, height - .36, pushDistance(at) - .33)
    const chips = splinters(origin, true)
    return (t: number) => {
      if (diagonal) {
        const front = prism || root.rotation.y < 0
        origin.position.set(lead ? .047 : -.047, (lead ? .64 : .6) - .36,
          pushDistance(at) - (lead ? .14 : .063) + (front ? .095 : 0))
      }
      chips((t - at) * 5.1 + .06)
      return smooth(t, at, at+.012) - smooth(t, at+.012, at+.072)
    }
  }
  const tap = strike(first, .59), slam = strike(second, .49)
  const skid = group(root)
  const dust = splinters(skid, false)
  const light = new T.PointLight(0xff9c4a, 0, .85)
  light.position.set(0, .51, -.45)
  root.add(light)
  const shadow = new T.Mesh(new T.PlaneGeometry(.93, 1.22), new T.MeshBasicMaterial({
    transparent: true, map: radial, depthWrite: false, color: 0x180b05,
  }))
  shadow.rotation.x = -Math.PI / 2
  root.add(shadow)

  return (t: number, start: T.Vector3, direction: number, exchange?: ReturnType<typeof exchangePath>, yaw = direction * Math.PI / 2) => {
    root.visible = t > 0 && t < 1
    root.position.copy(start)
    root.rotation.y = yaw
    const travel = exchange?.travel ?? pushDistance(t)
    const show = smooth(t, .045, .181) - (exchange ? smooth(t, .63, .795) : smooth(t, .758, .916))
    const bump = smooth(t, first, first+.036) - smooth(t, first+.036, second)
    const thump = smooth(t, second, second+.05) - smooth(t, second+.05, .736)
    const rock = smooth(t, .756, .876) - smooth(t, .876, .985)
    wood.rotation.z = -direction * (.065 * bump + .123 * thump - .053 * rock)
    if (!prism) wood.rotation.y = .052 * (bump - thump)
    wood.position.y = .31 * Math.abs(Math.sin(wood.rotation.z))
    skid.position.set(exchange?.across ?? 0, 0, travel)
    dust((t - first) * 1.87)
    light.position.z = -.45 + Math.min(travel, nudge)
    light.intensity = .33 * tap(t) + .49 * slam(t) + .3 * show * (1 - show)
    bear.visible = show > 0
    bear.material.opacity = show
    bear.castShadow = show > .78
    bear.scale.setScalar(.92 * (.84 + .16 * show))
    bear.position.z = -.79 + .17 * (1 - show)
    // The diagonal mirror recedes from the leading paw to the second.
    // Plant closer, then take a short step into the second blow.
    if (diagonal) {
      // A claw protruding through the thin pane is visible on the far side.
      const reach = prism ? .266 : direction < 0 ? .275 : .18
      bear.position.z += reach * smooth(t, .14, .33)
        + (prism ? .084 : .093) * smooth(t, first+.012, second)
    }
    if (exchange) bear.position.z -= .38 * smooth(t, .565, .75)
    shadow.position.set(0, .008, bear.position.z - .19)
    shadow.material.opacity = .74 * show
    if (bear.visible) pose(t, diagonal ? 1 : direction)
  }
}
