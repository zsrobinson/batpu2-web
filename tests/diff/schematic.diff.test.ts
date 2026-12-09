// Differential tests: BatPU-2 Web's .schem export against mattbatwings'
// schematic.py with mcschematic (installed in a venv at test time).

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'fflate'
import { beforeAll, describe, expect, it } from 'vitest'
import { assemble, toMcText } from '../../src/core/assembler'
import { type NbtValue, readNbt } from '../../src/core/nbt'
import { DATA_VERSION, schematicFile } from '../../src/core/schematic'
import { ROOT, upstreamDir, venvPython } from '../support/upstream'

let upstream = ''
let python = ''
beforeAll(() => {
  upstream = upstreamDir()
  python = venvPython()
})

type Compound = Map<string, NbtValue>
const compound = (v: NbtValue): Compound => {
  if (v.type !== 'compound') throw new Error(`expected compound, got ${v.type}`)
  return new Map(v.value)
}
const num = (v: NbtValue | undefined): number => {
  if (!v || !('value' in v) || typeof v.value !== 'number') throw new Error('expected a number tag')
  return v.value
}

interface Decoded {
  dims: [number, number, number]
  offset: [number, number, number]
  dataVersion: number
  version: number
  paletteMax: number
  /** "x,y,z" (relative) -> block state, air left out. */
  blocks: Map<string, string>
  tagTypes: Record<string, string>
  blockEntities: NbtValue
}

function decode(file: Uint8Array): Decoded {
  const { name, value } = readNbt(gunzipSync(file))
  expect(name).toBe('Schematic')
  const root = compound(value)
  const meta = compound(root.get('Metadata') as NbtValue)
  const palette = compound(root.get('Palette') as NbtValue)
  const byId = new Map<number, string>()
  for (const [state, id] of palette) byId.set(num(id), state)
  const w = num(root.get('Width'))
  const h = num(root.get('Height'))
  const l = num(root.get('Length'))
  const data = (root.get('BlockData') as { value: Uint8Array }).value
  expect(data.length).toBe(w * h * l)
  const blocks = new Map<string, string>()
  for (let y = 0; y < h; y++)
    for (let z = 0; z < l; z++)
      for (let x = 0; x < w; x++) {
        const id = data[y * w * l + z * w + x]
        expect(id, 'single-byte varints').toBeLessThan(128)
        const state = byId.get(id)
        if (state === undefined) throw new Error(`palette id ${id} missing`)
        if (state !== 'minecraft:air') blocks.set(`${x},${y},${z}`, state)
      }
  const tagTypes: Record<string, string> = {}
  for (const [k, v] of root) tagTypes[k] = v.type
  return {
    dims: [w, h, l],
    offset: [num(meta.get('WEOffsetX')), num(meta.get('WEOffsetY')), num(meta.get('WEOffsetZ'))],
    dataVersion: num(root.get('DataVersion')),
    version: num(root.get('Version')),
    paletteMax: num(root.get('PaletteMax')),
    blocks,
    tagTypes,
    blockEntities: root.get('BlockEntities') as NbtValue,
  }
}

function theirSchematic(words: ArrayLike<number>): Uint8Array {
  const dir = mkdtempSync(path.join(tmpdir(), 'batpu2-schem-'))
  const mc = path.join(dir, 'program.mc')
  writeFileSync(mc, toMcText(words))
  const r = spawnSync(python, [path.join(ROOT, 'tests/reference/make_schem.py'), upstream, mc, 'program'], {
    cwd: dir,
    encoding: 'utf8',
  })
  try {
    if (r.status !== 0) throw new Error(r.stderr)
    return readFileSync(path.join(dir, 'program.schem'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function program(name: string): Uint16Array {
  const r = assemble(readFileSync(path.join(upstream, 'programs', `${name}.as`), 'utf8'))
  expect(r.ok).toBe(true)
  return r.words
}

const CASES: [string, () => ArrayLike<number>][] = [
  ['helloworld', () => program('helloworld')],
  ['tetris', () => program('tetris')],
  ['gol', () => program('gol')],
  ['empty program', () => []],
  ['all ones, 1024 words', () => new Array(1024).fill(0xffff)],
  ['alternating bits', () => Array.from({ length: 700 }, (_, i) => (i % 2 ? 0xaaaa : 0x5555))],
]

describe('schematic export matches schematic.py', () => {
  for (const [label, words] of CASES) {
    it(label, () => {
      const w = words()
      const ours = decode(schematicFile(w))
      const theirs = decode(theirSchematic(w))
      expect(ours.dims).toEqual(theirs.dims)
      expect(ours.offset).toEqual(theirs.offset)
      expect(ours.dataVersion).toBe(DATA_VERSION)
      expect(ours.dataVersion).toBe(theirs.dataVersion)
      expect(ours.version).toBe(theirs.version)
      expect(ours.paletteMax).toBe(theirs.paletteMax)
      expect(ours.tagTypes).toEqual(theirs.tagTypes)
      expect(ours.blockEntities).toEqual(theirs.blockEntities)
      expect(ours.blocks.size).toBe(theirs.blocks.size)
      for (const [pos, state] of theirs.blocks) expect(ours.blocks.get(pos), pos).toBe(state)
    })
  }

  it('uses the same palette ids as mcschematic', () => {
    const w = program('helloworld')
    const palette = (f: Uint8Array) =>
      [...compound(compound(readNbt(gunzipSync(f)).value).get('Palette') as NbtValue)].map(([k, v]) => [k, num(v)])
    expect(new Map(palette(schematicFile(w) as Uint8Array) as [string, number][])).toEqual(
      new Map(palette(theirSchematic(w)) as [string, number][]),
    )
  })
})
