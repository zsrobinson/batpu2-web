import { describe, expect, it } from 'vitest'
import { assemble, type AssembleResult } from '../../src/core/assembler'
import { Machine, StepResult, seededRng } from '../../src/core/cpu'
import { ROM_SIZE } from '../../src/core/isa'
import { EXAMPLES } from '../../src/examples'

const UP = 8
const RIGHT = 4
const DOWN = 2
const LEFT = 1
const START = 128

function example(id: string) {
  const ex = EXAMPLES.find((e) => e.id === id)
  if (!ex) throw new Error(`no example ${id}`)
  return ex
}

/** Assembles an example and loads it into a machine with a seeded RNG. */
function boot(id: string, seed = 1): { m: Machine; asm: AssembleResult } {
  const asm = assemble(example(id).source)
  if (!asm.ok) throw new Error(asm.diagnostics.map((d) => `${d.line + 1}: ${d.message}`).join('\n'))
  const m = new Machine()
  m.load(asm.words)
  m.rng = seededRng(seed)
  m.faultPolicy = 'pause'
  return { m, asm }
}

function labelAddress(asm: AssembleResult, label: string): number {
  const def = asm.labels.get(label)
  if (!def) throw new Error(`no label ${label}`)
  return def.value
}

/** Runs until the instruction at `label` is about to execute. */
function runTo(m: Machine, asm: AssembleResult, label: string, limit = 2_000_000): void {
  const bp = new Uint8Array(ROM_SIZE)
  bp[labelAddress(asm, label)] = 1
  const { result } = m.run(limit, bp)
  expect(m.fault).toBeNull()
  expect(result).toBe(StepResult.Breakpoint)
}

const pixel = (m: Machine, x: number, y: number) => m.visible[y * 32 + x]

function litPixels(m: Machine): [number, number][] {
  const out: [number, number][] = []
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (pixel(m, x, y)) out.push([x, y])
  return out
}

describe('every example', () => {
  it('has a unique id and a one-sentence description', () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length)
    expect(EXAMPLES.length).toBe(7)
    for (const e of EXAMPLES) expect(e.description).toMatch(/^[A-Z].*\.$/)
  })

  for (const ex of EXAMPLES) {
    it(`${ex.id} assembles cleanly and fits in ROM`, () => {
      const asm = assemble(ex.source)
      expect(asm.diagnostics).toEqual([])
      expect(asm.ok).toBe(true)
      expect(asm.words.length).toBeGreaterThan(0)
      expect(asm.words.length).toBeLessThanOrEqual(ROM_SIZE)
    })

    it(`${ex.id} runs 500k instructions (or halts) without a fault`, () => {
      const { m } = boot(ex.id)
      const { result } = m.run(500_000)
      expect(m.fault).toBeNull()
      expect(result === StepResult.Ok || result === StepResult.Halted).toBe(true)
      expect(m.stack.length).toBeLessThanOrEqual(1)
    })
  }
})

describe('hello', () => {
  it('halts showing HELLOWORLD', () => {
    const { m } = boot('hello')
    expect(m.run(10_000).result).toBe(StepResult.Halted)
    expect(m.charText()).toBe('HELLOWORLD')
  })
})

describe('counter', () => {
  it('shows increasing numbers that wrap after 255', () => {
    const { m, asm } = boot('counter')
    const seen: number[] = []
    for (let i = 0; i < 300; i++) {
      runTo(m, asm, '.loop')
      m.step() // the STR to show_number
      seen.push(Number(m.numberText()))
    }
    for (let i = 0; i < 300; i++) expect(seen[i]).toBe(i % 256)
  })

  it('A switches to signed mode and B back to unsigned', () => {
    const { m, asm } = boot('counter')
    for (let i = 0; i < 201; i++) runTo(m, asm, '.loop')
    m.step()
    expect(m.numberText()).toBe('200')
    m.controller = 32
    runTo(m, asm, '.loop')
    m.controller = 0
    m.step()
    expect(m.numberText()).toBe(String(201 - 256))
    m.controller = 16
    runTo(m, asm, '.loop')
    m.controller = 0
    m.step()
    expect(m.numberText()).toBe('202')
  })
})

describe('shapes', () => {
  it('draws the border, the circle and the toggled diagonal', () => {
    const { m } = boot('shapes')
    expect(m.run(200_000).result).toBe(StepResult.Halted)
    // Border.
    for (let i = 0; i < 32; i++) {
      expect(pixel(m, i, 0)).toBe(1)
      expect(pixel(m, i, 31)).toBe(1)
      expect(pixel(m, 0, i)).toBe(1)
      expect(pixel(m, 31, i)).toBe(1)
    }
    // Circle: inside lit, outside dark.
    expect(pixel(m, 16, 24)).toBe(1)
    expect(pixel(m, 8, 16)).toBe(1)
    expect(pixel(m, 20, 12)).toBe(1)
    expect(pixel(m, 16, 26)).toBe(0)
    expect(pixel(m, 5, 20)).toBe(0)
    expect(pixel(m, 10, 8)).toBe(0)
    // Diagonal: lit outside the circle, dark inside it.
    expect(pixel(m, 3, 3)).toBe(1)
    expect(pixel(m, 28, 28)).toBe(1)
    expect(pixel(m, 16, 16)).toBe(0)
    expect(pixel(m, 12, 12)).toBe(0)
    expect(pixel(m, 15, 16)).toBe(1)
    // Every inner pixel: inside the circle XOR on the diagonal.
    for (let y = 1; y < 31; y++)
      for (let x = 1; x < 31; x++) {
        const inCircle = (x - 16) ** 2 + (y - 16) ** 2 < 91
        expect(pixel(m, x, y)).toBe(Number(inCircle !== (x === y)))
      }
  })
})

describe('bounce', () => {
  it('moves a 2 x 2 ball one step diagonally per frame and reflects off every edge', () => {
    const { m, asm } = boot('bounce')
    runTo(m, asm, '.frame')
    let prev: [number, number] | null = null
    let prevStep: [number, number] | null = null
    const xs = new Set<number>()
    const ys = new Set<number>()
    let reflections = 0
    for (let f = 0; f < 200; f++) {
      runTo(m, asm, '.frame')
      const lit = litPixels(m)
      expect(lit.length).toBe(4)
      const x = Math.min(...lit.map((p) => p[0]))
      const y = Math.min(...lit.map((p) => p[1]))
      expect(lit).toEqual([
        [x, y],
        [x + 1, y],
        [x, y + 1],
        [x + 1, y + 1],
      ])
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(30)
      xs.add(x)
      ys.add(y)
      if (prev) {
        const step: [number, number] = [x - prev[0], y - prev[1]]
        expect(Math.abs(step[0])).toBe(1)
        expect(Math.abs(step[1])).toBe(1)
        if (prevStep && (step[0] !== prevStep[0] || step[1] !== prevStep[1])) reflections++
        prevStep = step
      }
      prev = [x, y]
    }
    expect(xs.has(0) && xs.has(30) && ys.has(0) && ys.has(30)).toBe(true)
    expect(reflections).toBeGreaterThanOrEqual(4)
    expect(Number(m.numberText())).toBeGreaterThanOrEqual(4)
  })
})

describe('snake', () => {
  /** Steers toward the food, never straight back. */
  function steer(m: Machine): number {
    const [x, y, dir, fx, fy] = [m.regs[1], m.regs[2], m.regs[3], m.regs[7], m.regs[8]]
    if (fx > x && dir !== LEFT) return RIGHT
    if (fx < x && dir !== RIGHT) return LEFT
    if (fy > y && dir !== DOWN) return UP
    if (fy < y && dir !== UP) return DOWN
    return dir === LEFT || dir === RIGHT ? (y < 16 ? UP : DOWN) : x < 16 ? RIGHT : LEFT
  }

  it('moves right on its own, one square per step', () => {
    const { m, asm } = boot('snake')
    runTo(m, asm, '.tick')
    expect([m.regs[1], m.regs[2]]).toEqual([10, 16])
    expect(pixel(m, 8, 16) + pixel(m, 9, 16) + pixel(m, 10, 16)).toBe(3)
    const start = m.cycles
    runTo(m, asm, '.tick')
    const perStep = m.cycles - start
    expect(perStep).toBeGreaterThan(1500)
    expect(perStep).toBeLessThan(3000)
    expect([m.regs[1], m.regs[2]]).toEqual([11, 16])
    expect(pixel(m, 11, 16)).toBe(1)
    expect(pixel(m, 8, 16)).toBe(0) // the tail moved on
  })

  it('ignores a reverse, eats food, grows, and ends at a wall', () => {
    const { m, asm } = boot('snake', 7)
    runTo(m, asm, '.tick')
    // Pressing Left while moving right does nothing.
    m.controller = LEFT
    runTo(m, asm, '.tick')
    expect(m.regs[3]).toBe(RIGHT)
    expect(m.regs[1]).toBe(11)

    let ticks = 0
    while (Number(m.numberText()) < 4) {
      m.controller = steer(m)
      runTo(m, asm, '.tick')
      expect(m.charText()).not.toContain('GAME')
      if (++ticks > 600) throw new Error('the snake never ate four times')
    }
    const score = Number(m.numberText())
    expect(score).toBe(4)
    // Three starting segments, plus two per food (counting growth still to come).
    const length = ((m.regs[5] - m.regs[6]) & 63) + 1 + m.regs[10]
    expect(length).toBe(3 + 4 * 2)
    // The food is on the screen and not under the snake.
    expect(pixel(m, m.regs[7], m.regs[8])).toBe(1)

    // Steer into a wall: hold one perpendicular direction (never a reverse).
    m.controller = m.regs[3] === UP || m.regs[3] === DOWN ? LEFT : UP
    runTo(m, asm, '.wait_start', 200_000)
    m.controller = 0
    m.run(10_000)
    expect(m.charText()).toBe('GAME OVER_')
    expect(m.numberText()).toBe(String(score))

    // Start begins a new game.
    m.controller = START
    runTo(m, asm, '.tick')
    m.controller = 0
    expect(m.charText()).toBe('__________')
    expect(m.numberText()).toBe('0')
    expect(litPixels(m).length).toBe(4) // three segments and the food
  })

  it('ends the game when the snake runs into itself', () => {
    const { m, asm } = boot('snake', 3)
    // Grow a little first.
    let ticks = 0
    runTo(m, asm, '.tick')
    while (Number(m.numberText()) < 3) {
      m.controller = steer(m)
      runTo(m, asm, '.tick')
      if (++ticks > 600) throw new Error('the snake never ate three times')
    }
    // Let the growth finish, moving away from walls via steer's fallback.
    for (let i = 0; i < 8 && m.regs[10] > 0; i++) {
      m.controller = 0
      const [x, y, dir] = [m.regs[1], m.regs[2], m.regs[3]]
      const nearWall =
        (dir === RIGHT && x > 27) || (dir === LEFT && x < 4) || (dir === UP && y > 27) || (dir === DOWN && y < 4)
      if (nearWall) m.controller = dir === LEFT || dir === RIGHT ? (y < 16 ? UP : DOWN) : x < 16 ? RIGHT : LEFT
      runTo(m, asm, '.tick')
    }
    // A tight U-turn with a long body hits the body: turn, turn, turn.
    const turnRight: Record<number, number> = { [UP]: RIGHT, [RIGHT]: DOWN, [DOWN]: LEFT, [LEFT]: UP }
    const turnLeft: Record<number, number> = { [UP]: LEFT, [LEFT]: DOWN, [DOWN]: RIGHT, [RIGHT]: UP }
    const [x, y, dir] = [m.regs[1], m.regs[2], m.regs[3]]
    const turns = (dir === UP && x < 16) || (dir === DOWN && x >= 16) || (dir === RIGHT && y >= 16) || (dir === LEFT && y < 16) ? turnRight : turnLeft
    const bp = new Uint8Array(ROM_SIZE)
    bp[labelAddress(asm, '.tick')] = 1
    bp[labelAddress(asm, '.wait_start')] = 1
    let over = false
    for (let i = 0; i < 4 && !over; i++) {
      m.controller = turns[m.regs[3]]
      const { result } = m.run(100_000, bp)
      expect(result).toBe(StepResult.Breakpoint)
      over = m.pc === labelAddress(asm, '.wait_start')
    }
    expect(over).toBe(true)
    // It was the body, not a wall.
    expect(m.regs[1]).toBeLessThan(32)
    expect(m.regs[2]).toBeLessThan(32)
    m.run(1000)
    expect(m.charText()).toBe('GAME OVER_')
  })
})

describe('life', () => {
  const key = (x: number, y: number) => `${x},${y}`
  const cellsIn = (m: Machine, x0: number, x1: number, y0: number, y1: number) =>
    litPixels(m)
      .filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
      .map(([x, y]) => key(x, y))
      .sort()

  it('moves the glider one cell down and right every 4 generations and flips the blinker', () => {
    const { m, asm } = boot('life')
    runTo(m, asm, '.generation')
    const glider = [
      [2, 29],
      [3, 28],
      [1, 27],
      [2, 27],
      [3, 27],
    ]
    const blinkerRow = [key(24, 28), key(25, 28), key(26, 28)].sort()
    const blinkerCol = [key(25, 27), key(25, 28), key(25, 29)].sort()
    expect(cellsIn(m, 0, 10, 18, 31)).toEqual(glider.map(([x, y]) => key(x, y)).sort())
    expect(cellsIn(m, 20, 30, 24, 31)).toEqual(blinkerRow)

    runTo(m, asm, '.generation')
    expect(cellsIn(m, 20, 30, 24, 31)).toEqual(blinkerCol)
    for (let g = 2; g <= 8; g++) {
      runTo(m, asm, '.generation')
      expect(cellsIn(m, 20, 30, 24, 31)).toEqual(g % 2 ? blinkerCol : blinkerRow)
      if (g % 4 === 0) {
        const s = g / 4
        expect(cellsIn(m, 0, 12, 14, 31)).toEqual(glider.map(([x, y]) => key(x + s, y - s)).sort())
      }
    }
  })

  it('wraps the glider around the bottom edge back to the top', () => {
    const { m, asm } = boot('life')
    runTo(m, asm, '.generation')
    // Replace the board with a lone glider near the bottom edge.
    m.pending.fill(0)
    const glider = [
      [10, 2],
      [11, 1],
      [9, 0],
      [10, 0],
      [11, 0],
    ]
    for (const [x, y] of glider) m.pending[y * 32 + x] = 1
    for (let g = 0; g < 8; g++) runTo(m, asm, '.generation')
    expect(litPixels(m).map(([x, y]) => key(x, y)).sort()).toEqual(
      glider.map(([x, y]) => key(x + 2, (y - 2 + 32) % 32)).sort(),
    )
  })

  it('A fills the board with random cells', () => {
    const { m, asm } = boot('life')
    runTo(m, asm, '.generation')
    m.controller = 32
    runTo(m, asm, '.generation')
    m.controller = 0
    // The board after the random fill (shown before the next generation runs).
    const n = litPixels(m).length
    expect(n).toBeGreaterThan(180)
    expect(n).toBeLessThan(340)
  })
})

describe('pong', () => {
  it('runs, keeps the paddles and ball on screen, and someone scores', () => {
    const { m, asm } = boot('pong')
    expect(m.charText()).toBe('__________')
    runTo(m, asm, '.frame')
    expect(m.charText()).toBe('PONG______')
    const before = m.visible.slice()
    let changed = false
    let scored = false
    for (let f = 0; f < 600; f++) {
      runTo(m, asm, '.frame')
      if (!m.visible.every((v, i) => v === before[i])) changed = true
      if (m.charText().includes('SCORE')) scored = true
      expect(pixel(m, 1, m.regs[5]) + pixel(m, 1, m.regs[5] + 5)).toBe(2)
      expect(pixel(m, 30, m.regs[6]) + pixel(m, 30, m.regs[6] + 5)).toBe(2)
      expect(m.regs[1]).toBeLessThan(32)
      expect(m.regs[2]).toBeLessThan(32)
    }
    expect(changed).toBe(true)
    expect(scored).toBe(true)
  })

  it('Up and Down move your paddle within the screen', () => {
    const { m, asm } = boot('pong')
    runTo(m, asm, '.frame')
    expect(m.regs[5]).toBe(13)
    m.controller = UP
    for (let i = 0; i < 20; i++) runTo(m, asm, '.frame')
    expect(m.regs[5]).toBe(26)
    m.controller = DOWN
    for (let i = 0; i < 40; i++) runTo(m, asm, '.frame')
    expect(m.regs[5]).toBe(0)
  })

  it('a paddle in the way returns the ball and counts the hit', () => {
    const { m, asm } = boot('pong', 5)
    runTo(m, asm, '.frame')
    let hits = 0
    for (let f = 0; f < 400; f++) {
      // A perfect player: keep the paddle centred on the ball.
      const mid = m.regs[5] + 2
      m.controller = m.regs[2] > mid ? UP : m.regs[2] < mid ? DOWN : 0
      runTo(m, asm, '.frame')
      hits = Math.max(hits, Number(m.numberText()))
      expect(m.charText()).not.toBe('CPU SCORE!')
    }
    expect(hits).toBeGreaterThanOrEqual(2)
  })
})
