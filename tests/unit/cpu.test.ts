import { describe, expect, it } from 'vitest'
import { assemble } from '../../src/core/assembler'
import { Machine, StepResult, seededRng } from '../../src/core/cpu'
import { LATCHED_BUTTONS } from '../../src/core/isa'

/** Assembles and loads a program. */
function machine(source: string): Machine {
  const r = assemble(source)
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.line + 1}: ${d.message}`).join('\n'))
  const m = new Machine()
  m.load(r.words)
  return m
}

/** Runs until HLT (or a limit). */
function run(m: Machine, limit = 100_000): StepResult {
  return m.run(limit).result
}

/** Sets registers, then runs one instruction. */
function exec(ins: string, regs: Record<number, number> = {}, flags?: { zero?: boolean; carry?: boolean }) {
  const m = machine(ins)
  for (const [r, v] of Object.entries(regs)) m.regs[Number(r)] = v
  if (flags?.zero !== undefined) m.zero = flags.zero
  if (flags?.carry !== undefined) m.carry = flags.carry
  m.step()
  return m
}

describe('arithmetic and logic', () => {
  it('ADD adds and sets carry past 255', () => {
    let m = exec('add r1 r2 r3', { 1: 100, 2: 27 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([127, false, false])
    m = exec('add r1 r2 r3', { 1: 200, 2: 100 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([44, false, true])
    m = exec('add r1 r2 r3', { 1: 255, 2: 1 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, true])
    m = exec('add r1 r2 r3', { 1: 0, 2: 0 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, false])
    m = exec('add r1 r2 r3', { 1: 255, 2: 0 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([255, false, false])
  })

  it('SUB sets carry when there is no borrow (A >= B) and zero when A == B', () => {
    let m = exec('sub r1 r2 r3', { 1: 10, 2: 3 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([7, false, true])
    m = exec('sub r1 r2 r3', { 1: 3, 2: 10 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([249, false, false])
    m = exec('sub r1 r2 r3', { 1: 42, 2: 42 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, true])
    m = exec('sub r1 r2 r3', { 1: 0, 2: 255 })
    expect([m.regs[3], m.zero, m.carry]).toEqual([1, false, false])
  })

  it('NOR, AND, XOR set zero and always clear carry', () => {
    let m = exec('nor r1 r2 r3', { 1: 0b1010_0000, 2: 0b0000_0101 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0b0101_1010, false, false])
    m = exec('nor r1 r2 r3', { 1: 255, 2: 0 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, false])
    m = exec('and r1 r2 r3', { 1: 0b1100, 2: 0b1010 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0b1000, false, false])
    m = exec('and r1 r2 r3', { 1: 0b1100, 2: 0b0011 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, false])
    m = exec('xor r1 r2 r3', { 1: 0b1100, 2: 0b1010 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0b0110, false, false])
    m = exec('xor r1 r2 r3', { 1: 77, 2: 77 }, { carry: true })
    expect([m.regs[3], m.zero, m.carry]).toEqual([0, true, false])
  })

  it('RSH shifts right logically and leaves the flags alone', () => {
    let m = exec('rsh r1 r2', { 1: 0b1000_0001 }, { zero: true, carry: true })
    expect([m.regs[2], m.zero, m.carry]).toEqual([0b0100_0000, true, true])
    m = exec('rsh r1 r2', { 1: 1 }, { zero: false, carry: false })
    expect([m.regs[2], m.zero, m.carry]).toEqual([0, false, false])
  })

  it('LDI loads a byte and leaves the flags alone', () => {
    let m = exec('ldi r5 200', {}, { zero: true, carry: true })
    expect([m.regs[5], m.zero, m.carry]).toEqual([200, true, true])
    m = exec('ldi r5 -1')
    expect(m.regs[5]).toBe(255)
    m = exec('ldi r5 0', { 5: 9 }, { zero: false })
    expect([m.regs[5], m.zero]).toEqual([0, false])
  })

  it('ADI adds a byte immediate with carry and zero', () => {
    let m = exec('adi r1 5', { 1: 10 })
    expect([m.regs[1], m.zero, m.carry]).toEqual([15, false, false])
    m = exec('adi r1 -1', { 1: 10 })
    expect([m.regs[1], m.zero, m.carry]).toEqual([9, false, true])
    m = exec('adi r1 -1', { 1: 0 })
    expect([m.regs[1], m.zero, m.carry]).toEqual([255, false, false])
    m = exec('adi r1 1', { 1: 255 })
    expect([m.regs[1], m.zero, m.carry]).toEqual([0, true, true])
    m = exec('dec r1', { 1: 1 })
    expect([m.regs[1], m.zero, m.carry]).toEqual([0, true, true])
  })

  it('r0 always reads 0, even after writes to it', () => {
    let m = exec('ldi r0 99')
    expect(m.regs[0]).toBe(0)
    m = exec('add r1 r2 r0', { 1: 1, 2: 2 })
    expect([m.regs[0], m.zero]).toEqual([0, false])
    m = exec('adi r0 5')
    expect([m.regs[0], m.zero, m.carry]).toEqual([0, false, false])
  })

  it('pseudo-instructions behave as their expansions', () => {
    let m = exec('cmp r1 r2', { 1: 5, 2: 5 })
    expect([m.zero, m.carry]).toEqual([true, true])
    m = exec('mov r1 r2', { 1: 33 })
    expect(m.regs[2]).toBe(33)
    m = exec('lsh r1 r2', { 1: 0b1100_0001 })
    expect([m.regs[2], m.carry]).toEqual([0b1000_0010, true])
    m = exec('not r1 r2', { 1: 0b1111_0000 })
    expect(m.regs[2]).toBe(0b0000_1111)
    m = exec('neg r1 r2', { 1: 1 })
    expect(m.regs[2]).toBe(255)
    m = exec('inc r1', { 1: 41 })
    expect(m.regs[1]).toBe(42)
  })
})

describe('control flow', () => {
  it('JMP jumps', () => {
    const m = machine('jmp .x\nnop\nnop\n.x hlt')
    m.step()
    expect(m.pc).toBe(3)
  })

  it.each([
    ['zero', true, false, true],
    ['zero', false, false, false],
    ['notzero', false, false, true],
    ['notzero', true, false, false],
    ['carry', false, true, true],
    ['carry', false, false, false],
    ['notcarry', false, false, true],
    ['notcarry', false, true, false],
  ])('BRH %s with Z=%s C=%s taken: %s', (cond, zero, carry, taken) => {
    const m = exec(`brh ${cond} 9`, {}, { zero: zero as boolean, carry: carry as boolean })
    expect(m.pc).toBe(taken ? 9 : 1)
  })

  it('CAL pushes PC + 1 and RET pops it', () => {
    const m = machine('cal .f\nhlt\n.f ret')
    m.step()
    expect([m.pc, m.stack]).toEqual([2, [1]])
    m.step()
    expect([m.pc, m.stack]).toEqual([1, []])
  })

  it('PC wraps from 1023 to 0', () => {
    const m = new Machine()
    m.load([])
    m.pc = 1023
    m.step()
    expect(m.pc).toBe(0)
  })

  it('CAL at 1023 returns to 0', () => {
    const m = new Machine()
    const words = new Array(1024).fill(0)
    words[1023] = (12 << 12) | 5 // CAL 5
    words[5] = 13 << 12 // RET
    m.load(words)
    m.pc = 1023
    m.step()
    m.step()
    expect(m.pc).toBe(0)
  })

  it('running off the end of the program executes NOPs', () => {
    const m = machine('ldi r1 1')
    m.run(500)
    expect([m.pc, m.cycles, m.halted]).toEqual([500, 500, false])
  })

  it('HLT stops with PC on the HLT, and further runs do nothing', () => {
    const m = machine('ldi r1 1\nhlt\nldi r1 2')
    expect(run(m)).toBe(StepResult.Halted)
    expect([m.pc, m.halted, m.cycles]).toEqual([1, true, 2])
    expect(m.run(10).executed).toBe(0)
    m.reset()
    expect([m.pc, m.halted, m.regs[1]]).toEqual([0, false, 0])
  })
})

describe('memory', () => {
  it('STR and LOD reach RAM with signed offsets', () => {
    const m = machine('ldi r1 100\nldi r2 7\nstr r1 r2 -8\nstr r1 r2 7\nlod r1 r3 -8\nlod r1 r4 7\nhlt')
    run(m)
    expect([m.ram[92], m.ram[107], m.regs[3], m.regs[4]]).toEqual([7, 7, 7, 7])
  })

  it('addresses wrap around 256', () => {
    const m = machine('ldi r1 2\nldi r2 9\nstr r1 r2 -3\nldi r1 0\nlod r1 r3 -1\nhlt')
    run(m)
    // 2 - 3 = 255 (controller port: store ignored); 0 - 1 = 255 reads the controller.
    expect(m.regs[3]).toBe(0)
    const m2 = machine('ldi r1 250\nldi r2 9\nstr r1 r2 7\nhlt') // 257 & 255 = 1
    run(m2)
    expect(m2.ram[1]).toBe(9)
  })

  it('loads from store-only ports read 0 and stores to load-only ports do nothing', () => {
    const m = machine('ldi r1 pixel_x\nldi r2 9\nstr r1 r2\nlod r1 r3\nldi r1 rng\nstr r1 r2\nhlt')
    m.rng = () => 77
    run(m)
    expect([m.pixelX, m.regs[3]]).toEqual([9, 0])
  })
})

describe('screen', () => {
  it('draws into the pending buffer, (0, 0) at the bottom left, shown on buffer_screen', () => {
    const m = machine(`
      ldi r1 pixel_x
      ldi r2 3
      str r1 r2
      ldi r2 4
      str r1 r2 1
      str r1 r0 2   // draw (3, 4)
      hlt`)
    run(m)
    expect(m.pending[4 * 32 + 3]).toBe(1)
    expect(m.visible[4 * 32 + 3]).toBe(0)
    const m2 = machine(`
      ldi r1 pixel_x
      ldi r2 3
      str r1 r2
      ldi r2 4
      str r1 r2 1
      str r1 r0 2
      str r1 r0 5   // buffer_screen
      str r1 r0 3   // clear_pixel (pending only)
      hlt`)
    run(m2)
    expect([m2.visible[4 * 32 + 3], m2.pending[4 * 32 + 3]]).toEqual([1, 0])
  })

  it('pixel coordinates keep their low 5 bits', () => {
    const m = machine('ldi r1 pixel_x\nldi r2 35\nstr r1 r2\nldi r2 255\nstr r1 r2 1\nhlt')
    run(m)
    expect([m.pixelX, m.pixelY]).toEqual([3, 31])
  })

  it('load_pixel reads the pending buffer', () => {
    const m = machine(`
      ldi r1 pixel_x
      ldi r2 31
      str r1 r2
      str r1 r2 1
      str r1 r0 2
      lod r1 r3 4
      str r1 r0 3
      lod r1 r4 4
      hlt`)
    run(m)
    expect([m.regs[3], m.regs[4]]).toEqual([1, 0])
  })

  it('clear_screen_buffer clears pending only', () => {
    const m = machine(`
      ldi r1 pixel_x
      str r1 r0 2
      str r1 r0 5
      str r1 r0 6
      hlt`)
    run(m)
    expect([m.pending[0], m.visible[0]]).toEqual([0, 1])
  })
})

describe('character display', () => {
  it('writes, buffers and clears characters', () => {
    const m = machine(`
      ldi r1 write_char
      ldi r2 "H"
      str r1 r2
      ldi r2 "I"
      str r1 r2
      ldi r2 '!'
      str r1 r2
      str r1 r0 1   // buffer_chars
      str r1 r0 2   // clear_chars_buffer
      hlt`)
    expect(m.charText()).toBe('__________')
    run(m)
    expect(m.charText()).toBe('HI!_______')
    expect(m.chars).toEqual([])
  })

  it('pauses on a character code >= 30, and writes a blank on resume', () => {
    const m = machine('ldi r1 write_char\nldi r2 30\nstr r1 r2\nstr r1 r0 1\nhlt')
    expect(run(m)).toBe(StepResult.Fault)
    expect(m.fault?.kind).toBe('invalid-char')
    expect(m.pc).toBe(2)
    expect(m.run(100, null, true).result).toBe(StepResult.Halted)
    expect(m.shownChars).toEqual([0])
  })

  it('pauses on the 11th character, and drops it on resume', () => {
    const m = machine(`ldi r1 write_char\nldi r2 1\n${'str r1 r2\n'.repeat(11)}str r1 r0 1\nhlt`)
    expect(run(m)).toBe(StepResult.Fault)
    expect([m.fault?.kind, m.pc]).toEqual(['char-overflow', 12])
    expect(m.run(100, null, true).result).toBe(StepResult.Halted)
    expect(m.charText()).toBe('AAAAAAAAAA')
  })

  it('with the warn policy, carries on and counts warnings', () => {
    const m = machine(`ldi r1 write_char\nldi r2 40\n${'str r1 r2\n'.repeat(12)}str r1 r0 1\nhlt`)
    m.faultPolicy = 'warn'
    expect(run(m)).toBe(StepResult.Halted)
    expect(m.warningCount).toBe(12)
    expect(m.charText()).toBe('          ')
  })
})

describe('number display', () => {
  it('shows unsigned by default, re-renders on mode changes, and blanks', () => {
    const m = machine(`
      ldi r1 show_number
      ldi r2 200
      str r1 r2
      hlt`)
    expect(m.numberText()).toBe('0')
    run(m)
    expect(m.numberText()).toBe('200')
    const m2 = machine(`
      ldi r1 show_number
      ldi r2 200
      str r1 r2
      str r1 r0 2   // signed_mode
      hlt`)
    run(m2)
    expect(m2.numberText()).toBe('-56')
    const m3 = machine(`
      ldi r1 show_number
      ldi r2 200
      str r1 r2
      str r1 r0 1   // clear_number
      hlt`)
    run(m3)
    expect(m3.numberText()).toBe('')
    const m4 = machine(`
      ldi r1 show_number
      ldi r2 127
      str r1 r2
      str r1 r0 1   // clear_number
      str r1 r0 3   // unsigned_mode shows it again (as the VM does)
      hlt`)
    run(m4)
    expect(m4.numberText()).toBe('127')
  })

  it('signed mode shows -128..127', () => {
    for (const [v, s] of [
      [128, '-128'],
      [255, '-1'],
      [127, '127'],
      [0, '0'],
    ] as const) {
      const m = machine(`ldi r1 signed_mode\nstr r1 r0\nldi r1 show_number\nldi r2 ${v}\nstr r1 r2\nhlt`)
      run(m)
      expect(m.numberText()).toBe(s)
    }
  })
})

describe('controller and RNG', () => {
  it('reads the controller byte', () => {
    const m = machine('ldi r1 controller_input\nlod r1 r2\nhlt')
    m.controller = 128 | 8 | 1
    run(m)
    expect(m.regs[2]).toBe(137)
  })

  // Three reads of port 255 into r2, r3 and r4.
  const READS = 'ldi r1 controller_input\nlod r1 r2\nlod r1 r3\nlod r1 r4\nhlt'
  const START = 128
  const A = 32
  const UP = 8

  it('latches A, B, Select and Start but not the D-pad', () => {
    expect(LATCHED_BUTTONS).toBe(128 | 64 | 32 | 16)
    const m = machine(READS)
    m.setButtons(255, true)
    m.setButtons(0, true)
    expect(m.controller).toBe(0)
    expect(m.controllerLatch).toBe(LATCHED_BUTTONS)
  })

  it('keeps a short button press until the program reads port 255', () => {
    const m = machine(READS)
    // A is pressed and let go before the first read; Up stays held.
    m.setButtons(A | UP, true)
    m.setButtons(UP, true)
    run(m)
    expect(m.regs[2]).toBe(A | UP)
    // The read reset the latch, so A is gone; Up is still held.
    expect(m.regs[3]).toBe(UP)
    expect(m.regs[4]).toBe(UP)
    expect(m.controllerLatch).toBe(0)
  })

  it('counts a held button as one press', () => {
    const m = machine(READS)
    m.setButtons(START, true)
    m.step()
    m.step()
    expect(m.regs[2]).toBe(START)
    // Still held, and the keyboard repeating the same state changes nothing.
    m.setButtons(START, true)
    m.step()
    expect(m.regs[3]).toBe(0)
    // Letting go and pressing again is a new press.
    m.setButtons(0, true)
    m.setButtons(START, true)
    m.step()
    expect(m.regs[4]).toBe(START)
  })

  it('reads every button only while held when presses are not buffered', () => {
    const m = machine(READS)
    m.setButtons(A | UP, false)
    m.step()
    m.step()
    expect(m.regs[2]).toBe(A | UP)
    m.step()
    expect(m.regs[3]).toBe(A | UP)
    m.setButtons(0, false)
    m.step()
    expect(m.regs[4]).toBe(0)
  })

  it('drops waiting presses when buffering is turned off or the machine resets', () => {
    const m = machine(READS)
    m.setButtons(A, true)
    m.setButtons(0, true)
    expect(m.controllerLatch).toBe(A)
    m.setButtons(0, false)
    expect(m.controllerLatch).toBe(0)
    m.setButtons(A, true)
    m.setButtons(0, true)
    m.reset()
    run(m)
    expect(m.regs[2]).toBe(0)
  })

  it('reads random bytes, reproducibly with a seed', () => {
    const a = machine('ldi r1 rng\nlod r1 r2\nlod r1 r3\nlod r1 r4\nhlt')
    const b = machine('ldi r1 rng\nlod r1 r2\nlod r1 r3\nlod r1 r4\nhlt')
    a.rng = seededRng(42)
    b.rng = seededRng(42)
    run(a)
    run(b)
    expect([...a.regs]).toEqual([...b.regs])
    expect(new Set([a.regs[2], a.regs[3], a.regs[4]]).size).toBeGreaterThan(1)
  })

  it('logs port accesses', () => {
    const m = machine('ldi r1 rng\nlod r1 r2\nldi r1 show_number\nstr r1 r2\nhlt')
    m.rng = () => 5
    run(m)
    expect(m.portLog().map((e) => [e.port, e.value, e.store, e.pc])).toEqual([
      [254, 5, false, 1],
      [250, 5, true, 3],
    ])
  })
})

describe('call stack', () => {
  const deep = (n: number) =>
    `${Array.from({ length: n }, (_, i) => `.f${i} cal .f${i + 1}`).join('\n')}\n.f${n} hlt`

  it('holds 16 return addresses', () => {
    const m = machine(deep(16))
    expect(run(m)).toBe(StepResult.Halted)
    expect(m.stack.length).toBe(16)
  })

  it('pauses on the 17th call, and drops the oldest entry on resume', () => {
    const m = machine(deep(17))
    expect(run(m)).toBe(StepResult.Fault)
    expect([m.fault?.kind, m.pc, m.stack.length]).toEqual(['stack-overflow', 16, 16])
    expect(m.run(100, null, true).result).toBe(StepResult.Halted)
    expect(m.stack.length).toBe(16)
    expect(m.stack[0]).toBe(2)
    expect(m.stack[15]).toBe(17)
  })

  it('pauses on RET with an empty stack, and returns to 0 on resume', () => {
    const m = machine('inc r1\nret')
    expect(m.run(10).result).toBe(StepResult.Fault)
    expect([m.fault?.kind, m.pc]).toEqual(['stack-underflow', 1])
    m.run(1, null, true)
    expect(m.pc).toBe(0)
    expect(m.regs[1]).toBe(1)
  })
})

describe('breakpoints', () => {
  it('stops before a breakpointed instruction, and resumes past it', () => {
    const m = machine('.loop inc r1\njmp .loop')
    const bp = new Uint8Array(1024)
    bp[1] = 1
    let r = m.run(1000, bp)
    expect([r.result, r.executed, m.pc, m.regs[1]]).toEqual([StepResult.Breakpoint, 1, 1, 1])
    r = m.run(1000, bp)
    expect([r.result, r.executed, m.pc, m.regs[1]]).toEqual([StepResult.Breakpoint, 2, 1, 2])
  })

  it('stops on the exact instruction in long runs', () => {
    const m = machine('.loop inc r1\ninc r2\nbrh nz .loop\ninc r3\njmp .loop')
    const bp = new Uint8Array(1024)
    bp[3] = 1
    const r = m.run(10_000_000, bp)
    expect([r.result, m.pc, m.regs[1]]).toEqual([StepResult.Breakpoint, 3, 0])
    expect(r.executed).toBe(256 * 3)
  })
})
