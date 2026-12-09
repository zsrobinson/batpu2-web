// The front of BatPU-2's I/O unit as a grid of blocks, laid out like the
// build in Minecraft (measured from footage of it): a black slab with the
// 10-character display (3×5 lamps per character) and the number display (a
// minus sign and three 3×5 lamp digits) across the top, and the 32×32 screen
// below (each pixel is 2×2 lamps).

import { CHARSET, CHAR_COLUMNS, SCREEN_SIZE } from './isa'

// ---------------------------------------------------------------- geometry

/** The slab, in blocks. */
export const FACE_W = 68
export const FACE_H = 82
const MARGIN = 2
/** The top row (characters and number), 5 blocks tall. */
const TOP_Y = MARGIN
/** The screen: 64×64 blocks, below a 9-block gap. */
const SCREEN_X = MARGIN
const SCREEN_Y = TOP_Y + 5 + 9
const SCREEN_BLOCKS = SCREEN_SIZE * 2
/** Characters: 3 wide with 1-block gaps, from the screen's left edge. */
const CHARS_X = MARGIN
/** Number display: minus (2), gap, three digits (3) with gaps; right-aligned to the screen. */
const NUMBER_W = 2 + 1 + 3 + 1 + 3 + 1 + 3
const NUMBER_X = SCREEN_X + SCREEN_BLOCKS - NUMBER_W

// ---------------------------------------------------------------- colours

export const LAMP_COLORS = {
  frame: '#131313',
  offEdge: '#5a2103',
  offPane: '#8c4a28',
  onEdge: '#b2722f',
  onPane: '#f8d5a2',
}

// ---------------------------------------------------------------- glyphs

/** A 3×5 font for the character codes (rows top to bottom, '#' lit). */
const FONT: Record<string, string> = {
  ' ': '... ... ... ... ...',
  A: '### #.# ### #.# #.#',
  B: '##. #.# ##. #.# ##.',
  C: '### #.. #.. #.. ###',
  D: '##. #.# #.# #.# ##.',
  E: '### #.. ##. #.. ###',
  F: '### #.. ##. #.. #..',
  G: '### #.. #.# #.# ###',
  H: '#.# #.# ### #.# #.#',
  I: '### .#. .#. .#. ###',
  J: '..# ..# ..# #.# ###',
  K: '#.# #.# ##. #.# #.#',
  L: '#.. #.. #.. #.. ###',
  M: '#.# ### ### #.# #.#',
  N: '### #.# #.# #.# #.#',
  O: '### #.# #.# #.# ###',
  P: '### #.# ### #.. #..',
  Q: '### #.# #.# ### ..#',
  R: '### #.# ##. #.# #.#',
  S: '### #.. ### ..# ###',
  T: '### .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# ###',
  V: '#.# #.# #.# #.# .#.',
  W: '#.# #.# ### ### #.#',
  X: '#.# #.# .#. #.# #.#',
  Y: '#.# #.# .#. .#. .#.',
  Z: '### ..# .#. #.. ###',
  '.': '... ... ... ... .#.',
  '!': '.#. .#. .#. ... .#.',
  '?': '### ..# .## ... .#.',
}

const glyph = (ch: string): boolean[] => (FONT[ch] ?? FONT[' ']).replace(/ /g, '').split('').map((c) => c === '#')

/** Lamp positions (x, y in a 3×5 digit) of each of the seven segments. */
const SEGMENT_LAMPS: Record<string, [number, number][]> = {
  a: [[0, 0], [1, 0], [2, 0]],
  b: [[2, 0], [2, 1], [2, 2]],
  c: [[2, 2], [2, 3], [2, 4]],
  d: [[0, 4], [1, 4], [2, 4]],
  e: [[0, 2], [0, 3], [0, 4]],
  f: [[0, 0], [0, 1], [0, 2]],
  g: [[0, 2], [1, 2], [2, 2]],
}
const DIGIT_SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  ' ': '',
}

/** Block states: 0 frame, 1 unlit lamp, 2 lit lamp. */
export function faceBlocks(state: {
  visible: ArrayLike<number>
  shownChars: number[]
  numberText: string
}): Uint8Array {
  const out = new Uint8Array(FACE_W * FACE_H)
  const set = (x: number, y: number, lit: boolean) => {
    out[y * FACE_W + x] = lit ? 2 : 1
  }
  // Characters.
  for (let c = 0; c < CHAR_COLUMNS; c++) {
    const code = c < state.shownChars.length ? state.shownChars[c] : 0
    const g = glyph(CHARSET[code] ?? ' ')
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) set(CHARS_X + c * 4 + x, TOP_Y + y, g[y * 3 + x])
  }
  // Number: right-aligned digits, minus sign on the left.
  const text = state.numberText
  const negative = text.startsWith('-')
  const digits = (negative ? text.slice(1) : text).padStart(3, ' ').slice(-3)
  set(NUMBER_X, TOP_Y + 2, negative)
  set(NUMBER_X + 1, TOP_Y + 2, negative)
  for (let d = 0; d < 3; d++) {
    const x0 = NUMBER_X + 3 + d * 4
    const lit = new Set<string>()
    for (const s of DIGIT_SEGMENTS[digits[d]] ?? '') for (const [x, y] of SEGMENT_LAMPS[s]) lit.add(`${x},${y}`)
    for (const s of 'abcdefg') for (const [x, y] of SEGMENT_LAMPS[s]) set(x0 + x, TOP_Y + y, lit.has(`${x},${y}`))
  }
  // Screen: row 0 is the bottom.
  for (let py = 0; py < SCREEN_SIZE; py++) {
    for (let px = 0; px < SCREEN_SIZE; px++) {
      const lit = state.visible[py * SCREEN_SIZE + px] === 1
      const bx = SCREEN_X + px * 2
      const by = SCREEN_Y + (SCREEN_SIZE - 1 - py) * 2
      set(bx, by, lit)
      set(bx + 1, by, lit)
      set(bx, by + 1, lit)
      set(bx + 1, by + 1, lit)
    }
  }
  return out
}
