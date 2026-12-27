/**
 * 移动端强制横屏守卫：
 * 1. 支持 Screen Orientation API 的浏览器（Android Chrome 等）尝试锁定 landscape；
 * 2. iOS Safari 等不支持原生锁定的环境，在竖屏时显示全屏横屏引导遮罩，并提供“全屏并锁定横屏”按钮；
 * 3. 竖屏遮罩期间外部可暂停对局推进，避免玩家旋转手机时被 AI 击杀。
 */
export function isPortraitViewport(width: number, height: number): boolean {
  return height > width
}

interface LockableOrientation {
  lock?: (mode: string) => Promise<void> | void
  unlock?: () => void
}

export interface LandscapeGuardOptions {
  isTouchEnabled: () => boolean
  onBlockedChange?: (blocked: boolean) => void
}

export class MobileLandscapeGuard {
  readonly overlay: HTMLElement
  private blocked = false
  private lockFailedHint = ''

  constructor(private opts: LandscapeGuardOptions) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'landscape-overlay'
    this.overlay.dataset.testid = 'landscape-overlay'
    this.overlay.style.display = 'none'
    this.overlay.innerHTML = `
      <div class="landscape-card" role="dialog" aria-label="请横屏游玩">
        <div class="phone-rotate-icon" aria-hidden="true"><span></span></div>
        <h2>请横屏游玩</h2>
        <p class="lo-main">移动端已启用横屏模式。请将手机横向旋转，游戏会自动继续。</p>
        <p class="lo-sub">竖屏等待期间战局已暂停，不会受到 AI 攻击。</p>
        <button type="button" class="landscape-lock-btn" data-testid="landscape-lock-btn">全屏并锁定横屏</button>
        <p class="lo-tip" data-testid="landscape-tip">若点击后仍未旋转，请手动横置手机（iPhone 需关闭系统“竖排方向锁定”）。</p>
      </div>
    `
    document.body.appendChild(this.overlay)
    this.overlay.querySelector('.landscape-lock-btn')!.addEventListener('click', () => {
      void this.requestLandscapeLock(true)
    })

    const onResize = () => this.refresh()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    screen.orientation?.addEventListener?.('change', onResize)
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement && !this.isPortrait()) void this.lockOrientationSafe()
      this.refresh()
    })
    this.refresh()
  }

  get isBlocking(): boolean {
    return this.blocked
  }

  private isPortrait(): boolean {
    return isPortraitViewport(window.innerWidth, window.innerHeight)
  }

  refresh(): void {
    const next = this.opts.isTouchEnabled() && this.isPortrait()
    this.overlay.style.display = next ? 'flex' : 'none'
    document.body.classList.toggle('landscape-blocked', next)
    if (next !== this.blocked) {
      this.blocked = next
      this.opts.onBlockedChange?.(next)
    }
    if (!next && document.fullscreenElement) void this.lockOrientationSafe()
  }

  /** 在用户点击等手势内调用：尝试原生锁定横屏（可选同时进入全屏） */
  async requestLandscapeLock(withFullscreen: boolean): Promise<void> {
    if (withFullscreen && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen()
      } catch {
        // 部分浏览器/iframe 禁止非系统全屏，忽略并继续尝试屏幕锁定
      }
    }
    await this.lockOrientationSafe()
    this.refresh()
  }

  private async lockOrientationSafe(): Promise<void> {
    try {
      const so = screen.orientation as ScreenOrientation & LockableOrientation
      if (!so || typeof so.lock !== 'function') {
        this.lockFailedHint = 'unsupported'
        return
      }
      await Promise.resolve(so.lock('landscape'))
      this.lockFailedHint = ''
    } catch {
      this.lockFailedHint = 'rejected'
      // iOS 或不支持未全屏锁定的环境由竖屏遮罩引导
    }
  }

  get lastLockResult(): string {
    return this.lockFailedHint
  }
}
