// Reading .mc files and turning machine code back into assembly.

import { CONDITION_NAMES, OPCODES, ROM_SIZE } from './isa'

export interface McParseResult {
  ok: boolean
  words: Uint16Array
  error?: string
  /** 0-based line of the error, when there is one. */
  errorLine?: number
}

/**
 * Parses a .mc file: one 16-digit binary word per line, as assembler.py
 * writes it. Files with other line lengths are read the way Batpu2-VM reads
 * them, as one run of bits split into 16-bit words.
 */
export function parseMc(text: string): McParseResult {
  const lines = text.split(/\r\n|\r|\n/)
  const words: number[] = []
  let regular = true
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (line === '') continue
    if (!/^[01]+$/.test(line)) {
      return { ok: false, words: new Uint16Array(), error: `Line ${i + 1} isn't binary: '${line.slice(0, 24)}'`, errorLine: i }
    }
    if (line.length !== 16) regular = false
    words.push(Number.parseInt(line, 2))
  }
  if (!regular) {
    const bits = text.replace(/\s+/g, '')
    if (bits.length % 16 !== 0) {
      return { ok: false, words: new Uint16Array(), error: `The file has ${bits.length} bits, which isn't a whole number of 16-bit instructions` }
    }
    words.length = 0
    for (let i = 0; i < bits.length; i += 16) words.push(Number.parseInt(bits.slice(i, i + 16), 2))
  }
  if (words.length > ROM_SIZE) {
    return { ok: false, words: new Uint16Array(), error: `Program is ${words.length} instructions; the CPU holds ${ROM_SIZE}` }
  }
  return { ok: true, words: Uint16Array.from(words) }
}

const reg = (n: number) => `r${n}`

export interface DisassembledLine {
  address: number
  text: string
  /** False when the word has bits the assembler can't produce. */
  exact: boolean
}

/**
 * Disassembles one word. Jump targets use `label(address)` when given, so the
 * output can be assembled again.
 */
export function disassembleWord(word: number, label?: (address: number) => string | undefined): { text: string; exact: boolean } {
  const op = word >>> 12
  const a = (word >>> 8) & 0xf
  const b = (word >>> 4) & 0xf
  const c = word & 0xf
  const addr = word & 1023
  const name = OPCODES[op].toUpperCase()
  const target = (x: number) => label?.(x) ?? String(x)
  let text: string
  let exact = true
  switch (op) {
    case 0:
    case 1:
    case 13:
      text = name
      exact = (word & 0xfff) === 0
      break
    case 2:
    case 3:
    case 4:
    case 5:
    case 6:
      text = `${name} ${reg(a)} ${reg(b)} ${reg(c)}`
      break
    case 7:
      text = `${name} ${reg(a)} ${reg(c)}`
      exact = b === 0
      break
    case 8:
    case 9:
      text = `${name} ${reg(a)} ${word & 0xff}`
      break
    case 10:
    case 12:
      text = `${name} ${target(addr)}`
      exact = (word & 0xc00) === 0
      break
    case 11:
      text = `${name} ${CONDITION_NAMES[(word >>> 10) & 3]} ${target(addr)}`
      break
    default: {
      const offset = (c ^ 8) - 8
      text = `${name} ${reg(a)} ${reg(b)}${offset !== 0 ? ` ${offset}` : ''}`
      break
    }
  }
  return { text, exact }
}

/**
 * Disassembles a whole program into assembly that assembles back to the same
 * words (when every word is `exact`), with `.addr_N` labels on jump targets.
 */
export function disassemble(words: ArrayLike<number>): { text: string; exact: boolean; lines: DisassembledLine[] } {
  const n = words.length
  const targets = new Set<number>()
  for (let i = 0; i < n; i++) {
    const op = words[i] >>> 12
    if (op === 10 || op === 11 || op === 12) {
      const t = words[i] & 1023
      if (t < n) targets.add(t)
    }
  }
  const width = String(Math.max(n - 1, 0)).length
  const labelName = (x: number) => (targets.has(x) ? `.addr_${String(x).padStart(width, '0')}` : undefined)
  const lines: DisassembledLine[] = []
  let exact = true
  let text = ''
  for (let i = 0; i < n; i++) {
    const d = disassembleWord(words[i], labelName)
    exact &&= d.exact
    const lbl = labelName(i)
    if (lbl) text += `${lbl}\n`
    const raw = d.exact ? '' : `  // raw ${words[i].toString(2).padStart(16, '0')}`
    text += `  ${d.text}${raw}\n`
    lines.push({ address: i, text: d.text, exact: d.exact })
  }
  return { text, exact, lines }
}
