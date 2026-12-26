// One particle field follows the visitor through the five climates.
export function weather(canvas: HTMLCanvasElement, stage: HTMLElement, siege: HTMLElement) {
  const g = canvas.getContext('2d')!
  let width = 0
  let height = 0
  let last = 0
  let scrolled = scrollY
  let request = 0
  const size = () => {
    width = canvas.width = innerWidth
    height = canvas.height = innerHeight
  }
  size()
  addEventListener('resize', size)
  const bits = Array.from({ length: innerWidth < 760 ? 42 : 95 }, () => ({
    x: Math.random(), y: Math.random(), depth: .3 + Math.random() ** 2, phase: Math.random() * 6,
  }))
  function fall(now: number) {
    const dt = Math.min(.05, (now - last) / 1000)
    const shift = scrollY - scrolled
    last = now
    scrolled = scrollY
    const rect = stage.getBoundingClientRect()
    const army = rect.top < height * .52 && rect.bottom > height * .48
      ? stage.dataset.army
      : siege.getBoundingClientRect().top < height * .7 ? 'orc' : 'human'
    const fire = army === 'orc' || army === 'beast'
    const spirit = army === 'undead'
    const leaves = army === 'elf'
    const speed = fire ? -.15 : spirit ? -.052 : .08
    g.clearRect(0, 0, width, height)
    for (const b of bits) {
      const t = now / 840 + b.phase
      b.x = (b.x + 1 + dt * (Math.sin(t) * .019 + (fire ? .03 : -.023) * b.depth)) % 1
      b.y = (b.y + 10 + dt * b.depth * speed - shift * b.depth * .24 / height) % 1
      const x = b.x * width
      const y = b.y * height
      const r = b.depth * (leaves ? 4 : 1.55)
      g.globalAlpha = b.depth * (.42 + .24 * Math.sin(t * 1.8))
      g.fillStyle = fire ? (army === 'orc' ? '#ff7030' : '#ffcb69') :
        leaves ? '#d9ee7a' : spirit ? '#ddacff' : '#d1e6ff'
      g.beginPath()
      g.ellipse(x, y, r, leaves ? r * .35 : fire ? r * 1.8 : r, leaves ? t : .4, 0, Math.PI * 2)
      g.fill()
      if (spirit || fire) {
        g.globalAlpha *= .18
        g.beginPath()
        g.arc(x, y, r * 3, 0, Math.PI * 2)
        g.fill()
      }
    }
    request = requestAnimationFrame(fall)
  }
  request = requestAnimationFrame(fall)
  return () => {
    cancelAnimationFrame(request)
    removeEventListener('resize', size)
  }
}
