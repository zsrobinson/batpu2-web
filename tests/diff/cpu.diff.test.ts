// Differential tests: BatPU-2 Web's CPU against an independent Python interpreter
// transcribed from Batpu2-VM (tests/reference/batpu_vm_ref.py), compared after
// every instruction.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { assemble } from '../../src/core/assembler'
import { Machine, StepResult } from '../../src/core/cpu'
import { Gen, makeRand } from '../support/fuzz'
import { stateCrc, stateJson } from '../support/state'
import { ROOT, UPSTREAM_PROGRAMS, runPython, upstreamDir } from '../support/upstream'

const REF = path.join(ROOT, 'tests/reference/batpu_vm_ref.py')

interface Spec {
  program: number[]
  steps: number
  rng: number[]
  controller: [number, number][]
}

/** Port accesses seen across all runs (port -> count), for coverage checks. */
const portUse = new Map<number, number>()
let offDiagonalDraws = 0
const faultsSeen = new Set<string>()

function runOurs(spec: Spec): string[] {
  const m = new Machine()
  m.faultPolicy = 'warn'
  m.load(spec.program)
  let ri = 0
  m.rng = () => (spec.rng.length ? spec.rng[ri++ % spec.rng.length] : 0)
  let ci = 0
  const out: string[] = []
  for (let step = 0; step < spec.steps; step++) {
    while (ci < spec.controller.length && spec.controller[ci][0] <= step) m.controller = spec.controller[ci++][1]
    const head = m.logHead
    const warnings = m.warningCount
    const r = m.step()
    if (m.warningCount !== warnings && m.lastWarning) faultsSeen.add(m.lastWarning.kind)
    if (m.logHead !== head) {
      const port = m.logPort[head]
      portUse.set(port, (portUse.get(port) ?? 0) + 1)
      if (port === 242 && m.pixelX !== m.pixelY) offDiagonalDraws++
    }
    if (r === StepResult.Halted) {
      out.push('H')
      break
    }
    out.push(stateCrc(m))
  }
  return out
}

function ourStateAt(spec: Spec, step: number) {
  const m = new Machine()
  m.faultPolicy = 'warn'
  m.load(spec.program)
  let ri = 0
  m.rng = () => (spec.rng.length ? spec.rng[ri++ % spec.rng.length] : 0)
  let ci = 0
  for (let s = 0; s <= step; s++) {
    while (ci < spec.controller.length && spec.controller[ci][0] <= s) m.controller = spec.controller[ci++][1]
    m.step()
  }
  return stateJson(m)
}

function check(spec: Spec, label: string): number {
  const theirs = runPython('python3', [REF], spec).trim().split('\n')
  const ours = runOurs(spec)
  const n = Math.min(theirs.length, ours.length)
  for (let i = 0; i < n; i++) {
    if (theirs[i] !== ours[i]) {
      const ref = JSON.parse(runPython('python3', [REF], { ...spec, dump: i }))
      const mine = ourStateAt(spec, i)
      expect(mine, `${label}: first difference after step ${i}`).toEqual(ref)
      expect.unreachable(`${label}: state CRCs differ after step ${i} (${ours[i]} vs ${theirs[i]})`)
    }
  }
  expect(ours.length, `${label}: run length`).toBe(theirs.length)
  return n
}

/** Random machine code, mostly without HLT, biased toward I/O. */
function randomWords(g: Gen, length: number): number[] {
  const words: number[] = []
  const ldi = (r: number, v: number) => (8 << 12) | (r << 8) | (v & 0xff)
  const str = (a: number, b: number, off: number) => (15 << 12) | (a << 8) | (b << 4) | (off & 0xf)
  const lod = (a: number, b: number, off: number) => (14 << 12) | (a << 8) | (b << 4) | (off & 0xf)
  while (words.length < length) {
    const roll = g.r()
    let w: number
    if (roll < 0.12) {
      // A device snippet: pixels, characters, the number display or loads.
      const kind = g.int(0, 3)
      const snippet: number[] = []
      if (kind === 0) {
        snippet.push(ldi(14, 240), ldi(13, g.int(0, 40)), ldi(12, g.int(0, 40)), str(14, 13, 0), str(14, 12, 1))
        snippet.push(g.chance(0.7) ? str(14, 0, 2) : g.chance(0.5) ? str(14, 0, 3) : lod(14, g.int(1, 11), 4))
        if (g.chance(0.4)) snippet.push(str(14, 0, 5))
        if (g.chance(0.05)) snippet.push(str(14, 0, 6))
      } else if (kind === 1) {
        snippet.push(ldi(14, 247), ldi(13, g.chance(0.9) ? g.int(0, 29) : g.int(30, 255)), str(14, 13, 0))
        if (g.chance(0.3)) snippet.push(str(14, 0, 1))
        if (g.chance(0.1)) snippet.push(str(14, 0, 2))
      } else if (kind === 2) {
        snippet.push(ldi(14, 250), ldi(13, g.int(0, 255)), str(14, 13, 0), str(14, 0, g.int(0, 3)))
      } else {
        snippet.push(ldi(14, g.pick([244, 254, 255])), lod(14, g.int(1, 13), 0), str(g.int(0, 3), g.int(1, 13), g.int(-8, 7)))
      }
      words.push(...snippet)
      continue
    }
    if (roll < 0.2) {
      // LDI a register with a port address or a small value.
      const v = g.chance(0.6) ? g.int(240, 255) : g.int(0, 40)
      w = (8 << 12) | (g.int(1, 15) << 8) | v
    } else if (roll < 0.3) {
      // STR/LOD through a register with a small offset.
      w = (g.pick([14, 15]) << 12) | (g.int(0, 15) << 8) | (g.int(0, 15) << 4) | g.int(0, 15)
    } else if (roll < 0.36) {
      // Jumps, branches and calls inside the program.
      w = (g.pick([10, 11, 12]) << 12) | (g.int(0, 3) << 10) | g.int(0, length - 1)
    } else {
      w = g.int(0, 0xffff)
      if (w >>> 12 === 1 && g.chance(0.95)) w &= 0x0fff
    }
    words.push(w)
  }
  return words.slice(0, length)
}

function randomStream(g: Gen, n: number): number[] {
  return Array.from({ length: n }, () => g.int(0, 255))
}

function randomController(g: Gen, steps: number): [number, number][] {
  const events: [number, number][] = []
  let t = 0
  while (t < steps) {
    t += g.int(1, 400)
    events.push([t, g.chance(0.3) ? 0 : g.int(0, 255)])
  }
  return events
}

let upstream = ''
beforeAll(() => {
  upstream = upstreamDir()
})

describe('random programs', () => {
  it('matches the reference after every step of 200 random programs', () => {
    const g = new Gen(makeRand(0xc0ffee))
    let total = 0
    for (let k = 0; k < 200; k++) {
      const length = g.pick([16, 64, 256, 1024])
      const spec: Spec = {
        program: randomWords(g, length),
        steps: 5000,
        rng: randomStream(g, 97),
        controller: randomController(g, 5000),
      }
      total += check(spec, `random program ${k}`)
    }
    expect(total).toBeGreaterThan(200_000)
    // The runs reached every port, drew off the diagonal and hit every fault.
    for (let port = 240; port <= 255; port++) expect(portUse.get(port) ?? 0, `port ${port}`).toBeGreaterThan(50)
    expect(offDiagonalDraws).toBeGreaterThan(500)
    expect([...faultsSeen].sort()).toEqual(['char-overflow', 'invalid-char', 'stack-overflow', 'stack-underflow'])
  })
})

describe('mattbatwings/BatPU-2 programs with scripted input', () => {
  for (const name of UPSTREAM_PROGRAMS) {
    it(`${name}: matches the reference for 60000 steps`, () => {
      const source = readFileSync(path.join(upstream, 'programs', `${name}.as`), 'utf8')
      const result = assemble(source)
      expect(result.ok).toBe(true)
      const g = new Gen(makeRand(name.length * 7919))
      const steps = 60_000
      const spec: Spec = {
        program: [...result.words],
        steps,
        rng: randomStream(g, 251),
        controller: randomController(g, steps),
      }
      check(spec, name)
    })
  }
})
