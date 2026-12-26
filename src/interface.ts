import '@fontsource/cinzel/latin-600.css'
import '@fontsource/manrope/cyrillic-600.css'
import '@fontsource/manrope/latin-600.css'
import './style.css'

export const brand = `<header>
  <img class="sigil" src="/art/war-of-light.png" alt="War of Light" />
  <div><b>War <small>of</small> Light</b><div class="place">Ледяная цитадель</div></div>
</header>`

export function icon(d: string) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="' +
    d +
    '"/></svg>'
  )
}
export function panel(
  reset: (top: boolean) => void,
  rotate: () => void,
  launch: () => void,
  select: () => void,
  restart: () => void,
) {
  const host = document.getElementById('hud')!
  host.innerHTML = `
  ${brand}
  <nav aria-label="Камера">
    <button id="top" title="Вид сверху (T)" aria-label="Вид сверху">${icon('M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18')}</button>
    <button id="reset" title="Вернуть камеру (H)" aria-label="Вернуть камеру">${icon('M12 2 22 8 12 14 2 8zM2 8v8l10 6 10-6V8M12 14v8')}</button>
    <button id="help" title="Управление" aria-label="Управление">${icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4.4 2.65Q12 12.4 12 14M12 17v.1')}</button>
  </nav>
  <aside hidden>
    <strong>Движение и отражения</strong>
    <p>Выбери красную платформу на G8 и нажми на подсвеченную клетку F8. Запусти луч. Поворот зеркала F4 меняет траекторию.</p><p>Кнопка сброса на нижней панели возвращает все фигуры на места.</p>
    <p>Перемещение по полю на WASD, стрелках или с зажатой левой кнопкой мыши. Зажми колесо для вращения, добавь Shift для крена. Прокрутка меняет масштаб. На сенсорном экране используй один или два пальца.</p>
    <a href="/">К партии</a><div>M • ход &nbsp; Пробел • луч &nbsp; R • поворот &nbsp; H • сброс камеры</div>
  </aside>
  <output aria-live="polite"></output>
  <footer>
    <div class="dock">
      <button id="move" title="Выбрать платформу (M)" aria-pressed="false">${icon('M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3')}<span>Ход</span> <b>G8</b></button>
      <button id="rotate" title="Повернуть машину на F4 (R)">${icon('M3 4v6h6M3 10a9 9 0 1 1 1 7')}<span>Поворот</span> F4</button>
      <button id="launch" title="Запустить луч (пробел)">${icon('M4 12h16M12 2l3 10-3 10-3-10zM5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2')}Запустить луч</button>
      <button id="speed" title="Замедлить или ускорить повтор" aria-label="Скорость повтора">1×</button>
      <button id="restart" title="Вернуть фигуры (N)" aria-label="Вернуть фигуры">${icon('M4 5v6h6M4 11a8 8 0 1 1 1 6M12 8v4l3 2')}</button>
    </div>
  </footer>`
  const button = (id: string) => document.getElementById(id) as HTMLButtonElement
  const fire = button('launch'),
    turn = button('rotate'),
    speed = button('speed')
  const info = host.querySelector('aside')!
  const out = host.querySelector('output')!
  const walk = button('move')
  walk.onclick = select
  button('restart').onclick = restart
  fire.onclick = launch
  turn.onclick = rotate
  button('top').onclick = () => reset(true)
  button('reset').onclick = () => reset(false)
  button('help').onclick = () => (info.hidden = !info.hidden)
  document.querySelector('canvas')!.addEventListener('pointerdown', () => (info.hidden = true))
  const rates = [1, 0.5, 0.25]
  let rate = 0
  speed.onclick = () => {
    rate = (rate + 1) % rates.length
    speed.textContent = rates[rate] + '×'
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'Escape') {
      info.hidden = true
      if (walk.getAttribute('aria-pressed') === 'true') walk.click()
    }
    const keys: Record<string, string> = {
      KeyM: 'move',
      KeyN: 'restart',
      KeyR: 'rotate',
      KeyH: 'reset',
      KeyT: 'top',
      Space: 'launch',
    }
    if (keys[e.code]) {
      e.preventDefault()
      button(keys[e.code]).click()
    }
  })
  return {
    speed: () => rates[rate],
    state(busy: boolean, position: string, selecting: boolean, message = '') {
      walk.disabled = busy || !position
      walk.querySelector('b')!.textContent = position || '×'
      walk.setAttribute('aria-pressed', String(selecting))
      button('restart').disabled = busy
      fire.disabled = turn.disabled = busy
      out.textContent = message
    },
  }
}
