import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const keys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
const editing = 'input,textarea,select,[contenteditable],[role="combobox"],[role="listbox"],[role="slider"]'

export class BoardCamera extends OrbitControls<T.PerspectiveCamera> {
  roll = 0
  private readonly listeners = new AbortController()
  private readonly held = new Set<string>()
  private readonly step = new T.Vector3()

  constructor(camera: T.PerspectiveCamera, canvas: HTMLCanvasElement) {
    super(camera)
    this.maxPolarAngle = Math.PI * 0.47
    this.minPolarAngle = 0.001
    this.minDistance = 2
    this.zoomToCursor = false
    this.screenSpacePanning = false
    // OrbitControls still handles touch gestures, wheel zoom and middle-button orbit.
    this.mouseButtons = { LEFT: null, MIDDLE: T.MOUSE.ROTATE, RIGHT: null }
    const { signal } = this.listeners
    const doc = canvas.ownerDocument
    let drag: PointerEvent | undefined
    let moved = false
    let rolling = false
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' || !e.isPrimary) return
        if (e.button === 1) {
          e.preventDefault()
          this.mouseButtons.MIDDLE = e.shiftKey ? null : T.MOUSE.ROTATE
          if (!e.shiftKey || !this.enableRotate) return
        } else if (e.button !== 0) return

        rolling = e.button === 1
        drag = e
        moved = false
      },
      { signal, capture: true },
    )
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!drag || e.pointerId !== drag.pointerId) return
        const dx = e.clientX - drag.clientX,
          dy = e.clientY - drag.clientY
        if (!moved && Math.hypot(dx, dy) <= 5) return
        if (!moved) this.dispatchEvent({ type: 'start' })
        moved = true
        if (rolling) {
          if (this.enableRotate) this.roll += (dx * Math.PI) / canvas.clientHeight
        } else {
          const scale =
            (2 * this.getDistance() * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / canvas.clientHeight
          this.translate(-dx * scale, dy * scale, true)
        }
        drag = e
        this.update()
      },
      { signal },
    )
    this.connect(canvas)
    const release = (e: PointerEvent) => {
      if (drag?.pointerId !== e.pointerId) return
      if (moved) this.dispatchEvent({ type: 'end' })
      drag = undefined
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(name, release, { signal })
    doc.addEventListener(
      'keydown',
      (e) => {
        if (
          !keys.has(e.code) ||
          e.defaultPrevented ||
          e.altKey ||
          e.metaKey ||
          e.ctrlKey ||
          e.isComposing ||
          doc.activeElement?.closest(editing) ||
          doc.querySelector('dialog[open],[aria-modal="true"],[role="listbox"]')
        )
          return
        e.preventDefault()
        this.held.add(e.code)
      },
      { signal },
    )
    doc.addEventListener('keyup', (e) => this.held.delete(e.code), { signal })
    const clear = () => this.held.clear()
    doc.addEventListener('focusin', clear, { signal })
    doc.defaultView?.addEventListener(
      'blur',
      () => {
        clear()
        drag = undefined
      },
      { signal },
    )
  }

  // Both ends of the sight line travel together, so the orbit target
  // always projects to the centre, even after zooming or rolling.
  private translate(x: number, y: number, drag: boolean) {
    const c = Math.cos(this.roll),
      s = Math.sin(this.roll)
    const forward = (x * s + y * c) / (drag ? Math.max(0.28, Math.cos(this.getPolarAngle())) : 1)
    this.step.set(x * c - y * s, 0, -forward).applyAxisAngle(this.object.up, this.getAzimuthalAngle())
    this.target.add(this.step)
    this.object.position.add(this.step)
  }

  advance(dt: number) {
    if (this.held.size) {
      const pressed = (key: string, arrow: string) => Number(this.held.has(key) || this.held.has(arrow))
      const x = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft')
      const y = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown')
      const speed = (this.getDistance() * 0.42 * dt) / Math.max(1, Math.hypot(x, y))
      if (x || y) {
        this.dispatchEvent({ type: 'start' })
        this.translate(x * speed, y * speed, false)
      }
    }
    this.update()
  }

  override update(dt?: number | null) {
    const changed = super.update(dt)
    if (this.roll) this.object.rotateZ(this.roll)
    return changed
  }

  override dispose() {
    this.listeners.abort()
    super.dispose()
  }
}
