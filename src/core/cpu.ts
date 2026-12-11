// The BatPU-2 CPU and its devices, following the Batpu2-VM (AdoHTQ) semantics:
// flags, ports, the double-buffered screen with (0, 0) at the bottom left,
// the character and number displays and the controller.
//
// One thing follows the Minecraft build instead of the VM: button presses can
// be buffered until the program reads them (see setButtons). The VM only
// reports what is held at the moment of the read, and setting `controller`
// directly still behaves that way.
//
// Where the VM crashes (call stack overflow, RET with an empty stack, a bad
// character code, a full character buffer) this CPU pauses at the faulting
// instruction and explains, or with `faultPolicy = 'warn'` carries on the
// way the hardware would and counts a warning.

import { CHARSET, CHAR_COLUMNS, LATCHED_BUTTONS, PORT_BASE, ROM_SIZE, SCREEN_SIZE, STACK_DEPTH } from './isa'

export const StepResult = {
  Ok: 0,
  Halted: 1,
  Fault: 2,
  Breakpoint: 3,
} as const
export type StepResult = (typeof StepResult)[keyof typeof StepResult]

export type FaultKind = 'stack-overflow' | 'stack-underflow' | 'invalid-char' | 'char-overflow'

export interface Fault {
  kind: FaultKind
  /** Address of the faulting instruction. */
  pc: number
  message: string
  /** What happens if you resume. */
  resume: string
}

export type FaultPolicy = 'pause' | 'warn'

export const PORT_LOG_SIZE = 64

/** A small seeded PRNG (mulberry32) returning bytes. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) & 0xff
  }
}

export const mathRandomRng = (): number => Math.floor(Math.random() * 256)

export class Machine {
  readonly rom = new Uint16Array(ROM_SIZE)
  readonly regs = new Uint8Array(16)
  readonly ram = new Uint8Array(256)
  pc = 0
  zero = false
  carry = false
  readonly stack: number[] = []
  /** Instructions executed since reset. */
  cycles = 0
  halted = false

  /** Screen buffer being drawn (index y * 32 + x, y = 0 at the bottom). */
  readonly pending = new Uint8Array(SCREEN_SIZE * SCREEN_SIZE)
  /** What the screen shows. */
  readonly visible = new Uint8Array(SCREEN_SIZE * SCREEN_SIZE)
  pixelX = 0
  pixelY = 0
  /** Character codes written since the last clear (at most 10). */
  readonly chars: number[] = []
  /** Character codes on the display. */
  shownChars: number[] = []
  number = 0
  numberSigned = false
  numberBlank = false

  /** Controller byte (Start 128 … Left 1): what port 255 reads for as long as it is set. */
  controller = 0
  /** Button presses waiting for the next load from port 255, which reads and then clears them. */
  controllerLatch = 0
  /** The buttons down right now, as last given to setButtons. */
  buttonsHeld = 0
  rng: () => number = mathRandomRng

  faultPolicy: FaultPolicy = 'pause'
  /** The fault the CPU is paused at, if any. */
  fault: Fault | null = null
  warningCount = 0
  lastWarning: Fault | null = null

  /** Bumped whenever the visible screen, chars or number change. */
  displayVersion = 0

  /** Recent port accesses (ring buffer). */
  readonly logCycle = new Float64Array(PORT_LOG_SIZE)
  readonly logPc = new Uint16Array(PORT_LOG_SIZE)
  readonly logPort = new Uint8Array(PORT_LOG_SIZE)
  readonly logValue = new Uint8Array(PORT_LOG_SIZE)
  readonly logStore = new Uint8Array(PORT_LOG_SIZE)
  logHead = 0
  logCount = 0

  /** Loads a program (zero-filled to 1024 words) and resets. */
  load(words: ArrayLike<number>): void {
    this.rom.fill(0)
    const n = Math.min(words.length, ROM_SIZE)
    for (let i = 0; i < n; i++) this.rom[i] = words[i] & 0xffff
    this.reset()
  }

  reset(): void {
    this.regs.fill(0)
    this.ram.fill(0)
    this.pc = 0
    this.zero = false
    this.carry = false
    this.stack.length = 0
    this.cycles = 0
    this.halted = false
    this.pending.fill(0)
    this.visible.fill(0)
    this.pixelX = 0
    this.pixelY = 0
    this.chars.length = 0
    this.shownChars = []
    this.number = 0
    this.numberSigned = false
    this.numberBlank = false
    this.controllerLatch = 0
    this.fault = null
    this.warningCount = 0
    this.lastWarning = null
    this.logHead = 0
    this.logCount = 0
    this.displayVersion++
  }

  /** The number display's text ('' when blank). */
  numberText(): string {
    if (this.numberBlank) return ''
    return String(this.numberSigned ? (this.number << 24) >> 24 : this.number)
  }

  /** The character display's text, padded with underscores like the VM. */
  charText(): string {
    let s = ''
    for (const c of this.shownChars) s += c < CHARSET.length ? CHARSET[c] : ' '
    return s.padEnd(CHAR_COLUMNS, '_')
  }

  /**
   * Tells the controller which buttons are down (Start 128 … Left 1).
   *
   * With `buffered` it behaves like the Minecraft build. The D-pad reads only
   * while held. Pressing A, B, Select or Start sets a latch that the next load
   * from port 255 reads and resets, however short the press was; holding one
   * of them down does not press it again.
   *
   * Without it every button reads only while held, as in Batpu2-VM.
   */
  setButtons(held: number, buffered: boolean): void {
    held &= 0xff
    const pressed = held & ~this.buttonsHeld
    this.buttonsHeld = held
    if (buffered) {
      this.controller = held & ~LATCHED_BUTTONS
      this.controllerLatch |= pressed & LATCHED_BUTTONS
    } else {
      this.controller = held
      this.controllerLatch = 0
    }
  }

  private log(port: number, value: number, store: boolean): void {
    const i = this.logHead
    this.logCycle[i] = this.cycles
    this.logPc[i] = this.pc
    this.logPort[i] = port
    this.logValue[i] = value
    this.logStore[i] = store ? 1 : 0
    this.logHead = (i + 1) % PORT_LOG_SIZE
    if (this.logCount < PORT_LOG_SIZE) this.logCount++
  }

  private loadPort(port: number): number {
    let v = 0
    switch (port) {
      case 244:
        v = this.pending[this.pixelY * SCREEN_SIZE + this.pixelX]
        break
      case 254:
        v = this.rng() & 0xff
        break
      case 255:
        v = (this.controller | this.controllerLatch) & 0xff
        // The load is what resets the latches in the build.
        this.controllerLatch = 0
        break
    }
    this.log(port, v, false)
    return v
  }

  private storePort(port: number, v: number): void {
    this.log(port, v, true)
    switch (port) {
      case 240:
        this.pixelX = v & 31
        break
      case 241:
        this.pixelY = v & 31
        break
      case 242:
        this.pending[this.pixelY * SCREEN_SIZE + this.pixelX] = 1
        break
      case 243:
        this.pending[this.pixelY * SCREEN_SIZE + this.pixelX] = 0
        break
      case 245:
        this.visible.set(this.pending)
        this.displayVersion++
        break
      case 246:
        this.pending.fill(0)
        break
      case 247:
        // Faults (bad code, full buffer) are handled before we get here.
        if (this.chars.length < CHAR_COLUMNS) this.chars.push(v < CHARSET.length ? v : 0)
        break
      case 248:
        this.shownChars = this.chars.slice()
        this.displayVersion++
        break
      case 249:
        this.chars.length = 0
        break
      case 250:
        this.number = v
        this.numberBlank = false
        this.displayVersion++
        break
      case 251:
        this.numberBlank = true
        this.displayVersion++
        break
      case 252:
        this.numberSigned = true
        this.numberBlank = false
        this.displayVersion++
        break
      case 253:
        this.numberSigned = false
        this.numberBlank = false
        this.displayVersion++
        break
    }
  }

  /** Checks whether the instruction at PC would fault. */
  private faultAt(ins: number): Fault | null {
    const op = ins >>> 12
    const pc = this.pc
    if (op === 12 && this.stack.length >= STACK_DEPTH) {
      return {
        kind: 'stack-overflow',
        pc,
        message: `Call stack overflow: CAL with ${STACK_DEPTH} return addresses already on the stack`,
        resume: 'The hardware stack drops its oldest entry and the call goes ahead.',
      }
    }
    if (op === 13 && this.stack.length === 0) {
      return {
        kind: 'stack-underflow',
        pc,
        message: 'RET with an empty call stack',
        resume: 'Execution continues at address 0.',
      }
    }
    if (op === 15) {
      const offset = ((ins & 0xf) ^ 8) - 8
      const addr = (this.regs[(ins >>> 8) & 0xf] + offset) & 0xff
      if (addr === 247) {
        const v = this.regs[(ins >>> 4) & 0xf]
        if (v >= CHARSET.length) {
          return {
            kind: 'invalid-char',
            pc,
            message: `Invalid character code ${v} (codes are 0 to ${CHARSET.length - 1})`,
            resume: 'The character is written as a blank.',
          }
        }
        if (this.chars.length >= CHAR_COLUMNS) {
          return {
            kind: 'char-overflow',
            pc,
            message: `Character buffer overflow: it already holds ${CHAR_COLUMNS} characters`,
            resume: 'The character is dropped.',
          }
        }
      }
    }
    return null
  }

  /**
   * Runs up to `limit` instructions. Stops early on HLT, a fault (when the
   * policy is 'pause') or a breakpoint: before executing an instruction whose
   * address is set in `breakpoints`, except the very first one (so resuming
   * from a breakpoint moves on). `ignoreFault` lets the first instruction run
   * through its fault the hardware way (Resume after a fault).
   */
  run(
    limit: number,
    breakpoints: Uint8Array | null = null,
    ignoreFault = false,
  ): { executed: number; result: StepResult } {
    const rom = this.rom
    const regs = this.regs
    const ram = this.ram
    let executed = 0
    if (this.halted) return { executed, result: StepResult.Halted }
    while (executed < limit) {
      const pc = this.pc
      if (breakpoints !== null && executed > 0 && breakpoints[pc] === 1) {
        return { executed, result: StepResult.Breakpoint }
      }
      const ins = rom[pc]
      const op = ins >>> 12
      // Fault checks only for the three opcodes that can fault.
      if (op === 12 || op === 13 || (op === 15 && ((regs[(ins >>> 8) & 0xf] + (((ins & 0xf) ^ 8) - 8)) & 0xff) === 247)) {
        const f = this.faultAt(ins)
        if (f !== null && !(ignoreFault && executed === 0)) {
          if (this.faultPolicy === 'pause') {
            this.fault = f
            return { executed, result: StepResult.Fault }
          }
          this.warningCount++
          this.lastWarning = f
        }
      }
      this.fault = null
      let next = (pc + 1) & 1023
      switch (op) {
        case 0: // NOP
          break
        case 1: // HLT
          this.halted = true
          this.cycles++
          executed++
          return { executed, result: StepResult.Halted }
        case 2: {
          const s = regs[(ins >>> 8) & 0xf] + regs[(ins >>> 4) & 0xf]
          this.carry = s > 255
          regs[ins & 0xf] = s
          this.zero = (s & 0xff) === 0
          break
        }
        case 3: {
          const a = regs[(ins >>> 8) & 0xf]
          const b = regs[(ins >>> 4) & 0xf]
          this.carry = a >= b
          this.zero = a === b
          regs[ins & 0xf] = a - b
          break
        }
        case 4: {
          const r = ~(regs[(ins >>> 8) & 0xf] | regs[(ins >>> 4) & 0xf]) & 0xff
          regs[ins & 0xf] = r
          this.zero = r === 0
          this.carry = false
          break
        }
        case 5: {
          const r = regs[(ins >>> 8) & 0xf] & regs[(ins >>> 4) & 0xf]
          regs[ins & 0xf] = r
          this.zero = r === 0
          this.carry = false
          break
        }
        case 6: {
          const r = regs[(ins >>> 8) & 0xf] ^ regs[(ins >>> 4) & 0xf]
          regs[ins & 0xf] = r
          this.zero = r === 0
          this.carry = false
          break
        }
        case 7:
          regs[ins & 0xf] = regs[(ins >>> 8) & 0xf] >>> 1
          break
        case 8:
          regs[(ins >>> 8) & 0xf] = ins & 0xff
          break
        case 9: {
          const a = (ins >>> 8) & 0xf
          const s = regs[a] + (ins & 0xff)
          this.carry = s > 255
          regs[a] = s
          this.zero = (s & 0xff) === 0
          break
        }
        case 10:
          next = ins & 1023
          break
        case 11: {
          const cond = (ins >>> 10) & 3
          const take =
            cond === 0 ? this.zero : cond === 1 ? !this.zero : cond === 2 ? this.carry : !this.carry
          if (take) next = ins & 1023
          break
        }
        case 12:
          if (this.stack.length >= STACK_DEPTH) this.stack.shift()
          this.stack.push((pc + 1) & 1023)
          next = ins & 1023
          break
        case 13:
          next = this.stack.length > 0 ? (this.stack.pop() as number) : 0
          break
        case 14: {
          const addr = (regs[(ins >>> 8) & 0xf] + (((ins & 0xf) ^ 8) - 8)) & 0xff
          regs[(ins >>> 4) & 0xf] = addr < PORT_BASE ? ram[addr] : this.loadPort(addr)
          break
        }
        case 15: {
          const addr = (regs[(ins >>> 8) & 0xf] + (((ins & 0xf) ^ 8) - 8)) & 0xff
          const v = regs[(ins >>> 4) & 0xf]
          if (addr < PORT_BASE) ram[addr] = v
          else this.storePort(addr, v)
          break
        }
      }
      regs[0] = 0
      this.pc = next
      this.cycles++
      executed++
    }
    return { executed, result: StepResult.Ok }
  }

  /** Executes one instruction (Step), ignoring breakpoints. */
  step(ignoreFault = false): StepResult {
    return this.run(1, null, ignoreFault).result
  }

  /** Recent port accesses, oldest first. */
  portLog(): { cycle: number; pc: number; port: number; value: number; store: boolean }[] {
    const out = []
    const start = (this.logHead - this.logCount + PORT_LOG_SIZE) % PORT_LOG_SIZE
    for (let k = 0; k < this.logCount; k++) {
      const i = (start + k) % PORT_LOG_SIZE
      out.push({
        cycle: this.logCycle[i],
        pc: this.logPc[i],
        port: this.logPort[i],
        value: this.logValue[i],
        store: this.logStore[i] === 1,
      })
    }
    return out
  }
}
