import { describe, expect, it } from 'vitest'
import { assemble, toMcText } from '../../src/core/assembler'
import { disassemble, parseMc } from '../../src/core/machinecode'
import { Gen, makeRand, randomProgram } from '../support/fuzz'

const errors = (src: string) =>
  assemble(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message)

describe('encoding', () => {
  it('encodes every opcode', () => {
    const r = assemble(`
      nop
      hlt
      add r1 r2 r3
      sub r4 r5 r6
      nor r7 r8 r9
      and r10 r11 r12
      xor r13 r14 r15
      rsh r1 r2
      ldi r3 255
      adi r4 -1
      jmp 1023
      brh nc 512
      cal 7
      ret
      lod r1 r2 -8
      str r3 r4 7`)
    expect(r.ok).toBe(true)
    expect([...r.words].map((w) => w.toString(16).padStart(4, '0'))).toEqual([
      '0000', '1000', '2123', '3456', '4789', '5abc', '6def', '7102', '83ff', '94ff', 'a3ff', 'be00', 'c007', 'd000', 'e128', 'f347',
    ])
  })

  it('writes .mc text like assembler.py', () => {
    expect(toMcText(assemble('ldi r1 5\nhlt').words)).toBe('1000000100000101\n0001000000000000\n')
  })

  it('maps addresses and lines both ways', () => {
    const r = assemble('// hi\n.start\n  ldi r1 1\n\n.loop inc r1\n  jmp .loop')
    expect(r.addressToLine).toEqual([2, 4, 5])
    expect([...r.lineToAddress]).toEqual([
      [2, 0],
      [4, 1],
      [5, 2],
    ])
    expect(r.labels.get('.loop')?.value).toBe(1)
  })
})

describe('diagnostics', () => {
  it('reports every error, with positions', () => {
    const r = assemble('add r1 r2\nldi r1 300\njmp .nowhere\nadd r16 r1 r2')
    expect(r.ok).toBe(false)
    expect(r.diagnostics.map((d) => [d.line, d.message])).toEqual([
      [0, 'ADD needs 3 operands (A B C), got 2'],
      [1, 'Immediate 300 is out of range (-128 to 255)'],
      [2, "Unknown label '.nowhere'"],
      [3, "Unknown register 'r16' (registers are r0 to r15)"],
    ])
    const d = r.diagnostics[1]
    expect([d.from, d.to]).toEqual([7, 10])
  })

  it('explains common mistakes', () => {
    expect(errors('foo r1')).toEqual(["Unknown instruction 'foo'"])
    expect(errors('r1 r2')).toEqual(["'r1' isn't an instruction"])
    expect(errors('ldi r1 010')).toEqual(["'010' isn't a valid number (leading zeros aren’t allowed; write 0o17 for octal)"])
    expect(errors('lod r1')).toEqual(['LOD needs 2 or 3 operands (A B [offset]), got 1'])
    expect(errors('hlt r1')).toEqual(['HLT takes no operands, got 1'])
    expect(errors('lod r1 r2 8')).toEqual(['Offset 8 is out of range (-8 to 7)'])
    expect(errors('brh 4 0')).toEqual(['Condition 4 is out of range (0 to 3)'])
    expect(errors('jmp 1024')).toEqual(['Address 1024 is out of range (0 to 1023)'])
    expect(errors('add 16 r1 r1')).toEqual(['Register 16 is out of range (0 to 15)'])
    expect(errors('define add 3')).toEqual(["Can't define 'add': it's an instruction name"])
    expect(errors('define x 0x10')).toEqual(["define value '0x10' must be a decimal integer (assembler.py reads it with int())"])
    expect(errors('inc')).toEqual(['INC needs 1 operand (A), got 0'])
    expect(errors("ldi r1 '@'")).toEqual(["Unknown character '@' (characters are A–Z, space, . ! ?)"])
  })

  it('rejects programs longer than instruction memory', () => {
    expect(errors('nop\n'.repeat(1030))).toEqual(['Program is 1030 instructions; the CPU holds 1024'])
    expect(errors('nop\n'.repeat(1024))).toEqual([])
  })

  it('warns where assembler.py silently ignores or replaces things', () => {
    const r = assemble('cmp r1 r2 r3\n.a\n.a nop\ndefine r1 5\ndefine k 1 2')
    expect(r.ok).toBe(true)
    expect(r.diagnostics.map((d) => d.message)).toEqual([
      'Ignored: CMP takes 2 operands',
      "Redefines '.a' from line 2; the last definition wins everywhere in the file",
      "'r1' is a built-in name; this define replaces it everywhere in the file",
      'Ignored: define takes only a name and a value',
    ])
  })
})

describe('machine code files and disassembly', () => {
  it('parses .mc files', () => {
    expect([...parseMc('0001000000000000\r\n1000000100000101\n\n').words]).toEqual([0x1000, 0x8105])
    expect(parseMc('0001000000000000\n10000001\n00000101').words.length).toBe(2)
    expect(parseMc('2001000000000000').ok).toBe(false)
    expect(parseMc('101').ok).toBe(false)
    expect(parseMc('0000000000000000\n'.repeat(1025)).ok).toBe(false)
  })

  it('disassembles into source that assembles back to the same words', () => {
    const g = new Gen(makeRand(7))
    for (let i = 0; i < 300; i++) {
      const r = assemble(randomProgram(g))
      if (!r.ok) continue
      const d = disassemble(r.words)
      expect(d.exact).toBe(true)
      const again = assemble(d.text)
      expect(again.ok, d.text).toBe(true)
      expect([...again.words]).toEqual([...r.words])
    }
  })

  it('flags words the assembler cannot produce', () => {
    const d = disassemble([0x0123, 0x1000])
    expect(d.exact).toBe(false)
    expect(d.lines[0]).toMatchObject({ text: 'NOP', exact: false })
  })
})
