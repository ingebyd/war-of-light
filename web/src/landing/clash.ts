// Keep the highlights registered to the painted cannon shots at any viewport width.
export function clash(scene: HTMLElement, canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!
  let request = 0
  let visible = false
  let flash = 0
  const resize = new ResizeObserver(() => {
    const ratio = Math.min(2, devicePixelRatio)
    canvas.width = scene.clientWidth * ratio
    canvas.height = scene.clientHeight * ratio
    g.setTransform(canvas.width / 1882, 0, 0, canvas.height / 836, 0, 0)
  })
  resize.observe(scene)
  function glow(x: number, y: number, radius: number, color: string) {
    const fill = g.createRadialGradient(x, y, 0, x, y, radius)
    fill.addColorStop(0, '#fffffff0')
    fill.addColorStop(0.09, color + 'a0')
    fill.addColorStop(0.4, color + '38')
    fill.addColorStop(1, color + '00')
    g.fillStyle = fill
    g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  }
  function frame(now: number) {
    if (!visible) return
    g.clearRect(0, 0, 1882, 836)
    g.globalCompositeOperation = 'lighter'
    const phase = now / 1650 % 1
    const scroll = Math.max(0, -scene.getBoundingClientRect().top / scene.clientHeight)
    const burst = Math.max(0, 1 - Math.abs(scroll - .26) * 5)
    const power = Math.max(burst, 1 - (now - flash) / 850, 0)
    for (const [x, y, tint] of [[733, 484, '#35caff'], [1187, 486, '#ff5319']] as const) {
      glow(x, y, 42 + 18 * Math.cos(phase * Math.PI * 2), tint)
      glow(x + (949 - x) * phase, y + (554 - y) * phase, 22, tint)
    }
    glow(949, 554, 54 + 22 * Math.cos(phase * Math.PI * 2) + 165 * power, '#ffc272')
    for (let i = 0; i < 32; i++) {
      const age = (i * .371 + now / 1200) % 1
      const radius = (30 + i * 1.6 + power * 75) * age
      g.globalAlpha = 1 - age
      glow(949 + Math.cos(i * 7) * radius, 554 + Math.sin(i * 7) * radius - age * 27, 4, '#ffb347')
    }
    g.globalAlpha = 1
    request = requestAnimationFrame(frame)
  }
  const tap = () => { flash = performance.now() }
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    cancelAnimationFrame(request)
    if (visible) request = requestAnimationFrame(frame)
  })
  view.observe(scene)
  scene.addEventListener('pointerdown', tap)
  return () => {
    cancelAnimationFrame(request)
    scene.removeEventListener('pointerdown', tap)
    view.disconnect()
    resize.disconnect()
  }
}
