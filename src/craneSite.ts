import type { Point } from './optics'

// A temporary socket never occupies the pickup, landing or another unit's cell.
// During an exchange the spreader sweeps a circle about the midpoint.
export function craneSite(from: Point, to: Point, occupied: Iterable<Point>, swap: boolean, size: number) {
  const cells = new Set<number>()
  for (const [x, y] of [from, to, ...occupied]) cells.add(x + y * size)
  let best: Point | undefined
  let cost = Infinity
  const dx = to[0] - from[0],
    dy = to[1] - from[1]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (cells.has(x + y * size)) continue
      const u = x - from[0],
        v = y - from[1]
      const mid = Math.hypot(u - dx / 2, v - dy / 2)
      const fraction = Math.min(1, Math.max(0, (u * dx + v * dy) / (dx * dx + dy * dy)))
      const clearance = swap ? mid - 0.755 : Math.hypot(u - fraction * dx, v - fraction * dy)
      if (clearance < (swap ? 0.82 : 0.98)) continue
      // At a corner the two free neighbours can both intersect a diagonal
      // lift. In that case put the socket beside the landing square.
      const pickup = Math.max(Math.abs(u), Math.abs(v))
      const landing = Math.max(Math.abs(u - dx), Math.abs(v - dy))
      const score = Math.min(pickup, landing) * size + pickup + mid + Math.hypot(u, v) * 0.25
      if (score < cost) {
        best = [x, y]
        cost = score
      }
    }
  return best
}
