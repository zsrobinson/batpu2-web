// The BatPU-2 instruction set: opcodes, operands, conditions, ports, the
// character set and the controller bits. Everything else (assembler, CPU,
// editor, reference page) reads from these tables.

export const ROM_SIZE = 1024
export const RAM_SIZE = 256
export const PORT_BASE = 240
export const STACK_DEPTH = 16
export const SCREEN_SIZE = 32
export const CHAR_COLUMNS = 10

export const OPCODES = [
  'nop',
  'hlt',
  'add',
  'sub',
  'nor',
  'and',
  'xor',
  'rsh',
  'ldi',
  'adi',
  'jmp',
  'brh',
  'cal',
  'ret',
  'lod',
  'str',
] as const
export type Opcode = (typeof OPCODES)[number]

export const PSEUDO_OPS = ['cmp', 'mov', 'lsh', 'inc', 'dec', 'not', 'neg'] as const
export type PseudoOp = (typeof PSEUDO_OPS)[number]

export const REGISTERS = Array.from({ length: 16 }, (_, i) => `r${i}`)

/** Condition spellings, one row per condition code 0..3. */
export const CONDITION_GROUPS: readonly (readonly string[])[] = [
  ['eq', '=', 'z', 'zero'],
  ['ne', '!=', 'nz', 'notzero'],
  ['ge', '>=', 'c', 'carry'],
  ['lt', '<', 'nc', 'notcarry'],
]
export const CONDITION_NAMES = ['zero', 'notzero', 'carry', 'notcarry'] as const
export const CONDITION_DOCS = [
  'Zero flag set (last result was 0, or A = B after SUB/CMP).',
  'Zero flag clear.',
  'Carry flag set (ADD/ADI overflowed past 255, or A ≥ B after SUB/CMP).',
  'Carry flag clear (A < B after SUB/CMP).',
]

export type PortDirection = 'store' | 'load'
export interface PortInfo {
  name: string
  address: number
  direction: PortDirection
  doc: string
}

export const PORTS: readonly PortInfo[] = [
  { name: 'pixel_x', address: 240, direction: 'store', doc: 'Sets the pixel X coordinate (low 5 bits).' },
  { name: 'pixel_y', address: 241, direction: 'store', doc: 'Sets the pixel Y coordinate (low 5 bits). Y = 0 is the bottom row.' },
  { name: 'draw_pixel', address: 242, direction: 'store', doc: 'Turns on the pixel at (X, Y) in the screen buffer.' },
  { name: 'clear_pixel', address: 243, direction: 'store', doc: 'Turns off the pixel at (X, Y) in the screen buffer.' },
  { name: 'load_pixel', address: 244, direction: 'load', doc: 'Reads the pixel at (X, Y) from the screen buffer: 1 if on, 0 if off.' },
  { name: 'buffer_screen', address: 245, direction: 'store', doc: 'Copies the screen buffer to the visible screen.' },
  { name: 'clear_screen_buffer', address: 246, direction: 'store', doc: 'Clears the screen buffer (the visible screen is unchanged).' },
  { name: 'write_char', address: 247, direction: 'store', doc: 'Appends a character code (0–29) to the character buffer.' },
  { name: 'buffer_chars', address: 248, direction: 'store', doc: 'Shows the character buffer on the 10-character display.' },
  { name: 'clear_chars_buffer', address: 249, direction: 'store', doc: 'Empties the character buffer (the display is unchanged).' },
  { name: 'show_number', address: 250, direction: 'store', doc: 'Shows the stored byte on the number display.' },
  { name: 'clear_number', address: 251, direction: 'store', doc: 'Blanks the number display.' },
  { name: 'signed_mode', address: 252, direction: 'store', doc: 'Number display shows -128..127 (two’s complement).' },
  { name: 'unsigned_mode', address: 253, direction: 'store', doc: 'Number display shows 0..255.' },
  { name: 'rng', address: 254, direction: 'load', doc: 'Reads a random byte.' },
  { name: 'controller_input', address: 255, direction: 'load', doc: 'Reads the controller: Start 128, Select 64, A 32, B 16, Up 8, Right 4, Down 2, Left 1.' },
]

export const PORT_BY_ADDRESS: ReadonlyMap<number, PortInfo> = new Map(PORTS.map((p) => [p.address, p]))
export const PORT_BY_NAME: ReadonlyMap<string, PortInfo> = new Map(PORTS.map((p) => [p.name, p]))

/** Character codes 0..29. */
export const CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ.!?'

export interface ControllerButton {
  id: 'start' | 'select' | 'a' | 'b' | 'up' | 'right' | 'down' | 'left'
  label: string
  bit: number
  /** Keyboard keys (KeyboardEvent.code) that press this button. */
  codes: string[]
  /** Short key names for the UI. */
  keys: string[]
  /**
   * In the Minecraft build A, B, Select and Start are stone buttons, each
   * wired through an SR latch: a press reads as 1 until the next load from
   * port 255, which resets the latches. The D-pad is four pressure plates
   * wired straight to the port, so it reads only while it is held.
   */
  latched: boolean
}

export const CONTROLLER: readonly ControllerButton[] = [
  { id: 'start', label: 'Start', bit: 128, codes: ['KeyY', 'Enter'], keys: ['Y', 'Enter'], latched: true },
  { id: 'select', label: 'Select', bit: 64, codes: ['KeyT', 'ShiftLeft', 'ShiftRight'], keys: ['T', 'Shift'], latched: true },
  { id: 'a', label: 'A', bit: 32, codes: ['KeyK'], keys: ['K'], latched: true },
  { id: 'b', label: 'B', bit: 16, codes: ['KeyJ'], keys: ['J'], latched: true },
  { id: 'up', label: 'Up', bit: 8, codes: ['KeyW', 'ArrowUp'], keys: ['W', '↑'], latched: false },
  { id: 'right', label: 'Right', bit: 4, codes: ['KeyD', 'ArrowRight'], keys: ['D', '→'], latched: false },
  { id: 'down', label: 'Down', bit: 2, codes: ['KeyS', 'ArrowDown'], keys: ['S', '↓'], latched: false },
  { id: 'left', label: 'Left', bit: 1, codes: ['KeyA', 'ArrowLeft'], keys: ['A', '←'], latched: false },
]

/** The controller bits behind a latch in the Minecraft build (A, B, Select and Start). */
export const LATCHED_BUTTONS = CONTROLLER.reduce((bits, b) => (b.latched ? bits | b.bit : bits), 0)

export type OperandKind = 'reg' | 'imm' | 'addr' | 'cond' | 'offset'
export interface OperandSpec {
  name: string
  kind: OperandKind
  optional?: boolean
}

export interface InstructionDoc {
  mnemonic: string
  opcode?: number
  operands: OperandSpec[]
  summary: string
  pseudocode: string
  flags: string
  /** For pseudo-instructions, what they expand to. */
  expands?: string
}

const regA: OperandSpec = { name: 'A', kind: 'reg' }
const regB: OperandSpec = { name: 'B', kind: 'reg' }
const regC: OperandSpec = { name: 'C', kind: 'reg' }

export const INSTRUCTIONS: readonly InstructionDoc[] = [
  { mnemonic: 'NOP', opcode: 0, operands: [], summary: 'Do nothing.', pseudocode: '—', flags: '—' },
  { mnemonic: 'HLT', opcode: 1, operands: [], summary: 'Stop the program.', pseudocode: 'halt', flags: '—' },
  { mnemonic: 'ADD', opcode: 2, operands: [regA, regB, regC], summary: 'Add two registers.', pseudocode: 'C ← A + B', flags: 'Z, C' },
  { mnemonic: 'SUB', opcode: 3, operands: [regA, regB, regC], summary: 'Subtract two registers.', pseudocode: 'C ← A − B', flags: 'Z, C (C = no borrow, A ≥ B)' },
  { mnemonic: 'NOR', opcode: 4, operands: [regA, regB, regC], summary: 'Bitwise NOR.', pseudocode: 'C ← ¬(A ∨ B)', flags: 'Z (C cleared)' },
  { mnemonic: 'AND', opcode: 5, operands: [regA, regB, regC], summary: 'Bitwise AND.', pseudocode: 'C ← A ∧ B', flags: 'Z (C cleared)' },
  { mnemonic: 'XOR', opcode: 6, operands: [regA, regB, regC], summary: 'Bitwise XOR.', pseudocode: 'C ← A ⊕ B', flags: 'Z (C cleared)' },
  { mnemonic: 'RSH', opcode: 7, operands: [regA, regC], summary: 'Logical shift right by one.', pseudocode: 'C ← A >> 1', flags: '—' },
  { mnemonic: 'LDI', opcode: 8, operands: [regA, { name: 'immediate', kind: 'imm' }], summary: 'Load an immediate.', pseudocode: 'A ← imm', flags: '—' },
  { mnemonic: 'ADI', opcode: 9, operands: [regA, { name: 'immediate', kind: 'imm' }], summary: 'Add an immediate.', pseudocode: 'A ← A + imm', flags: 'Z, C' },
  { mnemonic: 'JMP', opcode: 10, operands: [{ name: 'address', kind: 'addr' }], summary: 'Jump.', pseudocode: 'PC ← addr', flags: '—' },
  { mnemonic: 'BRH', opcode: 11, operands: [{ name: 'condition', kind: 'cond' }, { name: 'address', kind: 'addr' }], summary: 'Branch if the condition holds.', pseudocode: 'if cond: PC ← addr', flags: '—' },
  { mnemonic: 'CAL', opcode: 12, operands: [{ name: 'address', kind: 'addr' }], summary: 'Call: push PC + 1, then jump.', pseudocode: 'push PC + 1; PC ← addr', flags: '—' },
  { mnemonic: 'RET', opcode: 13, operands: [], summary: 'Return: pop the call stack into PC.', pseudocode: 'PC ← pop', flags: '—' },
  { mnemonic: 'LOD', opcode: 14, operands: [regA, regB, { name: 'offset', kind: 'offset', optional: true }], summary: 'Load from memory or a port.', pseudocode: 'B ← mem[A + offset]', flags: '—' },
  { mnemonic: 'STR', opcode: 15, operands: [regA, regB, { name: 'offset', kind: 'offset', optional: true }], summary: 'Store to memory or a port.', pseudocode: 'mem[A + offset] ← B', flags: '—' },
  { mnemonic: 'CMP', operands: [regA, regB], summary: 'Compare (subtract, discard the result).', pseudocode: 'A − B', flags: 'Z, C', expands: 'SUB A B r0' },
  { mnemonic: 'MOV', operands: [regA, regC], summary: 'Copy a register.', pseudocode: 'C ← A', flags: 'Z, C', expands: 'ADD A r0 C' },
  { mnemonic: 'LSH', operands: [regA, regC], summary: 'Shift left by one.', pseudocode: 'C ← A << 1', flags: 'Z, C', expands: 'ADD A A C' },
  { mnemonic: 'INC', operands: [regA], summary: 'Increment.', pseudocode: 'A ← A + 1', flags: 'Z, C', expands: 'ADI A 1' },
  { mnemonic: 'DEC', operands: [regA], summary: 'Decrement.', pseudocode: 'A ← A − 1', flags: 'Z, C', expands: 'ADI A -1' },
  { mnemonic: 'NOT', operands: [regA, regC], summary: 'Bitwise NOT.', pseudocode: 'C ← ¬A', flags: 'Z (C cleared)', expands: 'NOR A r0 C' },
  { mnemonic: 'NEG', operands: [regA, regC], summary: 'Negate (two’s complement).', pseudocode: 'C ← −A', flags: 'Z, C', expands: 'SUB r0 A C' },
]

export const INSTRUCTION_BY_NAME: ReadonlyMap<string, InstructionDoc> = new Map(
  INSTRUCTIONS.map((d) => [d.mnemonic.toLowerCase(), d]),
)

/** Which machine-code fields each opcode uses, for the reference page. */
export const ENCODING_FIELDS: Record<Opcode, string> = {
  nop: '0000 ---- ---- ----',
  hlt: '0001 ---- ---- ----',
  add: '0010 AAAA BBBB CCCC',
  sub: '0011 AAAA BBBB CCCC',
  nor: '0100 AAAA BBBB CCCC',
  and: '0101 AAAA BBBB CCCC',
  xor: '0110 AAAA BBBB CCCC',
  rsh: '0111 AAAA ---- CCCC',
  ldi: '1000 AAAA IIII IIII',
  adi: '1001 AAAA IIII IIII',
  jmp: '1010 --DD DDDD DDDD',
  brh: '1011 FFDD DDDD DDDD',
  cal: '1100 --DD DDDD DDDD',
  ret: '1101 ---- ---- ----',
  lod: '1110 AAAA BBBB OOOO',
  str: '1111 AAAA BBBB OOOO',
}

/** Python 3's str.isspace() characters (what str.split() splits on). */
export const PY_WHITESPACE =
  '\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0                　'
const WS = new Set(PY_WHITESPACE)
export const isPyWhitespace = (ch: string): boolean => WS.has(ch)
