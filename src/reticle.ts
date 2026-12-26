import * as T from 'three'

// The human targeting grid for Recalibration: corner brackets and a crosshair on
// the tile, and a scan ring that circles the piece while its servos turn it.
export function reticle(scene: T.Scene, at: T.Vector3, color = 0x7fd4ff) {
  const root = new T.Group()
  root.position.copy(at)
  scene.add(root)
  const material = new T.LineBasicMaterial({
    color, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
  })
  const points: number[] = []
  const edge = 0.46, arm = 0.14
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = sx * edge, z = sz * edge
    points.push(x, 0, z, x - sx * arm, 0, z, x, 0, z, x, 0, z - sz * arm)
  }
  // Ticks toward the piece, as on a gun sight.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    points.push(dx * 0.4, 0, dz * 0.4, dx * 0.3, 0, dz * 0.3)
  const grid = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3)), material)
  grid.position.y = 0.03
  root.add(grid)
  const circle = (radius: number, gap: number) => {
    const curve = new T.EllipseCurve(0, 0, radius, radius, gap, Math.PI * 2 - gap)
    const line = new T.Line(new T.BufferGeometry().setFromPoints(curve.getPoints(64)), material)
    line.rotation.x = -Math.PI / 2
    return line
  }
  const sight = circle(0.3, 0.2)
  sight.position.y = 0.03
  root.add(sight)
  const scan = circle(0.38, 0.6)
  root.add(scan)
  let age = 0
  let fading = -1
  return {
    // True while the grid is still on screen.
    update(dt: number) {
      age += dt
      const fadeIn = Math.min(1, age / 0.25)
      const fadeOut = fading < 0 ? 1 : Math.max(0, 1 - (age - fading) / 0.35)
      material.opacity = 0.9 * fadeIn * fadeOut
      scan.position.y = 0.08 + 0.32 * (0.5 + 0.5 * Math.sin(age * 4.2))
      scan.rotation.z = age * 2.4
      sight.rotation.z = -age * 0.8
      if (fadeOut > 0) return true
      dispose()
      return false
    },
    release() {
      if (fading < 0) fading = age
    },
  }
  function dispose() {
    scene.remove(root)
    material.dispose()
    root.traverse((node) => (node as T.Line).geometry?.dispose())
  }
}
