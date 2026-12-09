// WorldEdit schematic (.schem, Sponge format v2) for the BatPU-2 world, block
// for block what mattbatwings' schematic.py builds with mcschematic: the 1024
// instruction memory cells (a repeater for a 1 bit, purple wool for a 0),
// plus the locked repeaters that reset the program counter, call stack,
// flags, data memory and registers when pasted.

import { gzipSync } from 'fflate'
import { ROM_SIZE } from './isa'
import { nbt, writeNbt } from './nbt'

/** Minecraft Java Edition 1.18.2. */
export const DATA_VERSION = 2975

type Pos = [number, number, number]

export interface SchematicBlocks {
  /** Block state strings by palette id, in first-use order (0 is air). */
  palette: string[]
  /** Palette id per position, keyed "x,y,z", in first-set order. */
  blocks: Map<string, number>
}

/** The 1024 instruction memory cell positions, in address order. */
function instructionPositions(): Pos[] {
  const memStart: Pos = [-4, -1, 2]
  const list: Pos[] = []
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 32; j++) {
      const pos: Pos = [...memStart]
      if (i === 1) pos[0] -= 2
      pos[2] += 2 * j
      if (j >= 16) pos[2] += 4
      for (let k = 0; k < 16; k++) {
        list.push([...pos])
        if (k % 2 === 0) {
          pos[0] -= 7
          pos[2] += j < 16 ? 1 : -1
        } else {
          pos[0] -= 7
          pos[2] -= j < 16 ? 1 : -1
        }
      }
    }
  }
  return list
}

/** Lays out every block schematic.py places, in the same order. */
export function schematicBlocks(words: ArrayLike<number>): SchematicBlocks {
  if (words.length > ROM_SIZE) throw new Error(`Program is ${words.length} instructions; the CPU holds ${ROM_SIZE}`)
  const palette: string[] = ['minecraft:air']
  const paletteIds = new Map<string, number>([['minecraft:air', 0]])
  const blocks = new Map<string, number>()
  const set = (pos: Pos, state: string) => {
    let id = paletteIds.get(state)
    if (id === undefined) {
      id = palette.length
      palette.push(state)
      paletteIds.set(state, id)
    }
    blocks.set(`${pos[0]},${pos[1]},${pos[2]}`, id)
  }

  // Program memory.
  const positions = instructionPositions()
  for (let address = 0; address < ROM_SIZE; address++) {
    const word = address < words.length ? words[address] & 0xffff : 0
    const line = word.toString(2).padStart(16, '0')
    const face = address < 512 ? 'east' : 'west'
    const pos: Pos = [...positions[address]]
    const lowByte = line.slice(8)
    const highByte = line.slice(0, 8)
    for (const ch of lowByte) {
      set(pos, ch === '1' ? `minecraft:repeater[facing=${face}]` : 'minecraft:purple_wool')
      pos[1] -= 2
    }
    pos[1] -= 2
    for (const ch of highByte) {
      set(pos, ch === '1' ? `minecraft:repeater[facing=${face}]` : 'minecraft:purple_wool')
      pos[1] -= 2
    }
  }

  const locked = (facing: string) => `minecraft:repeater[facing=${facing},locked=true,powered=false]`

  // Program counter.
  {
    const pos: Pos = [-21, -1, -16]
    for (let n = 0; n < 10; n++) {
      set(pos, locked('north'))
      pos[1] -= 2
    }
  }

  // Call stack.
  const pushStart: Pos = [-9, -1, -22]
  const pullStart: Pos = [-8, -1, -21]
  for (let i = 0; i < 16; i++) {
    const pos: Pos = [...pushStart]
    pos[2] -= i * 3
    for (let n = 0; n < 10; n++) {
      set(pos, locked('south'))
      pos[1] -= 2
    }
  }
  for (let i = 0; i < 16; i++) {
    const pos: Pos = [...pullStart]
    pos[2] -= i * 3
    for (let n = 0; n < 10; n++) {
      set(pos, locked('north'))
      pos[1] -= 2
    }
  }

  // Flags.
  {
    const pos: Pos = [-26, -17, -60]
    set(pos, locked('west'))
    pos[2] -= 4
    set(pos, locked('west'))
  }

  // Data memory.
  const dataStart: Pos = [-47, -3, -9]
  const north: Pos[] = []
  for (let i = 0; i < 4; i++) {
    let pos: Pos = [...dataStart]
    pos[2] -= 16 * i
    for (let j = 0; j < 16; j++) {
      north.push([...pos])
      pos[0] -= 2
      pos[1] += j % 2 === 0 ? 1 : -1
    }
    pos = [...dataStart]
    pos[2] -= 16 * i
    pos[0] -= 36
    pos[1] += 1
    for (let j = 0; j < 16; j++) {
      north.push([...pos])
      pos[0] -= 2
      pos[1] += j % 2 === 0 ? -1 : 1
    }
  }
  for (const p of north.slice(0, -3)) {
    const x: Pos = [...p]
    for (let n = 0; n < 8; n++) {
      set(x, locked('north'))
      x[1] -= 2
    }
  }
  for (const p of north) {
    const x: Pos = [...p]
    x[2] -= 2
    for (let n = 0; n < 8; n++) {
      set(x, locked('south'))
      x[1] -= 2
    }
  }

  // Registers.
  const east: Pos[] = []
  {
    const pos: Pos = [-35, -3, -12]
    for (let i = 0; i < 15; i++) {
      east.push([...pos])
      pos[2] -= 2
      pos[1] += i % 2 === 0 ? -1 : 1
    }
  }
  for (const p of east) {
    let x: Pos = [...p]
    for (let n = 0; n < 8; n++) {
      set(x, locked('east'))
      x[1] -= 2
    }
    x = [...p]
    x[0] += 2
    for (let n = 0; n < 8; n++) {
      set(x, locked('west'))
      x[1] -= 2
    }
  }

  return { palette, blocks }
}

/** The uncompressed NBT of the schematic. */
export function schematicNbt(words: ArrayLike<number>): Uint8Array {
  const { palette, blocks } = schematicBlocks(words)
  let min: Pos = [Infinity, Infinity, Infinity]
  let max: Pos = [-Infinity, -Infinity, -Infinity]
  const coords: [Pos, number][] = []
  for (const [key, id] of blocks) {
    const p = key.split(',').map(Number) as Pos
    coords.push([p, id])
    min = [Math.min(min[0], p[0]), Math.min(min[1], p[1]), Math.min(min[2], p[2])]
    max = [Math.max(max[0], p[0]), Math.max(max[1], p[1]), Math.max(max[2], p[2])]
  }
  const width = max[0] - min[0] + 1
  const height = max[1] - min[1] + 1
  const length = max[2] - min[2] + 1
  if (palette.length > 128) throw new Error('Palette too large for one-byte block data')
  const data = new Uint8Array(width * height * length)
  for (const [p, id] of coords) {
    data[(p[1] - min[1]) * width * length + (p[2] - min[2]) * width + (p[0] - min[0])] = id
  }

  const root = nbt.compound([
    ['Version', nbt.int(2)],
    ['DataVersion', nbt.int(DATA_VERSION)],
    [
      'Metadata',
      nbt.compound([
        ['WEOffsetX', nbt.int(min[0])],
        ['WEOffsetY', nbt.int(min[1])],
        ['WEOffsetZ', nbt.int(min[2])],
        ['MattPU2', nbt.compound([['Generated', nbt.string('MattPU2 BatPU-2 program schematic')]])],
      ]),
    ],
    ['Height', nbt.short(height)],
    ['Length', nbt.short(length)],
    ['Width', nbt.short(width)],
    ['PaletteMax', nbt.int(palette.length)],
    ['Palette', nbt.compound(palette.map((state, id) => [state, nbt.int(id)]))],
    ['BlockData', nbt.byteArray(data)],
    ['BlockEntities', nbt.list('end', [])],
  ])
  return writeNbt('Schematic', root)
}

/** The gzipped .schem file. */
export function schematicFile(words: ArrayLike<number>): Uint8Array {
  return gzipSync(schematicNbt(words), { mtime: 0 })
}
