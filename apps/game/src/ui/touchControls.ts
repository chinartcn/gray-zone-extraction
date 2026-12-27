/**
 * 移动端触屏控制层（精简版）：虚拟摇杆（推满自动冲刺）+ 右侧滑动视角 + 合并动作键。
 * 默认常驻 8 个按钮（背包/地图 + 6 个动作），换弹与蹲伏收纳进「更多操作」抽屉。
 */
export type TouchAction =
  | 'fire' | 'ads' | 'jump' | 'crouch' | 'sprint' | 'reload'
  | 'interact' | 'swap' | 'inventory' | 'map' | 'med'

export interface TouchHost {
  shouldShow: () => boolean
  move: (x: number, y: number) => void
  look: (dx: number, dy: number) => void
  action: (a: TouchAction, down: boolean) => void
  medWheel?: (phase: 'start' | 'move' | 'end' | 'cancel', x: number, y: number) => void
  interactReady?: () => boolean
  crouchActive?: () => boolean
}

interface ButtonDef {
  action: TouchAction
  label: string
  sub?: string
  cls?: string
}

const CORE_RIGHT: readonly ButtonDef[] = [
  { action: 'ads', label: '开镜' },
  { action: 'interact', label: '搜刮' },
  { action: 'jump', label: '跳跃' },
  { action: 'swap', label: '切枪' },
  { action: 'med', label: '治疗', sub: '长按选药' },
  { action: 'fire', label: '开火', cls: 'primary' },
]

const SECONDARY_DRAWER: readonly ButtonDef[] = [
  { action: 'reload', label: '换弹' },
  { action: 'crouch', label: '蹲伏' },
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

function renderButtons(list: readonly ButtonDef[], extraClass = ''): string {
  return list.map((b) =>
    `<button type="button" class="tc-btn ${b.cls ?? ''} ${extraClass}" data-tc="${b.action}">${b.label}${b.sub ? `<small class="tc-sub">${b.sub}</small>` : ''}</button>`).join('')
}

export class TouchControls {
  readonly root: HTMLElement
  private knob: HTMLElement
  private stick: HTMLElement
  private drawer: HTMLElement
  private moreBtn: HTMLButtonElement
  private lastVisible: boolean | null = null
  private stickPointer: number | null = null
  private lookPointer: number | null = null
  private lookLast = { x: 0, y: 0 }
  private pressed = new Set<TouchAction>()
  private adsOn = false
  private stickSprint = false
  private medPointer: number | null = null
  private medTimer: ReturnType<typeof setTimeout> | null = null
  private medPos = { x: 0, y: 0 }
  private medOrigin = { x: 0, y: 0 }
  private medLong = false
  private medCancel = false

  constructor(parent: HTMLElement, private host: TouchHost) {
    this.root = document.createElement('div')
    this.root.className = 'tc-layer'
    this.root.dataset.testid = 'touch-controls'
    this.root.innerHTML = `
      <div class="tc-look" data-tc="look" aria-label="滑动视角"></div>
      <div class="tc-stick" data-tc="stick"><div class="tc-stick-knob"></div><span class="tc-stick-hint">推满冲刺</span></div>
      <div class="tc-right-stack">
        <div class="tc-drawer">${renderButtons(SECONDARY_DRAWER, 'compact')}</div>
        <button type="button" class="tc-more" data-testid="touch-more-btn" aria-expanded="false">更多 ▾</button>
        <div class="tc-actions">${renderButtons(CORE_RIGHT)}</div>
      </div>
      <div class="tc-top">${renderButtons(TOP_BUTTONS, 'wide')}</div>
    `
    parent.appendChild(this.root)
    this.stick = this.root.querySelector('.tc-stick')!
    this.knob = this.root.querySelector('.tc-stick-knob')!
    this.drawer = this.root.querySelector('.tc-drawer')!
    this.moreBtn = this.root.querySelector('.tc-more')!

    this.bindStick()
    this.bindLook()
    this.bindButtons()
    this.bindMore()
    this.syncVisible()
  }

  get visible(): boolean {
    return this.root.style.display !== 'none'
  }

  syncVisible(): void {
    const show = this.host.shouldShow()
    if (show !== this.lastVisible) {
      this.lastVisible = show
      this.root.style.display = show ? 'block' : 'none'
      if (!show) this.reset()
    }
    if (show) {
      const interact = this.root.querySelector<HTMLElement>('[data-tc="interact"]')
      interact?.classList.toggle('ready', Boolean(this.host.interactReady?.()))
      const crouch = this.root.querySelector<HTMLElement>('[data-tc="crouch"]')
      crouch?.classList.toggle('active', Boolean(this.host.crouchActive?.()))
    }
  }

  /** 外部状态清理时同步开镜高亮（不重复回调 host） */
  setAdsState(active: boolean): void {
    this.adsOn = active
    const btn = this.root.querySelector('[data-tc="ads"]')
    btn?.classList.toggle('active', active)
  }

  reset(): void {
    if (this.medTimer !== null) clearTimeout(this.medTimer)
    this.medTimer = null
    if (this.medLong) this.host.medWheel?.('cancel', 0, 0)
    this.medPointer = null
    this.medLong = false
    this.medCancel = false
    this.stickPointer = null
    this.lookPointer = null
    this.knob.style.transform = 'translate(0px, 0px)'
    this.pressed.clear()
    this.setStickSprint(false)
    this.setAdsState(false)
    this.drawer.classList.remove('open')
    this.moreBtn.setAttribute('aria-expanded', 'false')
    this.moreBtn.textContent = '更多 ▾'
    this.root.querySelectorAll<HTMLElement>('.tc-btn.active').forEach((el) => el.classList.remove('active'))
    this.host.move(0, 0)
    for (const a of ['fire', 'sprint', 'jump'] as const) this.host.action(a, false)
    this.host.action('ads', false)
  }

  private setStickSprint(on: boolean): void {
    if (this.stickSprint === on) return
    this.stickSprint = on
    this.stick.classList.toggle('sprinting', on)
    this.host.action('sprint', on)
  }

  private bindMore(): void {
    this.moreBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault()
      ev.stopPropagation()
      const open = this.drawer.classList.toggle('open')
      this.moreBtn.setAttribute('aria-expanded', String(open))
      this.moreBtn.textContent = open ? '收起 ▴' : '更多 ▾'
    })
  }

  private bindStick(): void {
    const update = (ev: PointerEvent) => {
      const r = this.stick.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const max = r.width * 0.36
      const rawDx = ev.clientX - cx
      const rawDy = ev.clientY - cy
      const rawDist = Math.hypot(rawDx, rawDy)
      const mag = Math.min(1, rawDist / max)
      let dx = rawDx
      let dy = rawDy
      if (rawDist > max && rawDist > 0) {
        dx = (rawDx / rawDist) * max
        dy = (rawDy / rawDist) * max
      }
      this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`
      this.host.move(dx / max, -dy / max)
      // 摇杆推向外圈（≥88%）且明显向前时自动冲刺，省掉独立冲刺键
      this.setStickSprint(mag >= 0.88 && (-dy / max) > 0.35)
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
      this.setStickSprint(false)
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

      // 治疗键特殊手势：短按智能治疗，长按 ≥260ms 呼出药品轮盘并拖动选药
      if (action === 'med') {
        const clearMedTimer = () => {
          if (this.medTimer !== null) clearTimeout(this.medTimer)
          this.medTimer = null
        }
        btn.addEventListener('pointerdown', (ev) => {
          ev.preventDefault()
          captureSafe(btn, ev.pointerId)
          this.medPointer = ev.pointerId
          this.medLong = false
          this.medCancel = false
          this.medPos = { x: ev.clientX, y: ev.clientY }
          this.medOrigin = { x: ev.clientX, y: ev.clientY }
          btn.classList.add('active')
          clearMedTimer()
          this.medTimer = setTimeout(() => {
            this.medTimer = null
            if (this.medPointer === null || this.medCancel) return
            this.medLong = true
            this.host.medWheel?.('start', this.medOrigin.x, this.medOrigin.y)
          }, 260)
        })
        btn.addEventListener('pointermove', (ev) => {
          if (ev.pointerId !== this.medPointer) return
          this.medPos = { x: ev.clientX, y: ev.clientY }
          if (this.medLong) {
            this.host.medWheel?.('move', ev.clientX, ev.clientY)
          } else if (Math.hypot(ev.clientX - this.medOrigin.x, ev.clientY - this.medOrigin.y) > 28) {
            this.medCancel = true
            clearMedTimer()
          }
        })
        const medEnd = (ev: PointerEvent) => {
          if (ev.pointerId !== this.medPointer) return
          clearMedTimer()
          btn.classList.remove('active')
          const wasLong = this.medLong
          const cancelled = this.medCancel || ev.type === 'pointercancel'
          this.medPointer = null
          this.medLong = false
          this.medCancel = false
          if (wasLong) this.host.medWheel?.(cancelled ? 'cancel' : 'end', ev.clientX, ev.clientY)
          else if (!cancelled) this.host.action('med', true)
        }
        btn.addEventListener('pointerup', medEnd)
        btn.addEventListener('pointercancel', medEnd)
        continue
      }

      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault()
        captureSafe(btn, ev.pointerId)
        if (action === 'ads') {
          this.adsOn = !this.adsOn
          btn.classList.toggle('active', this.adsOn)
          this.host.action('ads', this.adsOn)
          return
        }
        this.pressed.add(action)
        if (action === 'fire' || action === 'sprint') btn.classList.add('active')
        this.host.action(action, true)
      })
      const up = (ev: PointerEvent) => {
        if (action === 'ads' || !this.pressed.has(action)) return
        ev.preventDefault()
        this.pressed.delete(action)
        if (action === 'fire' || action === 'sprint') btn.classList.remove('active')
        this.host.action(action, false)
      }
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
    }
  }
}
