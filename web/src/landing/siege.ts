// The intact and breached panoramas share this 2172 × 724 coordinate system.
type Point = [number, number]
const muzzle: Point = [774, 454]
const mirror: Point = [1086, 427]
const wall: Point = [1730, 222]
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const phase = (p: number, a: number, b: number) => clamp((p - a) / (b - a))
const smooth = (t: number) => t * t * (3 - 2 * t)

export function animateSiege(section: HTMLElement) {
  const windowBox = section.querySelector<HTMLElement>('.siege-window')!
  const art = section.querySelector<HTMLElement>('.siege-art')!
  const breach = art.querySelector<HTMLImageElement>('.breach')!
  const canvas = art.querySelector('canvas')!
  const ctx = canvas.getContext('2d')!
  const width = canvas.width
  let request = 0
  const chargeStart = .32
  let progress = chargeStart
  let last = 0
  let crop = 0
  let scale = 1

  function glow([x, y]: Point, radius: number, color: string, alpha = 1) {
    if (radius < 1 || alpha <= 0) return
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(.12, color + 'dc')
    gradient.addColorStop(.42, color + '42')
    gradient.addColorStop(1, color + '00')
    ctx.globalAlpha = alpha
    ctx.fillStyle = gradient
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  }

  function beam(start: Point, end: Point, t: number) {
    if (t <= 0) return
    const tip: Point = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]
    ctx.beginPath()
    ctx.moveTo(...start)
    ctx.lineTo(...tip)
    ctx.globalAlpha = 1
    ctx.lineCap = 'round'
    for (const [size, tint] of [[19, '#008aff26'], [8, '#05caff70'], [4, '#44edff'], [1.8, '#ffffff']] as const) {
      ctx.lineWidth = size
      ctx.strokeStyle = tint
      ctx.stroke()
    }
    glow(tip, 34, '#71edff')
  }

  function impact(t: number) {
    const [x, y] = wall
    const burst = Math.sin(Math.PI * Math.sqrt(t))
    glow(wall, 260 * burst, '#ff7e23', burst)
    glow(wall, 95 * burst, '#ffe8a4')
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#ffa84b'
    ctx.globalAlpha = .6 * (1 - t) ** 3
    ctx.beginPath()
    ctx.arc(x, y, 235 * Math.sqrt(t), 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 88; i++) {
      const age = phase(t, (i * .017) % .14, .65 + (i * .13) % .35)
      if (age <= 0 || age >= 1) continue
      const angle = i * 2.4
      const speed = 75 + (i * 137) % 265
      const vx = speed * Math.cos(angle)
      const vy = speed * Math.sin(angle) - 68
      const px = x + vx * age
      const py = y + (vy + 245 * age) * age
      ctx.globalAlpha = (1 - age) ** 1.5
      ctx.lineWidth = 1 + i % 3
      ctx.strokeStyle = i % 3 ? '#ff8826' : '#fff3b3'
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px - vx * .038, py - (vy + 490 * age) * .038)
      ctx.stroke()
    }
  }

  function paint(p: number) {
    const charge = phase(p, chargeStart, .42)
    const first = phase(p, .42, .56)
    const second = phase(p, .56, .78)
    const hit = phase(p, .78, 1)
    // On narrow displays the camera travels from the firing side to the fortress.
    const visible = width - crop
    const from = Math.max(0, muzzle[0] - .1 * visible)
    const to = Math.max(from, wall[0] - .83 * visible)
    const offset = Math.min(crop, from + (to - from) * smooth(phase(p, .47, .82)))
    art.style.transform = `translate(${-offset * scale}px, -50%)`
    breach.style.opacity = String(smooth(clamp(hit * 6)))
    ctx.clearRect(0, 0, width, canvas.height)
    if (!charge) return
    ctx.globalCompositeOperation = 'lighter'
    glow(muzzle, charge * (68 - 42 * first), '#28cfff')
    beam(muzzle, mirror, first)
    if (first === 1) glow(mirror, 48 + 66 * (1 - second) ** 5, '#56dcff')
    beam(mirror, wall, second)
    if (hit > 0) impact(hit)
  }

  function frame(now: number) {
    const dt = Math.max(0, Math.min(48, now - last))
    last = now
    progress = Math.min(1, progress + (1 - chargeStart) * dt / 1150)
    paint(progress)
    if (progress < 1) request = requestAnimationFrame(frame)
  }
  function resize() {
    scale = art.clientWidth / width
    crop = Math.max(0, width - windowBox.clientWidth / scale)
    paint(progress)
  }
  const size = new ResizeObserver(resize)
  // Fire once when the cannon is in view. Only resize can repaint the final frame.
  const threshold = .72
  const seen = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio < threshold) return
    seen.disconnect()
    last = performance.now()
    request = requestAnimationFrame(frame)
  }, { threshold })
  art.style.left = '0'
  resize()
  seen.observe(windowBox)
  size.observe(windowBox)
  return () => {
    seen.disconnect()
    size.disconnect()
    cancelAnimationFrame(request)
    art.style.removeProperty('left')
    art.style.removeProperty('transform')
    breach.style.removeProperty('opacity')
    ctx.clearRect(0, 0, width, canvas.height)
  }
}
