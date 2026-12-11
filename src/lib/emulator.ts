// The running emulator: one Machine, a requestAnimationFrame loop that runs it
// at the chosen speed (batched per frame, breakpoints exact), the controller
// (keyboard and touch), and a subscription for the UI.

import { Machine, StepResult, mathRandomRng, seededRng, type Fault, type FaultPolicy } from '@/core/cpu'
import { CONTROLLER, ROM_SIZE } from '@/core/isa'

export type Status = 'empty' | 'ready' | 'running' | 'paused' | 'breakpoint' | 'halted' | 'fault'

export interface LoadedProgram {
  name: string
  words: Uint16Array
  /** Source line of each address (from the editor text that was assembled). */
  addressToLine: number[]
  lineToAddress: Map<number, number>
  /** Label names by address, for the call stack. */
  labelAt: Map<number, string>
  /** The source text that was assembled (to tell when the editor has moved on). */
  source: string
}

export type Speed = number | 'max'

/** Pacing presets for the real hardware (approximate). */
export const SPEED_PRESETS: { label: string; value: number; note: string }[] = [
  { label: 'Vanilla Minecraft', value: 0.1, note: '≈ 0.1 instructions/s (one every 10 s)' },
  { label: 'Carpet, tick rate 500', value: 2.5, note: '≈ 2.5 instructions/s' },
  { label: 'MCHPRS', value: 1000, note: 'Rough estimate; depends on the server and its rtps' },
]

export const MIN_SPEED = 0.1
export const MAX_SPEED = 100_000

type Listener = () => void

class Emulator {
  readonly machine = new Machine()
  status: Status = 'empty'
  speed: Speed = 1000
  program: LoadedProgram | null = null
  /** Breakpoints by address. */
  readonly breakpoints = new Uint8Array(ROM_SIZE)
  /** Measured instructions per second while running. */
  measuredIps = 0
  /** Bumped on every change the UI should show. */
  version = 0
  rngSeed: number | null = null
  /** Buffer A, B, Select and Start until the program reads them, like the Minecraft build. */
  buttonLatch = true
  message = ''

  /** Register and RAM values before the last step or UI refresh, for change highlights. */
  prevRegs = new Uint8Array(16)
  prevRam = new Uint8Array(256)
  prevZero = false
  prevCarry = false

  private keyBits = 0
  private touchBits = new Map<number, number>()
  private listeners = new Set<Listener>()
  private raf = 0
  private lastTime = 0
  private budget = 0
  private resumeThroughFault = false
  private stepOver: { target: number; depth: number } | null = null
  private ipsWindow: { t: number; c: number }[] = []

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getVersion = (): number => this.version

  notify() {
    this.emit()
  }

  private emit() {
    this.version++
    for (const fn of this.listeners) fn()
  }

  private snapshot() {
    const m = this.machine
    this.prevRegs.set(m.regs)
    this.prevRam.set(m.ram)
    this.prevZero = m.zero
    this.prevCarry = m.carry
  }

  setFaultPolicy(p: FaultPolicy) {
    this.machine.faultPolicy = p
  }

  setButtonLatch(on: boolean) {
    if (on === this.buttonLatch) return
    this.buttonLatch = on
    this.updateController()
    this.emit()
  }

  setRngSeed(seed: number | null) {
    this.rngSeed = seed
    this.machine.rng = seed === null ? mathRandomRng : seededRng(seed)
  }

  load(program: LoadedProgram) {
    this.pause()
    this.program = program
    this.machine.load(program.words)
    this.setRngSeed(this.rngSeed)
    this.status = 'ready'
    this.message = `Loaded ${program.words.length} instruction${program.words.length === 1 ? '' : 's'}`
    this.snapshot()
    this.emit()
  }

  unload() {
    this.pause()
    this.program = null
    this.machine.load([])
    this.status = 'empty'
    this.message = ''
    this.emit()
  }

  setBreakpoints(addresses: Iterable<number>) {
    this.breakpoints.fill(0)
    for (const a of addresses) if (a >= 0 && a < ROM_SIZE) this.breakpoints[a] = 1
  }

  setSpeed(speed: Speed) {
    this.speed = speed
    this.budget = 0
    this.emit()
  }

  get running(): boolean {
    return this.status === 'running'
  }

  reset() {
    if (!this.program) return
    const wasRunning = this.running
    this.stopLoop()
    this.machine.reset()
    this.setRngSeed(this.rngSeed)
    this.resumeThroughFault = false
    this.stepOver = null
    this.status = 'ready'
    this.message = 'Reset'
    this.snapshot()
    if (wasRunning) this.run()
    else this.emit()
  }

  run() {
    if (!this.program || this.running) return
    if (this.status === 'halted') {
      this.machine.reset()
      this.setRngSeed(this.rngSeed)
    }
    this.resumeThroughFault = this.status === 'fault'
    this.status = 'running'
    this.message = ''
    this.startLoop()
    this.emit()
  }

  pause() {
    if (!this.running) return
    this.stopLoop()
    this.stepOver = null
    this.status = 'paused'
    this.message = 'Paused'
    this.emit()
  }

  toggleRun() {
    if (this.running) this.pause()
    else this.run()
  }

  step() {
    if (!this.program) return
    if (this.running) {
      this.pause()
      return
    }
    if (this.status === 'halted') {
      this.machine.reset()
      this.setRngSeed(this.rngSeed)
    }
    this.snapshot()
    const r = this.machine.run(1, null, this.status === 'fault')
    this.afterRun(r.result)
    if (r.result === StepResult.Ok) {
      this.status = 'paused'
      this.message = ''
    }
    this.emit()
  }

  /** Steps over a CAL (runs until it returns); otherwise a plain step. */
  stepOverCall() {
    if (!this.program || this.running) return
    const m = this.machine
    if (this.status === 'halted' || m.rom[m.pc] >>> 12 !== 12) {
      this.step()
      return
    }
    this.stepOver = { target: (m.pc + 1) & 1023, depth: m.stack.length }
    this.run()
  }

  /** Hands the held keys and touches to the machine's controller. */
  private updateController() {
    let bits = this.keyBits
    for (const b of this.touchBits.values()) bits |= b
    const m = this.machine
    const before = m.buttonsHeld | (m.controllerLatch << 8)
    m.setButtons(bits, this.buttonLatch)
    // Nothing will read a press made with no program loaded or after HLT
    // (running again resets), so don't leave it waiting.
    if (!this.program || m.halted) m.controllerLatch = 0
    if ((m.buttonsHeld | (m.controllerLatch << 8)) !== before) this.emit()
  }

  setKey(code: string, down: boolean): boolean {
    const button = CONTROLLER.find((b) => b.codes.includes(code))
    if (!button) return false
    if (down) this.keyBits |= button.bit
    else this.keyBits &= ~button.bit
    this.updateController()
    return true
  }

  setTouch(pointerId: number, bits: number) {
    if (bits === 0) this.touchBits.delete(pointerId)
    else this.touchBits.set(pointerId, bits)
    this.updateController()
  }

  releaseAll() {
    this.keyBits = 0
    this.touchBits.clear()
    this.updateController()
  }

  private startLoop() {
    this.lastTime = performance.now()
    this.budget = 0
    this.ipsWindow = [{ t: this.lastTime, c: this.machine.cycles }]
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.frame)
  }

  private stopLoop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.measuredIps = 0
  }

  private frame = (now: number) => {
    if (!this.running) return
    const dt = Math.min(now - this.lastTime, 250)
    this.lastTime = now
    this.snapshot()
    let bp = this.breakpoints
    if (this.stepOver) {
      bp = this.breakpoints.slice()
      bp[this.stepOver.target] = 1
    }
    let result: StepResult = StepResult.Ok
    const m = this.machine
    if (this.speed === 'max' || this.stepOver) {
      const deadline = performance.now() + 12
      do {
        const r = m.run(50_000, bp, this.resumeThroughFault)
        if (r.executed > 0) this.resumeThroughFault = false
        result = r.result
        if (result === StepResult.Breakpoint && this.stepOver) {
          const so = this.stepOver
          if (m.pc === so.target && m.stack.length <= so.depth) {
            this.stepOver = null
            this.status = 'paused'
            this.message = ''
            this.stopLoop()
            this.emit()
            return
          }
          if (this.breakpoints[m.pc] !== 1) {
            // Our temporary breakpoint inside a recursive call: keep going.
            const r2 = m.run(1, null)
            result = r2.result
            if (result !== StepResult.Ok) break
            continue
          }
        }
        if (result !== StepResult.Ok) break
      } while (performance.now() < deadline)
    } else {
      this.budget += (dt / 1000) * this.speed
      // Don't try to catch up after a stall.
      this.budget = Math.min(this.budget, Math.max(1, this.speed * 0.25))
      const n = Math.floor(this.budget)
      if (n > 0) {
        const r = m.run(n, bp, this.resumeThroughFault)
        if (r.executed > 0) this.resumeThroughFault = false
        this.budget -= r.executed
        result = r.result
        if (result !== StepResult.Ok) this.budget = 0
      }
    }
    this.ipsWindow.push({ t: now, c: m.cycles })
    while (this.ipsWindow.length > 2 && now - this.ipsWindow[0].t > 1000) this.ipsWindow.shift()
    const first = this.ipsWindow[0]
    this.measuredIps = now > first.t ? ((m.cycles - first.c) * 1000) / (now - first.t) : 0
    if (result !== StepResult.Ok) {
      this.stopLoop()
      this.stepOver = null
      this.afterRun(result)
    }
    this.emit()
    if (this.running) this.raf = requestAnimationFrame(this.frame)
  }

  private afterRun(result: StepResult) {
    const m = this.machine
    switch (result) {
      case StepResult.Halted:
        this.status = 'halted'
        this.message = 'Halted'
        break
      case StepResult.Breakpoint:
        this.status = 'breakpoint'
        this.message = `Breakpoint at address ${m.pc}`
        break
      case StepResult.Fault:
        this.status = 'fault'
        this.message = m.fault?.message ?? 'Fault'
        break
    }
  }

  /** The source line of the instruction at PC, if known. */
  currentLine(): number | null {
    if (!this.program || this.status === 'empty') return null
    const pc = this.machine.pc
    return pc < this.program.addressToLine.length ? this.program.addressToLine[pc] : null
  }

  fault(): Fault | null {
    return this.status === 'fault' ? this.machine.fault : null
  }
}

export const emulator = new Emulator()

if (import.meta.env.DEV || import.meta.env.MODE === 'test' || typeof window !== 'undefined') {
  // Exposed for end-to-end tests and the curious.
  ;(globalThis as unknown as { __batpu2: Emulator }).__batpu2 = emulator
}
