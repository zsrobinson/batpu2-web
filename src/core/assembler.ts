// The BatPU-2 assembler. It follows assembler.py (mattbatwings/BatPU-2) step
// for step, so every program assembler.py accepts assembles to the same
// machine code, but it reports every problem with its line and columns
// instead of stopping at the first, and keeps a source map for the debugger.
//
// It deliberately rejects three things assembler.py lets through:
//  - a line whose first word isn't an instruction (assembler.py emits the
//    symbol's value shifted into the opcode bits and ignores the operands),
//  - `define` of an instruction name (assembler.py would then encode that
//    instruction with the defined value as its opcode),
//  - programs longer than the 1024 words of instruction memory.

import {
  CONDITION_GROUPS,
  CHARSET,
  INSTRUCTION_BY_NAME,
  OPCODES,
  PORTS,
  PSEUDO_OPS,
  REGISTERS,
  ROM_SIZE,
  isPyWhitespace,
  type Opcode,
} from './isa'
import { parsePyInt0, parsePyInt10 } from './pyint'

export type Severity = 'error' | 'warning'

export interface Diagnostic {
  severity: Severity
  message: string
  /** 0-based line. */
  line: number
  /** Column range on that line (UTF-16 code units, end exclusive). */
  from: number
  to: number
}

export interface SymbolDef {
  name: string
  value: number
  line: number
  from: number
  to: number
}

export interface AssembleResult {
  ok: boolean
  /** Machine code, one word per instruction (only meaningful when ok). */
  words: Uint16Array
  diagnostics: Diagnostic[]
  /** Source line of each instruction address. */
  addressToLine: number[]
  /** Instruction address of each source line that holds an instruction. */
  lineToAddress: Map<number, number>
  /** Labels in the file, by lowercased name (last definition wins). */
  labels: Map<string, SymbolDef>
  /** Defines in the file, by lowercased name (last definition wins). */
  defines: Map<string, SymbolDef>
}

interface Token {
  /** Lowercased text, as assembler.py sees it. */
  text: string
  line: number
  from: number
  to: number
}

const OPCODE_INDEX: ReadonlyMap<string, number> = new Map(OPCODES.map((o, i) => [o, i]))
const PSEUDO_SET: ReadonlySet<string> = new Set(PSEUDO_OPS)

/** assembler.py's built-in symbol table. */
function builtinSymbols(): Map<string, number> {
  const symbols = new Map<string, number>()
  OPCODES.forEach((o, i) => symbols.set(o, i))
  REGISTERS.forEach((r, i) => symbols.set(r, i))
  for (const [code, group] of CONDITION_GROUPS.entries()) for (const name of group) symbols.set(name, code)
  for (const p of PORTS) symbols.set(p.name, p.address)
  for (const [i, ch] of [...CHARSET.toLowerCase()].entries()) {
    symbols.set(`"${ch}"`, i)
    symbols.set(`'${ch}'`, i)
  }
  return symbols
}

const BUILTINS = builtinSymbols()

/** Splits source text into lines the way Python's text mode does. */
export function splitLines(source: string): string[] {
  return source.split(/\r\n|\r|\n/)
}

/** Index of the first comment character, or -1. */
export function commentStart(line: string): number {
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '/' || c === ';' || c === '#') return i
  }
  return -1
}

/** The words of one line (after the comment is cut), with their columns. */
export function lineTokens(line: string, lineNo: number): Token[] {
  const cut = commentStart(line)
  const code = cut === -1 ? line : line.slice(0, cut)
  const tokens: Token[] = []
  let i = 0
  while (i < code.length) {
    while (i < code.length && isPyWhitespace(code[i])) i++
    if (i >= code.length) break
    const start = i
    while (i < code.length && !isPyWhitespace(code[i])) i++
    tokens.push({ text: code.slice(start, i).toLowerCase(), line: lineNo, from: start, to: i })
  }
  return tokens
}

const OPERAND_COUNT: Record<Opcode, number> = {
  nop: 0,
  hlt: 0,
  ret: 0,
  jmp: 1,
  cal: 1,
  rsh: 2,
  ldi: 2,
  adi: 2,
  brh: 2,
  add: 3,
  sub: 3,
  nor: 3,
  and: 3,
  xor: 3,
  lod: 3,
  str: 3,
}

const PSEUDO_OPERANDS: Record<string, number> = { cmp: 2, mov: 2, lsh: 2, inc: 1, dec: 1, not: 2, neg: 2 }

function operandHint(mnemonic: string): string {
  const doc = INSTRUCTION_BY_NAME.get(mnemonic)
  if (!doc) return ''
  return doc.operands.map((o) => (o.optional ? `[${o.name}]` : o.name)).join(' ')
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function assemble(source: string): AssembleResult {
  const lines = splitLines(source)
  const diagnostics: Diagnostic[] = []
  const err = (t: { line: number; from: number; to: number }, message: string) =>
    diagnostics.push({ severity: 'error', message, line: t.line, from: t.from, to: t.to })
  const warn = (t: { line: number; from: number; to: number }, message: string) =>
    diagnostics.push({ severity: 'warning', message, line: t.line, from: t.from, to: t.to })

  const symbols = new Map(BUILTINS)
  const labels = new Map<string, SymbolDef>()
  const defines = new Map<string, SymbolDef>()
  const userDefs = new Map<string, SymbolDef>()
  const instructions: Token[][] = []

  // Pass 1: defines and labels, in file order (a later definition replaces an
  // earlier one, as in assembler.py's dict).
  for (const [lineNo, line] of lines.entries()) {
    const words = lineTokens(line, lineNo)
    if (words.length === 0) continue
    const first = words[0]
    if (first.text === 'define') {
      if (words.length < 3) {
        err({ line: lineNo, from: first.from, to: words[words.length - 1].to }, 'define needs a name and a value: define name 42')
        continue
      }
      const nameTok = words[1]
      const valueTok = words[2]
      const value = parsePyInt10(valueTok.text)
      if (value === null) {
        err(valueTok, `define value '${valueTok.text}' must be a decimal integer (assembler.py reads it with int())`)
        continue
      }
      if (OPCODE_INDEX.has(nameTok.text)) {
        err(nameTok, `Can't define '${nameTok.text}': it's an instruction name`)
        continue
      }
      if (words.length > 3) {
        warn({ line: lineNo, from: words[3].from, to: words[words.length - 1].to }, 'Ignored: define takes only a name and a value')
      }
      const def: SymbolDef = { name: nameTok.text, value, line: lineNo, from: nameTok.from, to: nameTok.to }
      const previous = userDefs.get(nameTok.text)
      if (previous) {
        warn(nameTok, `Redefines '${nameTok.text}' from line ${previous.line + 1}; the last definition wins everywhere in the file`)
      } else if (BUILTINS.has(nameTok.text) || PSEUDO_SET.has(nameTok.text)) {
        warn(nameTok, `'${nameTok.text}' is a built-in name; this define replaces it everywhere in the file`)
      }
      symbols.set(nameTok.text, value)
      userDefs.set(nameTok.text, def)
      defines.set(nameTok.text, def)
      labels.delete(nameTok.text)
    } else if (first.text[0] === '.') {
      const def: SymbolDef = { name: first.text, value: instructions.length, line: lineNo, from: first.from, to: first.to }
      const previous = userDefs.get(first.text)
      if (previous) {
        warn(first, `Redefines '${first.text}' from line ${previous.line + 1}; the last definition wins everywhere in the file`)
      }
      symbols.set(first.text, instructions.length)
      userDefs.set(first.text, def)
      labels.set(first.text, def)
      defines.delete(first.text)
      if (words.length > 1) instructions.push(words.slice(1))
    } else {
      instructions.push(words)
    }
  }

  // Pass 2: translate each instruction.
  const words = new Uint16Array(Math.min(instructions.length, ROM_SIZE))
  const addressToLine: number[] = []
  const lineToAddress = new Map<number, number>()

  for (const [pc, original] of instructions.entries()) {
    const mnemonicTok = original[0]
    addressToLine.push(mnemonicTok.line)
    lineToAddress.set(mnemonicTok.line, pc)
    if (pc === ROM_SIZE) {
      err(
        { line: mnemonicTok.line, from: mnemonicTok.from, to: original[original.length - 1].to },
        `Program is ${instructions.length} instructions; the CPU holds ${ROM_SIZE}`,
      )
    }

    let ws: Token[] = original
    const synth = (text: string): Token => ({ ...mnemonicTok, text })

    // Pseudo-instructions.
    const name = mnemonicTok.text
    if (PSEUDO_SET.has(name)) {
      const need = PSEUDO_OPERANDS[name]
      const have = original.length - 1
      if (have < need) {
        err(
          { line: mnemonicTok.line, from: mnemonicTok.from, to: original[original.length - 1].to },
          `${name.toUpperCase()} needs ${plural(need, 'operand')} (${operandHint(name)}), got ${have}`,
        )
        continue
      }
      if (have > need) {
        warn(
          { line: mnemonicTok.line, from: original[need + 1].from, to: original[original.length - 1].to },
          `Ignored: ${name.toUpperCase()} takes ${plural(need, 'operand')}`,
        )
      }
      const w = original
      switch (name) {
        case 'cmp':
          ws = [{ ...mnemonicTok, text: 'sub' }, w[1], w[2], synth('r0')]
          break
        case 'mov':
          ws = [{ ...mnemonicTok, text: 'add' }, w[1], synth('r0'), w[2]]
          break
        case 'lsh':
          ws = [{ ...mnemonicTok, text: 'add' }, w[1], w[1], w[2]]
          break
        case 'inc':
          ws = [{ ...mnemonicTok, text: 'adi' }, w[1], synth('1')]
          break
        case 'dec':
          ws = [{ ...mnemonicTok, text: 'adi' }, w[1], synth('-1')]
          break
        case 'not':
          ws = [{ ...mnemonicTok, text: 'nor' }, w[1], synth('r0'), w[2]]
          break
        case 'neg':
          ws = [{ ...mnemonicTok, text: 'sub' }, synth('r0'), w[1], w[2]]
          break
      }
    }

    // lod/str optional offset.
    if ((ws[0].text === 'lod' || ws[0].text === 'str') && ws.length === 3) {
      ws = [...ws, synth('0')]
    }

    // The space character: ' ' splits into two quote words.
    if (ws.length >= 2) {
      const last = ws[ws.length - 1]
      const prev = ws[ws.length - 2]
      const isQuote = (t: Token) => t.text === '"' || t.text === "'"
      if (isQuote(last) && isQuote(prev)) {
        ws = [...ws.slice(0, -2), { ...prev, text: "' '", to: last.to }]
      }
    }

    const opcode = ws[0].text
    const opIndex = OPCODE_INDEX.get(opcode)
    if (opIndex === undefined) {
      if (symbols.has(opcode) || opcode[0] === '-' || /^[0-9]/.test(opcode)) {
        err(ws[0], `'${opcode}' isn't an instruction`)
      } else {
        err(ws[0], `Unknown instruction '${opcode}'`)
      }
      continue
    }

    // Resolve every word, as assembler.py does before checking anything else.
    const values: (number | null)[] = []
    for (const t of ws.slice(1)) {
      const w = t.text
      let v: number | null
      if ('-0123456789'.includes(w[0])) {
        v = parsePyInt0(w)
        if (v === null) {
          const hint = /^-?0[0-9]/.test(w) ? ' (leading zeros aren’t allowed; write 0o17 for octal)' : ''
          err(t, `'${w}' isn't a valid number${hint}`)
        }
      } else {
        v = symbols.get(w) ?? null
        if (v === null) {
          if (w[0] === '.') err(t, `Unknown label '${w}'`)
          else if (/^r[0-9]+$/.test(w)) err(t, `Unknown register '${w}' (registers are r0 to r15)`)
          else if (/^['"].*['"]$/.test(w)) err(t, `Unknown character ${w} (characters are A–Z, space, . ! ?)`)
          else err(t, `Unknown symbol '${w}'`)
        }
      }
      values.push(v)
    }

    const op = opcode as Opcode
    const need = OPERAND_COUNT[op]
    const have = ws.length - 1
    if (have !== need) {
      const range = { line: mnemonicTok.line, from: ws[0].from, to: original[original.length - 1].to }
      if (op === 'lod' || op === 'str') {
        err(range, `${opcode.toUpperCase()} needs 2 or 3 operands (${operandHint(opcode)}), got ${have}`)
      } else if (need === 0) {
        err(range, `${opcode.toUpperCase()} takes no operands, got ${have}`)
      } else {
        err(range, `${opcode.toUpperCase()} needs ${plural(need, 'operand')} (${operandHint(opcode)}), got ${have}`)
      }
      continue
    }
    if (values.some((v) => v === null)) continue
    const v = values as number[]
    const tok = (i: number) => ws[i + 1]

    let code = opIndex << 12
    let bad = false
    const check = (i: number, ok: boolean, message: string) => {
      if (!ok) {
        err(tok(i), message)
        bad = true
      }
    }
    const isReg = (x: number) => Number.isInteger(x) && x >= 0 && x <= 15
    const regMsg = (x: number) => `Register ${x} is out of range (0 to 15)`

    switch (op) {
      case 'add':
      case 'sub':
      case 'nor':
      case 'and':
      case 'xor':
        check(0, isReg(v[0]), regMsg(v[0]))
        check(1, isReg(v[1]), regMsg(v[1]))
        check(2, isReg(v[2]), regMsg(v[2]))
        code |= (v[0] << 8) | (v[1] << 4) | v[2]
        break
      case 'rsh':
        check(0, isReg(v[0]), regMsg(v[0]))
        check(1, isReg(v[1]), regMsg(v[1]))
        code |= (v[0] << 8) | v[1]
        break
      case 'ldi':
      case 'adi':
        check(0, isReg(v[0]), regMsg(v[0]))
        check(1, v[1] >= -128 && v[1] <= 255, `Immediate ${v[1]} is out of range (-128 to 255)`)
        code |= (v[0] << 8) | (v[1] & 0xff)
        break
      case 'jmp':
      case 'cal':
        check(0, v[0] >= 0 && v[0] <= 1023, `Address ${v[0]} is out of range (0 to 1023)`)
        code |= v[0]
        break
      case 'brh':
        check(0, v[0] >= 0 && v[0] <= 3, `Condition ${v[0]} is out of range (0 to 3)`)
        check(1, v[1] >= 0 && v[1] <= 1023, `Address ${v[1]} is out of range (0 to 1023)`)
        code |= (v[0] << 10) | v[1]
        break
      case 'lod':
      case 'str':
        check(0, isReg(v[0]), regMsg(v[0]))
        check(1, isReg(v[1]), regMsg(v[1]))
        check(2, v[2] >= -8 && v[2] <= 7, `Offset ${v[2]} is out of range (-8 to 7)`)
        code |= (v[0] << 8) | (v[1] << 4) | (v[2] & 0xf)
        break
      default:
        break
    }
    if (!bad && pc < ROM_SIZE) words[pc] = code
  }

  diagnostics.sort((a, b) => a.line - b.line || a.from - b.from)
  const ok = !diagnostics.some((d) => d.severity === 'error')
  return { ok, words, diagnostics, addressToLine, lineToAddress, labels, defines }
}

/** Machine code as assembler.py writes it: one 16-digit binary line per word. */
export function toMcText(words: ArrayLike<number>): string {
  let out = ''
  for (let i = 0; i < words.length; i++) out += `${words[i].toString(2).padStart(16, '0')}\n`
  return out
}
