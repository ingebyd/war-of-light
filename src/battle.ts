import * as T from 'three'
import { army } from './army'
import { strikes } from './strike'
import { battleAudio } from './battleAudio'
import { boardInput } from './boardInput'
import { loadMatch, play, index, names, sides, type Action, type Match, type Unit } from './match'
import { label } from './optics'
import { brand, icon } from './interface'
import './battle.css'

const dirs = ['С', 'В', 'Ю', 'З'],
  corners = ['СВ', 'ЮВ', 'ЮЗ', 'СЗ']
function describe(u: Unit) {
  const compass = u.role === 'mirror' || u.role === 'prism' ? corners : dirs
  let facing = compass[u.facing]
  if (u.role === 'prism') facing = u.facing % 2 ? 'ЮВ / СЗ' : 'СВ / ЮЗ'
  return names[u.role] + ' ' + label(u.at) + (u.role === 'core' ? '' : ' · ' + facing)
}
function result(m: Match) {
  const shot = m.last?.shot
  if (!shot) return ''
  const end = shot.points.at(-1)!
  const target = label([Math.round(end[0]), Math.round(end[1])])
  if (shot.end === 'hit') return 'Потеря на ' + target
  if (shot.end === 'block') return 'Луч остановлен на ' + target
  return shot.end === 'loop' ? 'Замкнутый луч' : 'Луч вышел за поле'
}

export async function battle(
  scene: T.Scene,
  camera: T.Camera,
  renderer: T.WebGLRenderer,
  pass: T.Texture,
  reset: (top: boolean) => void,
) {
  const host = document.getElementById('hud')!
  host.className = 'battle'
  host.innerHTML = `
  ${brand}
  <nav>
    <button id="top" aria-label="Вид сверху" title="Вид сверху (T)">${icon('M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18')}</button>
    <button id="reset" aria-label="Вернуть камеру" title="Вернуть камеру (H)">${icon('M12 2 22 8 12 14 2 8zM2 8v8l10 6 10-6V8M12 14v8')}</button>
    <button id="help" aria-label="Правила" title="Правила">${icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4.4 2.65Q12 12.4 12 14M12 17v.1')}</button>
  </nav>
  <section id="score" aria-live="polite"><span id="human"></span><strong id="ply"></strong><span id="orc"></span></section>
  <aside hidden>
    <strong>Партия на одном экране</strong>
    <p>Люди ходят первыми. Выбери свою фигуру и нажми на золотую клетку или поверни фигуру кнопкой внизу. Луч сработает сразу. Всё это считается одним ходом.</p>
    <p><b>Источник</b> в углу меняет направление. <b>Отражатель</b> направляет луч под прямым углом. Вид сверху (T) показывает отражающую сторону треугольником. С обратной стороны отражатель уязвим.</p>
    <p><b>Призма</b> отражает с обеих сторон. На фиолетовых клетках с ней могут поменяться местами отражатели и щиты любой команды. Ориентация сохраняется.</p>
    <p><b>Щит</b> останавливает луч спереди. Сбоку и сзади он уязвим. Если луч попадёт в <b>цитадель</b> с короной, её владелец проиграет. Третий повтор позиции даёт ничью.</p>
    <a href="/?demo">Открыть учебную сцену</a>
  </aside>
  <footer>
   <div class="dock">
    <span id="status" aria-live="polite"></span>
    <button id="left" aria-label="Повернуть влево" title="Повернуть влево (Q)">${icon('M3 4v6h6M3 10a9 9 0 1 1 1 7')}</button>
    <button id="right" aria-label="Повернуть вправо" title="Повернуть вправо (E)">${icon('M21 4v6h-6M21 10a9 9 0 1 0-1 7')}</button>
    <button id="speed" title="Скорость анимации">1×</button>
    <button id="new" title="Новая партия" aria-label="Новая партия">${icon('M12 4v16M4 12h16')}<span>Новая партия</span></button>
   </div>
  </footer>
  <dialog><h3>Начать новую партию?</h3><p>Текущая позиция на экране будет заменена.</p><form method="dialog"><button value="cancel">Отмена</button><button value="new">Начать</button></form></dialog>`
  const button = (id: string) => host.querySelector<HTMLButtonElement>('#' + id)!
  const dialog = host.querySelector('dialog')!
  const help = host.querySelector('aside')!
  const models = await army(scene, pass)
  const audio = battleAudio(camera)
  audio.setVolume(0.65)
  const pulse = strikes(scene, models, renderer, audio)
  let state = await loadMatch()
  let selected: Unit | undefined
  let busy = false,
    speed = 1
  let animate: ((dt: number) => void) | null = null
  const mark = boardInput(scene, camera, renderer.domElement, models.byCell, pick)
  const moves = () => state.legal.filter((a) => a.unit === selected?.id)
  function sync(message = '') {
    const actions = moves()
    mark(selected?.at, actions)
    const done = state.winner || state.draw
    for (const team of ['human', 'orc'] as const) {
      const el = document.getElementById(team)!
      el.textContent = sides[team] + '  ' + state.units.filter((u) => u.side === team).length
      el.classList.toggle('active', !done && team === state.side)
    }
    document.getElementById('ply')!.textContent = state.winner
      ? 'Победа · ' + sides[state.winner]
      : state.draw
        ? 'Ничья'
        : 'Ход ' + (state.ply + 1)
    document.getElementById('status')!.textContent =
      message || (selected ? describe(selected) : done ? 'Партия окончена' : result(state) || 'Выбери фигуру')
    for (const kind of ['left', 'right'])
      button(kind).disabled = busy || !actions.some((a) => a.kind === kind)
    button('new').disabled = busy
  }
  function display(message = '') {
    models.sync(state.units)
    pulse.occupy(state.units)
    renderer.shadowMap.needsUpdate = true
    selected = undefined
    busy = false
    sync(message)
  }
  function pick(n: number) {
    help.hidden = true
    if (busy || state.winner || state.draw) return
    const target = moves().find((a) => n >= 0 && a.to === n)
    if (target) {
      void submit(target)
      return
    }
    const u = state.units.find((item) => index(item.at) === n)
    selected = u?.side === state.side && u !== selected ? u : undefined
    sync(u && u.side !== state.side ? describe(u) : '')
  }
  async function submit(a: Action) {
    if (busy || !selected) return
    selected = undefined
    busy = true
    sync('Ход…')
    try {
      const { state: next, accepted } = await play(state, a)
      if (!accepted) {
        state = next
        display('Позиция обновлена')
        return
      }
      const { action, shot, side } = next.last!
      const moving = models.move(action, () =>
        pulse.start(shot, models.source(side), next.id + ':' + next.ply),
      )
      animate = (dt) => {
        if (moving(dt)) {
          renderer.shadowMap.needsUpdate = true
          return
        }
        if (!pulse.update(dt)) {
          state = next
          animate = null
          display()
        }
      }
    } catch {
      try {
        state = await loadMatch()
        display('Позиция синхронизирована')
      } catch {
        display('Нет связи с сервером')
      }
    }
  }
  function turn(kind: 'left' | 'right') {
    const a = moves().find((m) => m.kind === kind)
    if (a) void submit(a)
  }
  button('left').onclick = () => turn('left')
  button('right').onclick = () => turn('right')
  button('help').onclick = () => (help.hidden = !help.hidden)
  button('speed').onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1
    audio.setSpeed(speed)
    button('speed').textContent = speed + '×'
  }
  button('top').onclick = () => reset(true)
  button('reset').onclick = () => reset(false)
  button('new').onclick = () => {
    dialog.returnValue = ''
    dialog.showModal()
  }
  dialog.onclose = async () => {
    if (dialog.returnValue !== 'new') return
    busy = true
    sync('Новая партия…')
    try {
      state = await loadMatch(true)
      pulse.cancel(true)
      display()
    } catch {
      display('Нет связи с сервером')
    }
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || dialog.open) return
    if (e.code === 'Escape') pick(-1)
    if (e.code === 'KeyT' || e.code === 'KeyH') reset(e.code === 'KeyT')
    if (e.code === 'KeyQ') turn('left')
    if (e.code === 'KeyE') turn('right')
  })
  display()
  return (dt: number) => {
    models.update(dt)
    animate?.(dt * speed)
  }
}
