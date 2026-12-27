/** 纯 Web Audio 程序化音效（无外部音频文件，全部合成） */
export class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuf: AudioBuffer | null = null
  muted = false
  private volume = 0.55

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    this.muted = this.volume <= 0
    if (this.master) this.master.gain.value = this.volume
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return null
      this.ctx = new Ctx()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.volume
      this.master.connect(this.ctx.destination)
      const len = this.ctx.sampleRate * 2
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noiseBuf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined)
    return this.ctx
  }

  unlock(): void {
    this.ensure()
  }

  private noiseBurst(duration: number, gainVal: number, filterFreq: number, delay = 0, type: BiquadFilterType = 'lowpass'): void {
    const ctx = this.ensure()
    if (!ctx || !this.master || !this.noiseBuf) return
    const t0 = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const filt = ctx.createBiquadFilter()
    filt.type = type
    filt.frequency.setValueAtTime(filterFreq, t0)
    filt.frequency.exponentialRampToValueAtTime(Math.max(120, filterFreq * 0.25), t0 + duration)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gainVal, t0)
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration)
    src.connect(filt).connect(g).connect(this.master)
    src.start(t0, Math.random() * 1.2, duration + 0.05)
  }

  private tone(freq: number, endFreq: number, duration: number, gainVal: number, type: OscillatorType = 'sine', delay = 0): void {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gainVal, t0)
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration)
    osc.connect(g).connect(this.master)
    osc.start(t0)
    osc.stop(t0 + duration + 0.02)
  }

  shot(distanceM: number, isPlayer: boolean, heavy = false): void {
    if (isPlayer) {
      this.noiseBurst(heavy ? 0.32 : 0.2, heavy ? 0.95 : 0.75, heavy ? 2600 : 4200)
      this.tone(heavy ? 150 : 180, 38, 0.16, 0.7, 'triangle')
      this.noiseBurst(0.08, 0.25, 6000, 0.01, 'bandpass')
    } else {
      const atten = Math.min(1, 26 / Math.max(8, distanceM))
      const delay = Math.min(0.6, distanceM / 340)
      this.noiseBurst(0.26, 0.55 * atten, Math.max(400, 3200 - distanceM * 25), delay)
      this.tone(130, 40, 0.14, 0.35 * atten, 'sine', delay)
    }
  }

  reload(): void {
    this.noiseBurst(0.05, 0.3, 5200, 0, 'bandpass')
    this.noiseBurst(0.06, 0.35, 3800, 0.35, 'bandpass')
    this.noiseBurst(0.05, 0.32, 4600, 0.72, 'bandpass')
  }

  footstep(volume = 0.16): void {
    this.noiseBurst(0.07, volume, 700 + Math.random() * 300, 0, 'lowpass')
  }

  hitmarker(kill: boolean, penetrated: boolean): void {
    this.tone(kill ? 1500 : penetrated ? 1150 : 780, 700, 0.07, 0.32, 'square')
    if (kill) this.tone(900, 300, 0.22, 0.32, 'triangle', 0.05)
  }

  playerHurt(): void {
    this.noiseBurst(0.18, 0.6, 900)
    this.tone(110, 45, 0.22, 0.5, 'sawtooth')
  }

  loot(): void {
    this.noiseBurst(0.14, 0.22, 3200, 0, 'bandpass')
    this.tone(620, 880, 0.09, 0.14, 'sine', 0.08)
  }

  searchStart(): void {
    this.noiseBurst(0.09, 0.22, 2400, 0, 'bandpass')
    this.tone(420, 560, 0.08, 0.1, 'sine', 0.05)
  }

  /** 搜刮声纹：半径越大声响越明显，提示玩家可能被 AI 听见 */
  searchNoise(radius: number): void {
    const loud = Math.min(1, radius / 24)
    this.noiseBurst(0.06, 0.08 + loud * 0.12, 1200 + loud * 1400, 0, 'bandpass')
  }

  searchFinish(): void {
    this.tone(640, 980, 0.12, 0.16, 'triangle')
  }

  searchCancel(): void {
    this.tone(360, 210, 0.12, 0.12, 'sine')
  }

  locked(): void {
    this.tone(210, 150, 0.1, 0.18, 'square')
    this.tone(160, 120, 0.12, 0.14, 'square', 0.11)
  }

  uiClick(): void {
    this.tone(880, 660, 0.04, 0.12, 'sine')
  }

  buy(): void {
    this.tone(980, 1320, 0.1, 0.18, 'triangle')
    this.tone(1320, 1760, 0.14, 0.16, 'triangle', 0.09)
  }

  doorUnlock(): void {
    this.tone(660, 660, 0.1, 0.25, 'sine')
    this.tone(990, 990, 0.14, 0.25, 'sine', 0.12)
    this.noiseBurst(0.15, 0.3, 1800, 0.26)
  }

  switchOn(): void {
    this.tone(220, 440, 0.3, 0.3, 'sawtooth')
    this.noiseBurst(0.2, 0.4, 1200, 0.05)
  }

  medUse(): void {
    this.noiseBurst(0.35, 0.2, 2400, 0, 'bandpass')
  }

  medDone(): void {
    this.tone(520, 780, 0.18, 0.2, 'sine')
  }

  extractBeep(remainingSec: number): void {
    if (Math.ceil(remainingSec * 2) % 2 === 0) this.tone(880, 880, 0.08, 0.14, 'sine')
  }

  extractWin(): void {
    const notes = [523, 659, 784, 1046]
    notes.forEach((n, i) => this.tone(n, n, 0.28, 0.24, 'triangle', i * 0.12))
  }

  death(): void {
    this.tone(220, 42, 1.1, 0.5, 'sawtooth')
    this.noiseBurst(0.7, 0.5, 600)
  }
}
