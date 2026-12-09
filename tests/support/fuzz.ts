// Random BatPU-2 assembly for differential tests against assembler.py.
//
// It writes every construct assembler.py understands (labels alone and
// inline, defines before and after use, every number spelling Python's int()
// takes, conditions, ports, characters including ' ', pseudo-instructions,
// all three comment characters, mixed case, tabs, CRLF), and can mutate a
// program into one that may or may not assemble. It never writes the three
// things BatPU-2 Web rejects on purpose (see src/core/assembler.ts): a non-
// instruction first word, a define of an instruction name, or more than 1024
// instructions.

import { CHARSET, CONDITION_GROUPS, PORTS } from '../../src/core/isa'

export type Rand = () => number

export function makeRand(seed: number): Rand {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Gen {
  constructor(readonly r: Rand) {}
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.r() * (hi - lo + 1))
  }
  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.r() * xs.length)]
  }
  chance(p: number): boolean {
    return this.r() < p
  }
  /** Random upper/lower casing. */
  casing(s: string): string {
    const mode = this.int(0, 3)
    if (mode === 0) return s.toLowerCase()
    if (mode === 1) return s.toUpperCase()
    if (mode === 2) return s[0].toUpperCase() + s.slice(1).toLowerCase()
    return [...s].map((c) => (this.chance(0.5) ? c.toUpperCase() : c.toLowerCase())).join('')
  }
  /** A number spelled any way Python's int(x, 0) accepts. */
  number(v: number): string {
    const neg = v < 0
    const a = Math.abs(v)
    const sign = neg ? '-' : ''
    const form = this.int(0, 9)
    const underscore = (digits: string) =>
      digits.length > 1 && this.chance(0.3) ? `${digits[0]}_${digits.slice(1)}` : digits
    switch (form) {
      case 0:
      case 1:
      case 2:
        return sign + underscore(String(a))
      case 3:
        return `${sign}0${this.pick(['x', 'X'])}${this.chance(0.2) ? '_' : ''}${underscore(a.toString(16))}`
      case 4:
        return `${sign}0x${a.toString(16).toUpperCase()}`
      case 5:
        return `${sign}0${this.pick(['b', 'B'])}${underscore(a.toString(2))}`
      case 6:
        return `${sign}0${this.pick(['o', 'O'])}${underscore(a.toString(8))}`
      case 7:
        return a === 0 ? this.pick(['0', '00', '0_0', '-0', '0x0', '0b0']) : sign + String(a)
      default:
        return sign + String(a)
    }
  }
  /** A define value spelled the way Python's int(x) accepts. */
  defineValue(v: number): string {
    const neg = v < 0
    let s = String(Math.abs(v))
    if (this.chance(0.2)) s = `0${s}`
    if (s.length > 1 && this.chance(0.2)) s = `${s[0]}_${s.slice(1)}`
    if (neg) return `-${s}`
    return this.chance(0.1) ? `+${s}` : s
  }
}

interface Ctx {
  g: Gen
  labels: string[]
  /** Define name -> value. */
  defines: Map<string, number>
}

function defineWithin(ctx: Ctx, lo: number, hi: number): string | null {
  const names = [...ctx.defines].filter(([, v]) => v >= lo && v <= hi).map(([n]) => n)
  return names.length ? ctx.g.pick(names) : null
}

function reg(ctx: Ctx): string {
  const { g } = ctx
  const roll = g.r()
  if (roll < 0.8) return g.casing(`r${g.int(0, 15)}`)
  if (roll < 0.9) return g.number(g.int(0, 15))
  return defineWithin(ctx, 0, 15) ?? `r${g.int(0, 15)}`
}

function charLiteral(g: Gen): string {
  const i = g.int(0, CHARSET.length - 1)
  const q = g.pick(["'", '"'])
  if (i === 0) return `${q} ${g.pick(["'", '"'])}`
  return `${q}${g.casing(CHARSET[i])}${q}`
}

function imm(ctx: Ctx): string {
  const { g } = ctx
  const roll = g.r()
  if (roll < 0.45) return g.number(g.int(-128, 255))
  if (roll < 0.6) return charLiteral(g)
  if (roll < 0.72) return g.casing(g.pick(PORTS).name)
  if (roll < 0.8 && ctx.labels.length) return g.pick(ctx.labels)
  if (roll < 0.88) return defineWithin(ctx, -128, 255) ?? '0'
  if (roll < 0.94) return g.casing(`r${g.int(0, 15)}`)
  return g.casing(g.pick(g.pick(CONDITION_GROUPS)))
}

function addr(ctx: Ctx): string {
  const { g } = ctx
  const roll = g.r()
  if (roll < 0.65 && ctx.labels.length) return g.pick(ctx.labels)
  if (roll < 0.9) return g.number(g.int(0, 1023))
  return defineWithin(ctx, 0, 1023) ?? '0'
}

function cond(ctx: Ctx): string {
  const { g } = ctx
  const roll = g.r()
  if (roll < 0.85) return g.casing(g.pick(g.pick(CONDITION_GROUPS)))
  if (roll < 0.95) return g.number(g.int(0, 3))
  return defineWithin(ctx, 0, 3) ?? 'z'
}

function offset(ctx: Ctx): string | null {
  const { g } = ctx
  const roll = g.r()
  if (roll < 0.4) return null
  if (roll < 0.9) return g.number(g.int(-8, 7))
  return defineWithin(ctx, -8, 7) ?? '0'
}

const FORMS: Record<string, (ctx: Ctx) => (string | null)[]> = {
  nop: () => [],
  hlt: () => [],
  ret: () => [],
  add: (c) => [reg(c), reg(c), reg(c)],
  sub: (c) => [reg(c), reg(c), reg(c)],
  nor: (c) => [reg(c), reg(c), reg(c)],
  and: (c) => [reg(c), reg(c), reg(c)],
  xor: (c) => [reg(c), reg(c), reg(c)],
  rsh: (c) => [reg(c), reg(c)],
  ldi: (c) => [reg(c), imm(c)],
  adi: (c) => [reg(c), imm(c)],
  jmp: (c) => [addr(c)],
  cal: (c) => [addr(c)],
  brh: (c) => [cond(c), addr(c)],
  lod: (c) => [reg(c), reg(c), offset(c)],
  str: (c) => [reg(c), reg(c), offset(c)],
  cmp: (c) => [reg(c), reg(c)],
  mov: (c) => [reg(c), reg(c)],
  lsh: (c) => [reg(c), reg(c)],
  inc: (c) => [reg(c)],
  dec: (c) => [reg(c)],
  not: (c) => [reg(c), reg(c)],
  neg: (c) => [reg(c), reg(c)],
}
const MNEMONICS = Object.keys(FORMS)

function sep(g: Gen): string {
  return g.pick([' ', ' ', ' ', '  ', '\t', ' \t ', ' ', '　'])
}

function comment(g: Gen): string {
  const mark = g.pick(['//', '/', ';', '#', ';;'])
  return `${mark}${g.pick(['', ' ', '  '])}${g.pick(['note', 'LDI r1 300', 'add r16', 'x / y ; z # w', "it's"])}`
}

/** A random program that assembler.py should accept. */
export function randomProgram(g: Gen): string {
  const n = g.int(1, 70)
  const labelCount = g.int(0, Math.min(8, n))
  const labels = Array.from({ length: labelCount }, (_, i) => `.${g.pick(['loop', 'L', 'done', 'x', 'start_here'])}${i}`)
  const defineCount = g.int(0, 5)
  const defines = new Map<string, number>()
  for (let i = 0; i < defineCount; i++) {
    const name = `${g.pick(['val', 'K', 'max_x', 'port', 'limit'])}${i}`
    defines.set(name.toLowerCase(), g.int(-128, 255))
  }
  // Where labels and defines go (labels on instructions, defines anywhere).
  const labelAt = new Map<number, string>()
  for (const l of labels) labelAt.set(g.int(0, n - 1), l)
  const ctx: Ctx = { g, labels: [...labelAt.values()].map((l) => l.toLowerCase()), defines }
  const lines: string[] = []
  const defineLines = [...defines].map(([name, v]) => `${g.casing('define')}${sep(g)}${g.casing(name)}${sep(g)}${g.defineValue(v)}`)

  for (let i = 0; i < n; i++) {
    while (defineLines.length && g.chance(0.08)) lines.push(defineLines.pop() as string)
    if (g.chance(0.1)) lines.push(g.chance(0.5) ? '' : comment(g))
    const m = g.pick(MNEMONICS)
    const ops = FORMS[m](ctx).filter((o): o is string => o !== null)
    // Pseudo-instructions ignore extra operands in assembler.py.
    if (['cmp', 'mov', 'lsh', 'inc', 'dec', 'not', 'neg'].includes(m) && g.chance(0.05)) ops.push(reg(ctx))
    let text = [g.casing(m), ...ops].join(sep(g))
    if (g.chance(0.15)) text += (g.chance(0.5) ? sep(g) : '') + comment(g)
    const label = labelAt.get(i)
    if (label !== undefined) {
      if (g.chance(0.5)) lines.push(g.casing(label) + (g.chance(0.3) ? sep(g) + comment(g) : ''))
      else text = g.casing(label) + sep(g) + text
    }
    lines.push((g.chance(0.2) ? sep(g) : '') + text + (g.chance(0.1) ? sep(g) : ''))
  }
  lines.push(...defineLines)
  const eol = g.pick(['\n', '\n', '\r\n'])
  return lines.join(eol) + (g.chance(0.7) ? eol : '')
}

const BAD_TOKENS = [
  'r16', 'r-1', 'foo', '.nowhere', '010', '0x', '1__0', '0b2', '-', '--1', '0o8', "'ab'", '"', '256', '-129', '1024',
  '-1', '4', '8', '-9', '99999999999999999999', '0x400', '+5', 'r1r2', "'@'", '1.5',
]

/** Mutates a program in ways that may or may not still assemble. */
export function mutateProgram(g: Gen, source: string): string {
  const lines = source.split(/\r\n|\n/)
  const count = g.int(1, 3)
  for (let k = 0; k < count; k++) {
    const idx = g.int(0, lines.length - 1)
    const line = lines[idx]
    const code = line.split(/[/;#]/)[0]
    const words = code.split(/[ \t 　]+/).filter(Boolean)
    if (words.length === 0) continue
    const isDefine = words[0].toLowerCase() === 'define'
    const isLabelOnly = words[0].startsWith('.') && words.length === 1
    if (isLabelOnly) continue
    const first = words[0].startsWith('.') ? 1 : 0
    const kind = g.int(0, 5)
    if (isDefine) {
      const variants = [
        'define',
        `define ${words[1] ?? 'x'}`,
        `define ${words[1] ?? 'x'} 0x10`,
        `define ${words[1] ?? 'x'} abc`,
        `define ${words[1] ?? 'x'} 1__0`,
        `define ${words[1] ?? 'x'} ${g.int(-300, 1100)}`,
        `define ${words[1] ?? 'x'} 5 extra`,
      ]
      lines[idx] = g.pick(variants)
      continue
    }
    if (words.length <= first + 1 && kind < 3) {
      // An instruction with no operands: give it one.
      lines[idx] = `${code} ${g.pick(BAD_TOKENS)}`
      continue
    }
    const opIndex = g.int(first + 1, Math.max(first + 1, words.length - 1))
    if (kind === 0 || kind === 1 || kind === 2) {
      words[opIndex] = g.pick(BAD_TOKENS)
      lines[idx] = words.join(' ')
    } else if (kind === 3) {
      words.splice(opIndex, 1)
      lines[idx] = words.join(' ')
    } else if (kind === 4) {
      words.push(g.pick(['r1', '0', 'z', '.nowhere']))
      lines[idx] = words.join(' ')
    } else {
      words[first] = g.pick(['foo', 'addd', 'ld', 'mov2', 'jump'])
      lines[idx] = words.join(' ')
    }
  }
  return lines.join('\n')
}

/** Hand-picked edge cases that exercise assembler.py's quirks. */
export const EDGE_CASES: string[] = [
  "ldi r1 ' '",
  'ldi r1 " "',
  'ldi r1 \' "',
  "str r1 r2 ' '",
  "lod r1 ' '",
  "lod r1 r2 ' '",
  'define x 007\nldi r1 x',
  'define x +5\nldi r1 x',
  'define x 1_0\nldi r1 x',
  'define x -3\nlod r1 r2 x',
  'define x 0x10\nldi r1 x',
  'define x\nnop',
  'define\nnop',
  'define x 5 junk\nldi r1 x',
  'ldi r1 x\ndefine x 9',
  'define x 1\ndefine x 2\nldi r1 x',
  'define .a 7\n.a\nldi r1 .a',
  '.a\ndefine .a 7\nldi r1 .a',
  'ldi r1 0_0',
  'ldi r1 00',
  'ldi r1 010',
  'ldi r1 0x_f',
  'ldi r1 0X1F',
  'ldi r1 -0b1',
  'ldi r1 -0',
  'ldi r1 -0x80',
  'ldi r1 0b1_0',
  'ldi r1 0b_10',
  'ldi r1 0x__f',
  'ldi r1 1_',
  'ldi r1 255',
  'ldi r1 256',
  'ldi r1 -128',
  'adi r1 -129',
  'cmp r1 r2 r3',
  'inc r1 r2',
  'inc',
  'cmp r1',
  'neg r1 r2',
  'not r1 r2',
  'lsh r3 r4',
  'mov r3 r4',
  'dec r9',
  '.a\n.a\njmp .a',
  'nop\rnop\rjmp 1',
  'nop\r\nhlt\r\n',
  'ldi r1　5',
  'ldi\x1cr1\x1f5',
  'ldi r1 5 ',
  '﻿nop',
  'brh >= 3\nbrh != 3\nbrh < 3\nbrh = 3',
  'brh notcarry 0\nbrh CARRY 0\nbrh NotZero 0',
  'brh 4 0',
  'jmp 1023',
  'jmp 1024',
  'jmp -1',
  'ADD R1 R2 R3',
  '.a ADD r1 r2 r3 // c',
  '.a\t\tADD r1 r2 r3;c',
  "ldi r1 'a'\nldi r2 \"?\"\nldi r3 'A'\nldi r4 \"Z\"\nldi r5 '.'\nldi r6 '!'",
  "ldi r1 'a",
  '.x nop\nldi r1 .x',
  'lod r1 r2 -8\nlod r1 r2 7\nstr r1 r2 -1',
  'lod r1 r2 8',
  'str r1 r2 -9',
  'lod r1 r2 0 0',
  'lod r1',
  'hlt r1',
  'ret 0',
  'nop # comment',
  'add r1 r2 r3#x',
  'add r1 r2 r3/x',
  'rsh r1 r2',
  'rsh r1 r2 r3',
  'add 15 0 1',
  'add 16 0 1',
  'ldi r1 pixel_x\nldi r2 CONTROLLER_INPUT',
  'ldi r1 r15',
  'ldi r1 nc',
  'define r1 3\nadd r1 r1 r1',
  'define pixel_x 3\nldi r1 pixel_x',
  'define zz 3\nadd zz zz zz',
  'define big 99999\nnop',
  'define big 99999\nldi r1 big',
  'ldi r1 99999999999999999999',
  'ldi r1 -99999999999999999999',
  '',
  '\n\n\n',
  '// just a comment',
  '.only_label',
  'nop\n.end',
]
