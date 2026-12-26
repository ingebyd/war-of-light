import { rehearsal } from './rehearsal'
import { pieces } from './vehicles'
import { battlefield } from './battlefield'
const canvas = document.querySelector<HTMLCanvasElement>('#arena')!
const { renderer, camera, scene, controls, pass, weather, reset, resize } = await battlefield(canvas)
const demo = new URLSearchParams(location.search).has('demo')
async function mount() {
  if (demo) {
    const actors = pieces(scene, pass.clone())
    const update = rehearsal(scene, camera, renderer, actors.boar, reset)
    return (dt: number, time: number) => {
      update(dt)
      actors.animate(time)
    }
  }
  const { battle } = await import('./battle')
  return battle(scene, camera, renderer, pass.clone(), reset)
}
resize()
window.addEventListener('resize', resize)
const tick = await mount().catch((err) => {
  console.error(err)
  document.getElementById('loader')!.innerHTML =
    '<div>Не удалось открыть партию. <a href="/">Повторить</a> · <a href="/?demo">Учебная сцена</a></div>'
  return null
})
if (tick) document.getElementById('loader')!.remove()
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  tick?.(dt, now / 1000)
  last = now
  controls.advance(dt)
  weather(now / 1000, dt)
  renderer.render(scene, camera)
})
