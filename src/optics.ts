// Coordinates use east and north as positive axes, starting at A1 = [0,0].
export type Point = [number, number]
export const size = 10
export const emitter: Point = [0, 0]
export const lynx: Point = [0, 3]
export const boar: Point = [5, 3]
export const staging: Point = [6, 7]
export const label = ([x, y]: Point) => String.fromCharCode(65 + x) + (y + 1)
export const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]

function inside([x, y]: Point) {
  return x >= 0 && x < size && y >= 0 && y < size
}

// The uncrewed test cart may visit any empty neighbouring tile.
export function destinations([x, y]: Point): Point[] {
  const moves: Point[] = []
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const next: Point = [x + dx, y + dy]
      if ((dx || dy) && inside(next) && ![emitter, lynx, boar].some((p) => same(p, next))) moves.push(next)
    }
  return moves
}

export type Shot = { points: Point[]; hit: Point | null }

export function trace(turned: boolean, cart: Point | null): Shot {
  const mirrors = [
    { cell: lynx, normal: [1, -1] },
    { cell: boar, normal: [-1, turned ? -1 : 1] },
  ]
  const points: Point[] = [emitter]
  let [x, y] = emitter
  let dx = 0,
    dy = 1
  while (true) {
    x += dx
    y += dy
    const cell: Point = [x, y]
    if (!inside(cell)) {
      points.push([x - dx / 2, y - dy / 2])
      return { points, hit: null }
    }
    if (cart && same(cart, cell)) {
      points.push(cell)
      return { points, hit: cell }
    }
    const mirror = mirrors.find((m) => same(m.cell, cell))
    if (!mirror) continue
    points.push(cell)
    const [nx, ny] = mirror.normal
    const dot = nx * dx + ny * dy
    if (dot >= 0) return { points, hit: cell }
    dx -= dot * nx
    dy -= dot * ny
  }
}

export function routeText({ points, hit }: Shot) {
  const index = (v: number) => Math.min(size - 1, Math.max(0, Math.round(v)))
  const path = points.map(([x, y]) => label([index(x), index(y)])).join(' → ')
  return hit ? path + ' · Попадание' : path
}
