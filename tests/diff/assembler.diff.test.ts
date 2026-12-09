// Differential tests: BatPU-2 Web's assembler against mattbatwings' assembler.py
// and the .mc files in his repo (cloned at test time).

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { assemble, toMcText } from '../../src/core/assembler'
import { EDGE_CASES, Gen, makeRand, mutateProgram, randomProgram } from '../support/fuzz'
import { ROOT, UPSTREAM_PROGRAMS, runPython, upstreamDir } from '../support/upstream'

interface PyResult {
  ok: boolean
  mc: string | null
  error: string | null
}

let upstream = ''
const harness = path.join(ROOT, 'tests/reference/run_assembler.py')
const runAssemblerPy = (sources: string[]): PyResult[] =>
  JSON.parse(runPython('python3', [harness, upstream], sources)) as PyResult[]

beforeAll(() => {
  upstream = upstreamDir()
})

function compare(sources: string[], label: string) {
  const py = runAssemblerPy(sources)
  let accepted = 0
  let rejected = 0
  for (const [i, source] of sources.entries()) {
    const ours = assemble(source)
    const theirs = py[i]
    const context = `${label} #${i}\n--- source ---\n${source}\n--- assembler.py ---\n${theirs.error ?? 'ok'}\n--- ours ---\n${ours.diagnostics.map((d) => `${d.line + 1}:${d.from} ${d.severity} ${d.message}`).join('\n')}`
    expect(ours.ok, context).toBe(theirs.ok)
    if (theirs.ok) {
      expect(toMcText(ours.words), context).toBe(theirs.mc)
      accepted++
    } else {
      rejected++
    }
  }
  return { accepted, rejected }
}

describe('mattbatwings/BatPU-2 programs', () => {
  for (const name of UPSTREAM_PROGRAMS) {
    it(`${name}.as matches the repo's ${name}.mc and assembler.py`, () => {
      const source = readFileSync(path.join(upstream, 'programs', `${name}.as`), 'utf8')
      const mc = readFileSync(path.join(upstream, 'programs', `${name}.mc`), 'utf8')
      const ours = assemble(source)
      expect(ours.diagnostics.filter((d) => d.severity === 'error')).toEqual([])
      expect(toMcText(ours.words).trim().split('\n')).toEqual(mc.trim().split(/\r?\n/))
      const [py] = runAssemblerPy([source])
      expect(py.ok).toBe(true)
      expect(toMcText(ours.words)).toBe(py.mc)
    })
  }
})

describe('edge cases', () => {
  it('agrees with assembler.py on every hand-picked edge case', () => {
    const { accepted, rejected } = compare(EDGE_CASES, 'edge')
    expect(accepted).toBeGreaterThan(20)
    expect(rejected).toBeGreaterThan(20)
  })
})

describe('fuzz', () => {
  it('assembles 3000 random valid programs exactly like assembler.py', () => {
    const g = new Gen(makeRand(0xba7902))
    const sources = Array.from({ length: 3000 }, () => randomProgram(g))
    const { accepted, rejected } = compare(sources, 'valid')
    // A few random programs legitimately fail (a define used as a register can
    // be out of range); nearly all should assemble.
    expect(accepted).toBeGreaterThan(2900)
    expect(rejected + accepted).toBe(3000)
  })

  it('accepts and rejects 3000 mutated programs exactly like assembler.py', () => {
    const g = new Gen(makeRand(0x5eed))
    const sources = Array.from({ length: 3000 }, () => mutateProgram(g, randomProgram(g)))
    const { accepted, rejected } = compare(sources, 'mutated')
    expect(rejected).toBeGreaterThan(1500)
    expect(accepted).toBeGreaterThan(100)
  })
})
