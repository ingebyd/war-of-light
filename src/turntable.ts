import * as T from 'three'

// Intersect the Smart Mesh at the circular race. Preserve atlas seams and
// interpolate the original normals on both sides of every split triangle.
export function separatePlatform(geometry: T.BufferGeometry, height: number) {
  const { position, normal, uv } = geometry.attributes
  const indices = geometry.index!
  const bottom: number[] = [],
    top: number[] = []
  function vertex(i: number) {
    const j = indices.getX(i)
    return [
      position.getX(j),
      position.getY(j),
      position.getZ(j),
      normal.getX(j),
      normal.getY(j),
      normal.getZ(j),
      uv.getX(j),
      uv.getY(j),
    ]
  }
  for (let i = 0; i < indices.count; i += 3) {
    const triangle = [vertex(i), vertex(i + 1), vertex(i + 2)]
    const low: number[][] = [],
      high: number[][] = []
    for (let j = 0; j < 3; j++) {
      const a = triangle[j],
        b = triangle[(j + 1) % 3]
      if (a[1] <= height) low.push(a)
      if (a[1] >= height) high.push(a)
      if ((a[1] - height) * (b[1] - height) < 0) {
        const t = (height - a[1]) / (b[1] - a[1])
        const seam = a.map((value, k) => T.MathUtils.lerp(value, b[k], t))
        low.push(seam)
        high.push(seam)
      }
    }
    for (let j = 2; j < low.length; j++) bottom.push(...low[0], ...low[j - 1], ...low[j])
    for (let j = 2; j < high.length; j++) top.push(...high[0], ...high[j - 1], ...high[j])
  }
  function surface(values: number[]) {
    const data = new T.InterleavedBuffer(new Float32Array(values), 8)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0))
    geo.setAttribute('normal', new T.InterleavedBufferAttribute(data, 3, 3))
    geo.setAttribute('uv', new T.InterleavedBufferAttribute(data, 2, 6))
    return geo
  }
  return { base: surface(bottom), upper: surface(top) }
}
