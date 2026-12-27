/**
 * 移动端触屏控制层：虚拟摇杆 + 右侧滑动视角 + 动作按钮。
 * 基于 Pointer Events，同时兼容真实触屏与自动化触屏模拟；不引入任何运行时依赖。
 */
export type TouchAction =
  | 'fire' | 'ads' | 'jump' | 'crouch' | 'sprint' | 'reload'
  | 'interact' | 'primary' | 'secondary' | 'inventory' | 'map'
  | 'med4' | 'med5' | 'med6' | 'med7'

export interface TouchHost {
  shouldShow: () => boolean
  move: (x: number, y: number) => void
  look: (dx: number, dy: number) => void
  action: (a: TouchAction, down: boolean) => void
}

interface ButtonDef {
  action: TouchAction
  label: string
  cls?: 'primary' | 'active'
}

const ACTION_BUTTONS: readonly ButtonDef[] = [
  { action: 'fire', label: '开火', cls: 'primary' },
  { action: 'ads', label: '开镜' },
  { action: 'interact', label: '搜刮 F' },
  { action: 'reload', label: '换弹' },
  { action: 'jump', label: '跳跃' },
  { action: 'crouch', label: '蹲伏' },
  { action: 'sprint', label: '冲刺' },
  { action: 'primary', label: '主枪 1' },
  { action: 'secondary', label: '副枪 2' },
  { action: 'med4', label: '绷带 4' },
  { action: 'med5', label: '急救 5' },
  { action: 'med6', label: '手术 6' },
  { action: 'med7', label: '止痛 7' },
]

const TOP_BUTTONS: readonly ButtonDef[] = [
  { action: 'inventory', label: '背包' },
  { action: 'map', label: '地图' },
]

function captureSafe(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // 合成 PointerEvent 可能没有活跃指针，忽略捕获失败，仍照常处理拖拽
  }
}

export class TouchControls {
  readonly root: HTMLElement
  private knob: HTMLElement
  private stick: HTMLElement
  private lastVisible: boolean | null = null
  private stickPointer: number | null = null
  private lookPointer: number | null = null
  private lookLast = { x: 0, y: 0 }
  private pressed = new Set<TouchAction>()

  constructor(parent: HTMLElement, private host: TouchHost) {
    this.root = document.createElement('div')
    this.root.className = 'tc-layer'
    this.root.dataset.testid = 'touch-controls'
    this.root.innerHTML = `
      <div class="tc-look" data-tc="look" aria-label="滑动视角"></div>
      <div class="tc-stick" data-tc="stick"><div class="tc-stick-knob"></div></div>
      <div class="tc-actions">${ACTION_BUTTONS.map((b) =>
        `<button type="button" class="tc-btn ${b.cls ?? ''}" data-tc="${b.action}">${b.label}</button>`).join('')}</div>
      <div class="tc-top">${TOP_BUTTONS.map((b) =>
        `<button type="button" class="tc-btn wide" data-tc="${b.action}">${b.label}</button>`).join('')}</div>
    `
    parent.appendChild(this.root)
    this.stick = this.root.querySelector('.tc-stick')!
    this.knob = this.root.querySelector('.tc-stick-knob')!

    this.bindStick()
    this.bindLook()
    this.bindButtons()
    this.syncVisible()
  }

  get visible(): boolean {
    return this.root.style.display !== 'none'
  }

  syncVisible(): void {
    const show = this.host.shouldShow()
    if (show === this.lastVisible) return
    this.lastVisible = show
    this.root.style.display = show ? 'block' : 'none'
    if (!show) this.reset()
  }

  reset(): void {
    this.stickPointer = null
    this.lookPointer = null
    this.knob.style.transform = 'translate(0px, 0px)'
    this.pressed.clear()
    this.root.querySelectorAll<HTMLElement>('.tc-btn.active').forEach((el) => el.classList.remove('active'))
    this.host.move(0, 0)
    for (const a of ['fire', 'ads', 'sprint', 'jump'] as const) this.host.action(a, false)
  }

  private bindStick(): void {
    const update = (ev: PointerEvent) => {
      const r = this.stick.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const max = r.width * 0.36
      let dx = ev.clientX - cx
      let dy = ev.clientY - cy
      const dist = Math.hypot(dx, dy)
      if (dist > max) {
        dx = (dx / dist) * max
        dy = (dy / dist) * max
      }
      this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`
      this.host.move(dx / max, -dy / max)
    }
    this.stick.addEventListener('pointerdown', (ev) => {
      ev.preventDefault()
      captureSafe(this.stick, ev.pointerId)
      this.stickPointer = ev.pointerId
      update(ev)
    })
    this.stick.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.stickPointer) return
      ev.preventDefault()
      update(ev)
    })
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== this.stickPointer) return
      this.stickPointer = null
      this.knob.style.transform = 'translate(0px, 0px)'
      this.host.move(0, 0)
    }
    this.stick.addEventListener('pointerup', end)
    this.stick.addEventListener('pointercancel', end)
  }

  private bindLook(): void {
    const area = this.root.querySelector<HTMLElement>('.tc-look')!
    area.addEventListener('pointerdown', (ev) => {
      ev.preventDefault()
      captureSafe(area, ev.pointerId)
      this.lookPointer = ev.pointerId
      this.lookLast = { x: ev.clientX, y: ev.clientY }
    })
    area.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.lookPointer) return
      ev.preventDefault()
      this.host.look(ev.clientX - this.lookLast.x, ev.clientY - this.lookLast.y)
      this.lookLast = { x: ev.clientX, y: ev.clientY }
    })
    const end = (ev: PointerEvent) => {
      if (ev.pointerId === this.lookPointer) this.lookPointer = null
    }
    area.addEventListener('pointerup', end)
    area.addEventListener('pointercancel', end)
  }

  private bindButtons(): void {
    for (const btn of this.root.querySelectorAll<HTMLButtonElement>('.tc-btn')) {
      const action = btn.dataset['tc'] as TouchAction | undefined
      if (!action) continue
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault()
        captureSafe(btn, ev.pointerId)
        this.pressed.add(action)
        if (action === 'fire' || action === 'ads' || action === 'sprint') btn.classList.add('active')
        this.host.action(action, true)
      })
      const up = (ev: PointerEvent) => {
        if (!this.pressed.has(action)) return
        ev.preventDefault()
        this.pressed.delete(action)
        if (action === 'fire' || action === 'ads' || action === 'sprint') btn.classList.remove('active')
        this.host.action(action, false)
      }
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
    }
  }
}
